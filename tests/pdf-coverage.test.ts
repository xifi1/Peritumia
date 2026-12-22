import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { ocrRevision, selectContext } from "../server/documents";
import type { Piece } from "../src/types";

// Keep this test offline, including any unexpected attempt to use Tesseract.
process.env.PERITUMIA_OCR_DIR = "tests/ocr-models-missing";
const { extractDocument, previewPdfPage, pdfText } =
  await import("../server/document-processing");
const heading = "Suivi de la facture fictive 01";
async function fixture(title = heading) {
  const pdf = await PDFDocument.create();
  const image = createCanvas(1000, 200);
  const ctx = image.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.fillStyle = "black";
  ctx.font = "38px Arial";
  ctx.fillText("Versement 3600 EUR - Solde 6000 EUR", 30, 95);
  const scan = await pdf.embedPng(image.toBuffer("image/png"));
  // The same bitmap serves as a small logo and as a large scan.
  for (const width of [0, 52, 500]) {
    const page = pdf.addPage([600, 400]);
    page.drawText(title, { x: 30, y: 350, size: 18 });
    if (width)
      page.drawImage(scan, { x: 30, y: 140, width, height: width / 5 });
  }
  return Buffer.from(await pdf.save());
}

test("Une page mixte est signalée dès l’aperçu et avant envoi, sans OCR automatique du logo", async () => {
  const buffer = await fixture();
  const pages = await extractDocument(buffer, "avis.pdf");
  assert.equal(heading.length, 30);
  assert.deepEqual(
    pages.map((p) => Boolean(p.mixedPdf)),
    [false, false, true],
  );
  assert.ok(pages.every((p) => p.text.trim() === heading && !p.ocr));
  const preview = await previewPdfPage(buffer, 3, false);
  assert.equal(preview.mixedPdf, true);
  const context = selectContext(
    [{ number: 7, name: "avis.pdf", pages }],
    "Solde ?",
  );
  assert.equal(context.pagesIncluded, 3);
  assert.equal(context.partial, true);
  assert.equal(
    context.excerpts[2].label,
    "Pièce n° 7 · avis.pdf · page 3 · image non lue",
  );
  assert.equal(
    selectContext([{ name: "avis.pdf", pages: pages.slice(0, 2) }], "").partial,
    false,
  );
  await assert.rejects(
    previewPdfPage(buffer, 3, true),
    /OCR local est indisponible/,
  );
  await assert.rejects(
    extractDocument(buffer, "avis.pdf", [3]),
    /OCR local est indisponible/,
  );
});

test("Si l’OCR local manque, un scan avec un pied de page reste explicitement incomplet", async () => {
  const buffer = await fixture("Page 3");
  const pages = await extractDocument(buffer, "avis.pdf");
  const preview = await previewPdfPage(buffer, 3, false);
  for (const result of [pages[2], preview]) {
    assert.equal(result.text.trim(), "Page 3");
    assert.equal(result.ocr, false);
    assert.equal(result.mixedPdf, true);
  }
  assert.equal(pages[1].mixedPdf, undefined);
});

test("L’OCR garde l’en-tête exact sans le dupliquer et ne valide pas une image non lue", () => {
  const result = pdfText(heading, "Versement 3600 EUR", true);
  assert.ok(result.text.startsWith(heading));
  assert.match(result.text, /3600/);
  assert.equal(result.ocr, true);
  assert.equal(result.mixedPdf, undefined);
  assert.equal(
    pdfText(heading, heading + "\n6000", true).text,
    heading + "\n6000",
  );
  for (const empty of ["", " ", heading]) {
    assert.equal(pdfText(heading, empty, true).mixedPdf, true);
    assert.equal(pdfText(heading, empty, true).text, heading);
  }
  assert.throws(
    () => pdfText(heading, "A".repeat(2_000_000), true),
    /taille maximale/,
  );
});

test("Le numéro et le bon fichier suivent chaque extrait après classement et sélection", () => {
  for (const extension of ["md", "docx", "txt"]) {
    const fileName = "Transport." + extension;
    const original = {
      id: "p3",
      number: 3,
      fileName,
      name: "Version A (référence) — " + fileName,
      pages: [
        { number: 1, text: "a".repeat(500) },
        { number: 2, text: "Livraison" },
      ],
    };
    const context = selectContext(
      [
        { ...original, id: "p1", number: 1, pages: original.pages.slice(0, 1) },
        original,
      ],
      "Livraison",
      240,
    );
    assert.equal(context.excerpts.length, 1);
    const [excerpt] = context.excerpts;
    assert.equal(excerpt.id, "p3");
    assert.equal(excerpt.fileName, fileName);
    assert.equal(excerpt.label, "Pièce n° 3 · " + original.name + " · bloc 2");
    assert.match(excerpt.text, /bloc 2/);
    assert.match(excerpt.fingerprintText!, /page 2/);
  }
  const temporary = selectContext(
    [
      {
        name: "Lettre.pdf",
        temporary: true,
        pages: [{ number: 1, text: "Retrait" }],
      },
    ],
    "",
  );
  assert.equal(
    temporary.excerpts[0].label,
    "Pièce temporaire · Lettre.pdf · page 1",
  );
});

const original: Piece = {
  id: "origine",
  number: 1,
  matterId: "test",
  name: "avis.pdf",
  contentHash: "a".repeat(64),
  size: 42,
  createdAt: "2026-12-01",
  pages: [1, 2].map((number) => ({ number, text: heading, mixedPdf: true })),
};
const correction: Piece = {
  ...original,
  id: "copie",
  number: undefined,
  pages: [{ number: 1, text: heading + " 3600", ocr: true }, original.pages[1]],
};
test("Corriger deux pages successivement conserve les références et les versions antérieures", () => {
  const v2 = ocrRevision(correction, original, [1]);
  assert.deepEqual(v2.ocrRevision, {
    sourceId: "origine",
    sourceNumber: 1,
    version: 2,
    pages: [1],
  });
  const next = {
    ...correction,
    id: "suite",
    pages: [
      original.pages[0],
      { number: 2, text: heading + " 6000", ocr: true },
    ],
  };
  const v3 = ocrRevision(next, { ...v2, number: 4 }, [2]);
  assert.deepEqual(v3.ocrRevision, {
    sourceId: "copie",
    sourceNumber: 4,
    version: 3,
    pages: [2],
  });
  assert.equal(selectContext([v3], "").partial, false);
  assert.match(v3.pages[0].text, /3600/);
  assert.match(v3.pages[1].text, /6000/);
  assert.equal(original.pages[0].text, heading);
  assert.equal(v2.pages[1].mixedPdf, true);
  assert.throws(
    () =>
      ocrRevision(
        next,
        {
          ...v2,
          number: 4,
          pages: [
            { number: 1, text: "X".repeat(2_000_000), ocr: true },
            v2.pages[1],
          ],
        },
        [2],
      ),
    /taille maximale/,
  );
});
test("Une correction ne peut être rattachée à un homonyme ou à un autre dossier", () => {
  for (const source of [
    undefined,
    { ...original, contentHash: "b".repeat(64) },
    { ...original, matterId: "autre" },
  ]) {
    assert.throws(() => ocrRevision(correction, source, [1]), { status: 409 });
  }
  assert.throws(() => ocrRevision(correction, original, [2]), { status: 409 });
});
