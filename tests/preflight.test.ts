import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Document, Packer, Paragraph } from "docx";
import JSZip from "jszip";
import mammoth from "mammoth";
import { runWithAccess, type Access } from "../server/access";
import { preflightWord } from "../server/documents";
import type { Matter } from "../src/types";

async function sensitiveDocx() {
  const blob = await Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph("Article 1103 du Code civil. Pièces n° 1 et 99."),
          ],
        },
      ],
    }),
  );
  const zip = await JSZip.loadAsync(blob);
  const namespace =
    "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const xml = await zip.file("word/document.xml")!.async("string");
  zip.file(
    "word/document.xml",
    xml.replace(
      "</w:p>",
      [
        "<w:r><w:t>{{Partie</w:t></w:r><w:r><w:t> requérante}}</w:t></w:r>",
        '<w:del w:id="1"><w:r><w:delText>SecretEffacé</w:delText></w:r></w:del>',
        "<w:r><w:rPr><w:vanish/></w:rPr><w:t>Confidentiel</w:t></w:r>",
        "</w:p>",
      ].join(""),
    ),
  );
  zip.file(
    "word/comments.xml",
    `<x:comments xmlns:x="${namespace}"><x:comment x:id="7"><x:p><x:r><x:t>AvisPrivé</x:t></x:r></x:p></x:comment></x:comments>`,
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

test("Le service documentaire lit les commentaires détachés et les révisions d’un DOCX sans exposer leurs textes", async () => {
  const inspection = await preflightWord(await sensitiveDocx());
  assert.equal(inspection.comments, true);
  assert.equal(inspection.changes, true);
  assert.equal(inspection.hidden, true);
  assert.match(inspection.text, /\{\{Partie requérante\}\}/);
  assert.doesNotMatch(inspection.text, /SecretEffacé|AvisPrivé/);
  const clean = await preflightWord(
    await Packer.toBuffer(
      new Document({
        sections: [{ children: [new Paragraph("Document simple")] }],
      }),
    ),
  );
  assert.equal(
    clean.comments || clean.changes || clean.hidden || clean.placeholders,
    false,
  );
  await assert.rejects(preflightWord(Buffer.from("incorrect")));
});

test("Revue par sélection, révision, droits d’accès et rapport confidentiel", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-preflight-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  const { deliverySources, attachOriginal } =
    await import("../server/matter-delivery");
  const { reviewTransmission, exportPreflight } =
    await import("../server/preflight");
  const { saveRequest } = await import("../server/client-followup");
  const actor: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    sessionId: "test",
    role: "admin",
    validate: () => true,
  };
  const id = randomUUID();
  const matter: Matter = {
    id,
    title: "AffairePrivée",
    reference: "RéférenceSecrète",
    area: "Contrat",
    client: "ClientAnonyme",
    visibility: "team",
    createdAt: "",
    updatedAt: "",
  };
  try {
    await runWithAccess(actor, async () => {
      store.put("matters", matter);
      const policy = {
        ...store.policyFor(id),
        revision: 1,
        doubleApproval: true,
        confidential: true,
        ai: "none",
        members: [actor.userId],
        exporter: actor.userId,
      };
      store.db
        .prepare("INSERT INTO matter_policies VALUES(?,?)")
        .run(id, JSON.stringify(policy));
      const draft = {
        id: randomUUID(),
        matterId: id,
        title: "DocumentSecret",
        html: "<p>Article 1103 du Code civil.</p>",
        updatedAt: "2026-01-01",
      };
      store.saveDraft(draft, await sensitiveDocx());
      const pdf = Buffer.from("%PDF original d’essai");
      const piece = store.saveImportedPiece({
        id: randomUUID(),
        matterId: id,
        name: "ReçuConfidentiel.pdf",
        pages: [],
        createdAt: "",
        size: pdf.length,
        contentHash: createHash("sha256").update(pdf).digest("hex"),
      });
      saveRequest(id, {
        id: randomUUID(),
        expected: 0,
        label: "CourrierPrivé",
        provider: "Client",
        received: false,
        pieceId: null,
      });
      const getItems = () =>
        deliverySources(id).map(({ id, revision }) => ({ id, revision }));
      const items = getItems();
      const selection = { target: "court", items };
      const report = await reviewTransmission(id, selection);
      const messages = report.issues.map((row) => row.message).join(" ");
      for (const match of [
        /Original manquant/,
        /n° 99/,
        /Commentaires Word/,
        /Modifications suivies/,
        /Champs incomplets/,
        /Références juridiques/,
        /Double visa/,
        /juridiction/,
        /en attente/,
      ])
        assert.match(messages, match);
      assert.equal(
        report.files.find((file) => file.id === draft.id)?.word,
        true,
      );
      const exported = await exportPreflight(id, selection, report.snapshot);
      const summary = (await mammoth.extractRawText({ buffer: exported }))
        .value;
      assert.match(summary, /Revue avant transmission/);
      assert.match(summary, /version 1/);
      assert.doesNotMatch(
        summary + JSON.stringify(report),
        /ReçuConfidentiel|SecretEffacé|AvisPrivé|ClientAnonyme|AffairePrivée|DocumentSecret|CourrierPrivé|RéférenceSecrète/,
      );
      assert.ok(!summary.includes(draft.id));
      const docOnly = {
        target: "client",
        items: items.filter((item) => item.id === draft.id),
      };
      const subset = await reviewTransmission(id, docOnly);
      assert.ok(
        subset.issues.some((issue) => /hors sélection/.test(issue.message)),
      );
      assert.ok(
        !subset.issues.some((issue) => /juridiction/.test(issue.message)),
      );
      await assert.rejects(
        exportPreflight(id, docOnly, report.snapshot),
        /changé/,
      );
      await assert.rejects(
        reviewTransmission(id, { ...selection, items: [items[0], items[0]] }),
      );
      await assert.rejects(
        reviewTransmission(id, {
          ...selection,
          items: [{ id: randomUUID(), revision: "x" }],
        }),
        /changé/,
      );
      attachOriginal(id, piece.id, pdf);
      await assert.rejects(
        exportPreflight(id, selection, report.snapshot),
        /changé/,
      );
      const versionId = items.find((item) => item.id === draft.id)!.revision;
      const approve = () =>
        store.db
          .prepare(
            "INSERT INTO version_approvals VALUES(?,?,?,?,?,?,?,?,?,?,?)",
          )
          .run(
            randomUUID(),
            draft.id,
            versionId,
            actor.userId,
            "A",
            randomUUID(),
            "B",
            "",
            "approved",
            "",
            "Note secrète",
          );
      approve();
      const one = await reviewTransmission(id, selection);
      assert.ok(one.issues.some((issue) => issue.message.includes("1 sur 2")));
      assert.ok(
        !one.issues.some((issue) => /Original manquant/.test(issue.message)),
      );
      approve();
      await assert.rejects(
        exportPreflight(id, selection, one.snapshot),
        /changé/,
      );
      assert.ok(
        !(await reviewTransmission(id, selection)).issues.some(
          (issue) => issue.group === "approvals",
        ),
      );
      store.saveDraft({ ...draft, html: "<p>Version relue</p>" });
      await assert.rejects(reviewTransmission(id, selection), /changé/);
      const fresh = await reviewTransmission(id, {
        target: "successor",
        items: getItems(),
      });
      assert.ok(
        fresh.issues.some((issue) => issue.message.includes("0 sur 2")),
      );
      assert.ok(
        !fresh.issues.some(
          (issue) => issue.group === "word" || issue.group === "sources",
        ),
      );
      const other = { ...actor, userId: randomUUID(), role: "reader" as const };
      await runWithAccess(other, async () => {
        await assert.rejects(reviewTransmission(id, selection), /introuvable/);
      });
      store.db
        .prepare("UPDATE matter_policies SET policy=? WHERE matter_id=?")
        .run(
          JSON.stringify({
            ...policy,
            revision: 2,
            members: [actor.userId, other.userId],
          }),
          id,
        );
      await runWithAccess(other, async () => {
        const input = { target: "client", items: [] };
        const view = await reviewTransmission(id, input);
        assert.equal(view.mayExport, false);
        await assert.rejects(
          exportPreflight(id, input, view.snapshot),
          /responsable/,
        );
      });
      await runWithAccess({ ...actor, workspaceId: randomUUID() }, async () => {
        await assert.rejects(reviewTransmission(id, selection), /introuvable/);
      });
    });
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
