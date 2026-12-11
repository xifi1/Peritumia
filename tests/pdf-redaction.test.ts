import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import PDFKit from "pdfkit";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import JSZip from "jszip";
import mammoth from "mammoth";
import { runWithAccess } from "../server/access";
import { redactedCopy, redactionPage } from "../server/documents";
import type { Matter, Piece } from "../src/types";

const marker = "TEMOINCONFIDENTIEL";
async function fixture() {
  const doc = new PDFKit({
    size: [400, 400],
    margin: 0,
    info: { Author: marker, Title: marker },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve) => {
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
  });
  doc.fillColor("red").rect(0, 0, 200, 200).fill();
  doc
    .fillColor("black")
    .text(marker, 10, 10)
    .text("Section communicable", 210, 220);
  doc
    .opacity(0)
    .text("OCR " + marker, 230, 240)
    .opacity(1);
  doc.note(200, 240, 40, 20, marker);
  doc.file(Buffer.from(marker), { name: marker + ".txt" });
  doc.addPage().rect(0, 0, 400, 400).fill("blue");
  doc.end();
  return done;
}

test("Le PDF et l’inventaire remis contiennent la seule copie relue et ses pixels masqués", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-redaction-"));
  process.env.DATA_DIR = dir;
  const store = await import("../server/store");
  const delivery = await import("../server/matter-delivery");
  const mid = randomUUID();
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  try {
    await runWithAccess(
      {
        workspaceId: randomUUID(),
        userId: randomUUID(),
        sessionId: "test",
        role: "admin",
        validate: () => true,
      },
      async () => {
        store.put("matters", {
          id: mid,
          title: "Dossier fictif",
          reference: "T01",
          client: "Client",
          area: "",
          createdAt: "",
          updatedAt: "",
        } as Matter);
        const original = await fixture();
        const piece = store.saveImportedPiece({
          id: randomUUID(),
          matterId: mid,
          name: marker + ".pdf",
          contentHash: sha(original),
          pages: [],
          size: original.length,
          createdAt: "",
        } as Piece);
        delivery.attachOriginal(mid, piece.id, original);
        const areas = [{ page: 1, left: 0, top: 0, right: 0.5, bottom: 0.5 }];
        const candidate = await redactedCopy(original, areas);
        const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
        const before = getDocument({ data: new Uint8Array(original) });
        try {
          const input = await before.promise;
          assert.match(
            JSON.stringify((await input.getMetadata()).info),
            new RegExp(marker),
          );
          assert.ok((await input.getAttachments())?.size);
          const first = await input.getPage(1);
          assert.ok((await first.getAnnotations()).length);
          assert.match(JSON.stringify(await first.getTextContent()), /OCR/);
        } finally {
          await before.destroy();
        }
        const after = getDocument({ data: new Uint8Array(candidate) });
        try {
          const copy = await after.promise;
          assert.equal(copy.numPages, 2);
          assert.doesNotMatch(
            JSON.stringify((await copy.getMetadata()).info),
            new RegExp(marker),
          );
          assert.equal(await copy.getAttachments(), null);
          for (let i = 1; i <= 2; i++) {
            const page = await copy.getPage(i);
            assert.deepEqual((await page.getTextContent()).items, []);
            assert.deepEqual(await page.getAnnotations(), []);
          }
        } finally {
          await after.destroy();
        }
        for (const [file, page, rgb] of [
          [original, 1, [255, 0, 0]],
          [candidate, 1, [0, 0, 0]],
          [candidate, 2, [0, 0, 255]],
        ] as const) {
          const view = await redactionPage(file, page);
          const img = await loadImage(Buffer.from(view.image, "base64"));
          const ctx = createCanvas(img.width, img.height).getContext("2d");
          ctx.drawImage(img, 0, 0);
          assert.deepEqual(
            Array.from(ctx.getImageData(80, 120, 1, 1).data).slice(0, 3),
            rgb,
          );
        }
        const source = delivery.deliverySources(mid)[0];
        const redaction = {
          areas,
          sha256: sha(candidate),
          recipient: "Me Martin",
          kind: "successor",
        };
        const item = {
          id: piece.id,
          label: source.label,
          number: 1,
          revision: source.revision,
          redaction,
        };
        const form = {
          id: randomUUID(),
          recipient: redaction.recipient,
          kind: redaction.kind,
          date: "2026-03-04",
          paper: [],
          items: [item],
        };
        await assert.rejects(
          delivery.saveHandover(mid, { ...form, recipient: "Autre" }),
          /destinataire/,
        );
        await assert.rejects(
          delivery.saveHandover(mid, {
            ...form,
            items: [
              { ...item, redaction: { ...redaction, sha256: "0".repeat(64) } },
            ],
          }),
          /diffère/,
        );
        const handover = await delivery.saveHandover(mid, form);
        assert.deepEqual(await delivery.saveHandover(mid, form), handover);
        const stored = store.db
          .prepare("SELECT archive FROM matter_handovers WHERE id=?")
          .get(form.id)!;
        const zip = await JSZip.loadAsync(stored.archive as Uint8Array);
        const fileNames = Object.keys(zip.files).filter(
          (n) => n.startsWith("Fichiers/") && !zip.files[n].dir,
        );
        assert.deepEqual(fileNames, [
          "Fichiers/001 Pièce 1 - copie expurgée.pdf",
        ]);
        assert.deepEqual(
          await zip.file(fileNames[0])!.async("nodebuffer"),
          candidate,
        );
        const inventory = (
          await mammoth.extractRawText({
            buffer: await zip.file("Inventaire.docx")!.async("nodebuffer"),
          })
        ).value;
        assert.doesNotMatch(inventory, new RegExp(marker));
        assert.match(inventory, /copie expurgée/);
        const savedOriginal = store.db
          .prepare("SELECT bytes FROM piece_originals WHERE piece_id=?")
          .get(piece.id)!;
        assert.equal(
          sha(Buffer.from(savedOriginal.bytes as Uint8Array)),
          sha(original),
        );
        await assert.rejects(
          redactedCopy(original, [{ ...areas[0], page: 3 }]),
          /absente/,
        );
      },
    );
  } finally {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
