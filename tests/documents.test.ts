import { test } from "node:test";
import assert from "node:assert/strict";
import PDFDocument from "pdfkit";
import { createCanvas } from "@napi-rs/canvas";
import { extractDocument, selectContext } from "../server/documents";
async function pdf(draw: (doc: PDFKit.PDFDocument) => void) {
  const doc = new PDFDocument({ size: "A4" });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve) => {
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
  });
  draw(doc);
  doc.end();
  return done;
}
test("Extraction PDF: texte et numéros de pages préservés", async () => {
  const buffer = await pdf((d) => {
    d.text("PIECE A : Contrat de demonstration sans valeur juridique.");
    d.addPage().text("PIECE B : Chronologie de demonstration.");
  });
  const pages = await extractDocument(buffer, "piece.pdf");
  assert.equal(pages.length, 2);
  assert.match(pages[0].text, /PIECE A/);
  assert.match(pages[1].text, /PIECE B/);
  assert.equal(pages[1].number, 2);
  assert.equal(pages[0].ocr, false);
});
test("OCR réel sur une page PDF scannée", { timeout: 120000 }, async () => {
  const canvas = createCanvas(1000, 400);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 1000, 400);
  ctx.fillStyle = "black";
  ctx.font = "40px Arial";
  ctx.fillText("CONTRAT DE DEMONSTRATION", 40, 110);
  ctx.fillText("Document de test pour Peritumia", 40, 180);
  const buffer = await pdf((d) => {
    d.image(canvas.toBuffer("image/png"), 45, 70, { width: 500 });
  });
  const pages = await extractDocument(buffer, "scan.pdf");
  assert.equal(pages[0].ocr, true);
  assert.match(pages[0].text, /DEMONSTRATION/i);
});
test("Les dossiers trop grands sont signalés comme partiels avec références", () => {
  const r = selectContext(
    [
      {
        name: "piece.txt",
        pages: [
          { number: 1, text: "a".repeat(2000) },
          { number: 2, text: "clause résiliation ".repeat(100) },
        ],
      },
    ],
    "résiliation",
    700,
  );
  assert.equal(r.partial, true);
  assert.match(r.text, /page 2/);
  assert.equal(r.pagesTotal, 2);
  assert.ok(r.text.length < 850);
});
test("Les formats non autorisés sont rejetés", async () => {
  await assert.rejects(
    () => extractDocument(Buffer.from("x"), "test.exe"),
    /Formats acceptés/,
  );
});
