import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { inspectEml } from "../server/eml";
import { runWithAccess } from "../server/access";

function email(sender: string, attachments: string[]) {
  return Buffer.from(
    [
      "From: " + sender,
      "To: Cabinet <cabinet@example.test>",
      "Subject: =?utf-8?Q?Pi=C3=A8ces_du_dossier?=",
      "Date: Thu, 10 Dec 2026 10:00:00 +0100",
      'Content-Type: multipart/mixed; boundary="exhibits"',
      "",
      "--exhibits",
      "Content-Type: text/html; charset=utf-8",
      "",
      '<p>Veuillez trouver la facture.</p><img src="https://example.test/a"><script>invisible()</script>',
      ...attachments.flatMap((part) => ["--exhibits", part]),
      "--exhibits--",
      "",
    ].join("\r\n"),
  );
}

function attachment(type: string, name: string, content: Buffer) {
  return [
    "Content-Type: " + type,
    "Content-Transfer-Encoding: base64",
    'Content-Disposition: attachment; filename="' + name + '"',
    "",
    content.toString("base64"),
  ].join("\r\n");
}

test("les courriels demeurent distincts et leurs pièces identiques conservent le même numéro", async () => {
  const temp = mkdtempSync(join(tmpdir(), "peritumia-courriers-"));
  process.env.DATA_DIR = temp;
  const store = await import("../server/store");
  const { importBarreauZip, storedBarreauMessages } =
    await import("../server/exhibit-api");
  const { inspectEmailMessage } = await import("../server/documents");
  const doc = await PDFDocument.create();
  doc
    .addPage()
    .drawText(
      "Facture fictive jointe par le client pour une prestation en novembre.",
    );
  const pdf = Buffer.from(await doc.save());
  const calendar = Buffer.from(
    "BEGIN:VCALENDAR\r\nSUMMARY:Rendez-vous\r\nEND:VCALENDAR\r\n",
  );
  const firstRaw = email("Client <client@example.test>", [
    attachment("application/pdf", "facture.pdf", pdf),
    attachment("text/calendar", "convocation.ics", calendar),
    attachment(
      "application/octet-stream",
      "../facture.pdf",
      Buffer.from("Autre original"),
    ),
  ]);
  const secondRaw = email("Confrère <confrere@example.test>", [
    attachment("application/pdf", "copie.pdf", pdf),
  ]);
  const first = await inspectEmailMessage(firstRaw, "original.eml");
  const second = await inspectEml(secondRaw, "second.eml");
  const input = {
    sessionId: "test",
    userId: randomUUID(),
    workspaceId: randomUUID(),
    role: "admin" as const,
    validate: () => true,
  };
  const id = randomUUID();
  try {
    await runWithAccess(input, async () => {
      store.put("matters", { id });
      assert.equal(first.name, "Pièces du dossier");
      assert.deepEqual(first.files[0].bytes, firstRaw);
      assert.match(first.email!.sender, /client@example.test/);
      assert.match(first.email!.excerpt, /Veuillez trouver la facture/);
      assert.doesNotMatch(first.email!.excerpt, /https|<img|invisible/);
      assert.equal(first.files[3].name, "facture.pdf");
      assert.deepEqual(first.files[2].bytes, calendar);
      const closed = randomUUID();
      const closedMatter = { id: closed, closedAt: new Date().toISOString() };
      store.put("matters", closedMatter);
      for (const mode of ["message", "attachments"] as const) {
        await assert.rejects(
          importBarreauZip(
            closed,
            first,
            [first.files[1].path],
            undefined,
            mode,
          ),
          { status: 409 },
        );
      }
      assert.equal(storedBarreauMessages(closed).length, 0);
      assert.equal(store.list("pieces").length, 0);
      const [piece] = await importBarreauZip(
        id,
        first,
        [first.files[1].path],
        undefined,
        "attachments",
      );
      const [duplicate] = await importBarreauZip(id, second, [
        second.files[1].path,
      ]);
      await importBarreauZip(id, await inspectEml(firstRaw, "renommé.eml"), []);
      const messages = storedBarreauMessages(id);
      assert.equal(messages.length, 2);
      assert.equal(duplicate.id, piece.id);
      assert.equal(duplicate.number, piece.number);
      assert.equal(store.list("pieces").length, 1);
      const saved = messages.find((m) => m.id === first.id)!;
      assert.deepEqual(saved.email, first.email);
      assert.deepEqual(
        saved.files.map((file) => file.number),
        [undefined, 1, undefined, undefined],
      );
      assert.equal(
        messages.find((m) => m.id === second.id)!.files[1].pieceId,
        piece.id,
      );
      for (const [hash, bytes] of [
        [first.originalHash, firstRaw],
        [second.originalHash, secondRaw],
        [first.files[1].hash, pdf],
      ] as const) {
        const row = store.db
          .prepare(
            "SELECT bytes FROM barreau_files WHERE matter_id=? AND hash=?",
          )
          .get(id, hash);
        assert.deepEqual(Buffer.from(row!.bytes as Uint8Array), bytes);
      }
    });
  } finally {
    store.db.close();
    rmSync(temp, { recursive: true, force: true });
  }
});

test("l’import vérifie le type de fichier, le volume et les parties MIME", async () => {
  await assert.rejects(
    inspectEml(Buffer.from("texte sans en-tête"), "courriel.eml"),
    /en-tête/,
  );
  await assert.rejects(
    inspectEml(Buffer.from("Subject: Courriel"), "courriel.txt"),
    /\.eml/,
  );
  await assert.rejects(
    inspectEml(Buffer.alloc(20 * 1024 * 1024 + 1), "trop.eml"),
    /20 Mo/,
  );
  const tiny = attachment("application/octet-stream", "note", Buffer.from("a"));
  await assert.rejects(
    inspectEml(email("a@example.test", Array(201).fill(tiny)), "lots.eml"),
    /complexe/,
  );
});
