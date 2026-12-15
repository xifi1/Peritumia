import { test } from "node:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { randomUUID } from "node:crypto";
import { mkdtempSync, existsSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { Document, Paragraph, Packer } from "docx";
import JSZip from "jszip";
import { runWithAccess, type Access } from "../server/access";

test(
  "Quarantaine serveur, dépôt réessayable et traitements isolés sans donnée réelle",
  { timeout: 90_000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "pt-doc-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const socket = join(dir, "worker.sock");
    Object.assign(process.env, {
      DATA_DIR: dir,
      DEPLOYMENT_MODE: "server",
      PUBLIC_APP_URL: "https://cabinet.example.test",
      EURO_OFFICE_URL: "https://office.example.test",
      EURO_OFFICE_INTERNAL_URL: "http://127.0.0.1:9",
      EURO_OFFICE_CALLBACK_BASE: "http://127.0.0.1:9",
      EURO_OFFICE_JWT_SECRET: randomUUID(),
      SETUP_TOKEN: randomUUID(),
      SMTP_HOST: "127.0.0.1",
      SMTP_FROM: "test@example.test",
      SMTP_PASSWORD: "",
      SMTP_USER: "",
      PERITUMIA_CLAMD_URL: "",
      PERITUMIA_DOCUMENT_SOCKET: "",
    });
    const { documentSecurityStatus, screenDocument } =
      await import("../server/document-security");
    const {
      extractDocument,
      inspectBarreauZip,
      checkDepositWord,
      renderWordTemplate,
      convertWordDocument,
    } = await import("../server/documents");
    await import("../server/auth");
    const { db, put, list } = await import("../server/store");
    t.after(() => db.close());
    const { securityJournal } = await import("../server/security-log");
    const { saveRequest } = await import("../server/client-followup");
    const { createDepositLink, depositPortal, receiveDeposit, acceptDeposit } =
      await import("../server/client-deposits");
    const access: Access = {
      workspaceId: randomUUID(),
      userId: "responsable",
      role: "admin",
      sessionId: randomUUID(),
      validate: () => true,
    };
    const run = <T>(fn: () => T) => runWithAccess(access, fn);
    const matter = randomUUID();
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      access.workspaceId,
      "Cabinet",
      "team",
    );
    db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
      access.userId,
      "owner@example.test",
      "Responsable",
      "fictif",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      access.userId,
      access.workspaceId,
      access.role,
    );
    const link = run(() => {
      put("matters", {
        id: matter,
        title: "Affaire de test",
        visibility: "private",
      } as any);
      const item = saveRequest(matter, {
        id: randomUUID(),
        expected: 0,
        label: "Pièce",
        provider: "Client",
        received: false,
        pieceId: null,
      });
      return createDepositLink(matter, { days: 1, requests: [item] });
    });
    const id = depositPortal(link.token).items[0].id;
    const attempt = randomUUID();
    const bytes = Buffer.from("Note fictive");
    const send = () =>
      receiveDeposit(
        link.token,
        id,
        attempt,
        "confidentiel.txt",
        Buffer.from(bytes),
      );
    const waiting = () => {
      const row = db
        .prepare(
          "SELECT state, bytes, receipt FROM client_deposit_items WHERE id=?",
        )
        .get(id)!;
      assert.equal(row.state, "waiting");
      assert.equal(row.bytes, null);
      assert.equal(row.receipt, "");
      assert.equal(run(() => list("pieces")).length, 0);
    };
    assert.equal(documentSecurityStatus().scanner, "unconfigured");
    assert.equal(documentSecurityStatus().worker, "unconfigured");
    await assert.rejects(send(), { status: 503 });
    waiting();
    process.env.PERITUMIA_CLAMD_URL = "tcp://external.example.test:3310";
    await assert.rejects(send(), { status: 503 });
    waiting();

    // A local clamd double returns only synthetic verdicts. Check framing and
    // confirm the wire payload contains no name, link, receipt or identity.
    let reply = "stream: Test-interne FOUND\0";
    const seen: Buffer[] = [];
    const scanner = createServer((peer) => {
      let frame = Buffer.alloc(0);
      peer.on("data", (chunk) => {
        frame = Buffer.concat([frame, Buffer.from(chunk)]);
        if (frame.length < 14) return;
        assert.equal(frame.toString("utf8", 0, 10), "zINSTREAM\0");
        const size = frame.readUInt32BE(10);
        if (frame.length < 18 + size) return;
        assert.equal(frame.length, 18 + size);
        assert.equal(frame.readUInt32BE(14 + size), 0);
        const data = frame.subarray(14, 14 + size);
        seen.push(data);
        const decision = data.equals(Buffer.from("annexe fictive"))
          ? "stream: Annexe-test FOUND\0"
          : reply;
        peer.write(decision.slice(0, 5));
        peer.end(decision.slice(5));
      });
    });
    t.after(() => {
      scanner.close();
    });
    scanner.listen(0, "127.0.0.1");
    await once(scanner, "listening");
    const address = scanner.address();
    assert.ok(address && typeof address !== "string");
    process.env.PERITUMIA_CLAMD_URL = "tcp://127.0.0.1:" + address.port;
    await assert.rejects(send(), { status: 422 });
    assert.equal(run(documentSecurityStatus).lastResult, "blocked");
    assert.equal(
      runWithAccess(
        { ...access, workspaceId: randomUUID() },
        documentSecurityStatus,
      ).lastResult,
      null,
    );
    assert.deepEqual(seen, [bytes]);
    waiting();
    reply = "stream: has not been checked ERROR\0";
    await assert.rejects(send(), { status: 503 });
    assert.equal(run(documentSecurityStatus).lastResult, "unavailable");
    waiting();
    reply = "stream: OK\0";
    await send();
    assert.equal(run(documentSecurityStatus).lastResult, "clean");
    assert.equal(depositPortal(link.token).items[0].state, "pending");
    reply = "stream: Test-interne FOUND\0";
    const accept = () => run(() => acceptDeposit(matter, id, attempt));
    await assert.rejects(accept(), { status: 422 });
    assert.equal(run(() => list("pieces")).length, 0);
    const journal = securityJournal(access.workspaceId);
    assert.ok(
      journal.intact &&
        journal.events.some((e) => e.event === "scan" && e.alert),
    );
    assert.doesNotMatch(
      JSON.stringify(journal),
      /confidentiel|Test-interne|Note fictive/,
    );
    reply = "stream: OK\0";
    await assert.rejects(accept(), { status: 503 });
    process.env.PERITUMIA_DOCUMENT_SOCKET = socket;
    await assert.rejects(accept(), { status: 503 });
    assert.equal(depositPortal(link.token).items[0].state, "pending");
    const worker = spawn(
      process.execPath,
      ["--import", "tsx", "server/document-worker.ts"],
      {
        env: {
          PATH: process.env.PATH,
          TMPDIR: dir,
          PERITUMIA_DOCUMENT_SOCKET: socket,
          PERITUMIA_OCR_DIR: dir,
        },
        stdio: ["ignore", "ignore", "inherit"],
      },
    );
    t.after(async () => {
      if (worker.exitCode === null && worker.signalCode === null) {
        worker.kill();
        await once(worker, "exit");
      }
    });
    for (
      let i = 0;
      i < 200 && !existsSync(socket) && worker.exitCode === null;
      i++
    )
      await delay(50);
    assert.ok(statSync(socket).isSocket());
    assert.equal(statSync(socket).mode & 0o077, 0);
    await accept();
    assert.equal(depositPortal(link.token).items[0].state, "accepted");
    assert.equal(run(() => list("pieces")).length, 1);
    const copy = Buffer.from(bytes);
    assert.deepEqual(await extractDocument(copy, "copie.txt"), [
      { number: 1, text: "Note fictive" },
    ]);
    copy[0] = 0;
    reply = "stream: Test-interne FOUND\0";
    await assert.rejects(screenDocument(copy), { status: 422 });
    reply = "stream: OK\0";
    const archive = new JSZip()
      .file("Corps du message.pdf", "pièce fictive")
      .file("annexe.bin", "annexe fictive");
    await assert.rejects(
      inspectBarreauZip(
        await archive.generateAsync({ type: "nodebuffer" }),
        "courrier.zip",
      ),
      { status: 422 },
    );
    assert.equal(seen.at(-1)?.toString(), "annexe fictive");
    const source = await Packer.toBuffer(
      new Document({
        sections: [{ children: [new Paragraph("Projet fictif")] }],
      }),
    );
    await checkDepositWord(source);
    const output = await renderWordTemplate(source, new Map(), null);
    assert.ok(Buffer.isBuffer(output));
    assert.match(await convertWordDocument(output, false), /Projet fictif/);
    await assert.rejects(extractDocument(Buffer.from([0]), "copie.txt"), {
      status: 422,
    });
    const word = await JSZip.loadAsync(source);
    word.file("word/embeddings/placeholder.bin", "objet fictif");
    await assert.rejects(
      extractDocument(
        await word.generateAsync({ type: "nodebuffer" }),
        "copie.docx",
      ),
      { status: 422 },
    );
    const interrupted = new AbortController();
    interrupted.abort();
    await assert.rejects(
      screenDocument(Buffer.from("abandon"), interrupted.signal),
      { status: 408 },
    );
  },
);
