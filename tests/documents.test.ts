import { test } from "node:test";
import assert from "node:assert/strict";
import PDFDocument from "pdfkit";
import { PDFDocument as NativePdf } from "pdf-lib";
import { createCanvas } from "@napi-rs/canvas";
import {
  extractDocument,
  previewPdfPage,
  selectContext,
} from "../server/documents";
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
test("Un avenant court conserve son texte natif sauf demande explicite d’OCR", async () => {
  const clause = "Le préavis est de 45 jours.";
  const doc = await NativePdf.create();
  doc.addPage().drawText(clause, { x: 22, y: 700, size: 12 });
  const buffer = Buffer.from(await doc.save());
  const preview = await previewPdfPage(buffer, 1, false);
  const [page] = await extractDocument(buffer, "avenant.pdf");
  for (const result of [preview, page]) {
    assert.equal(result.ocr, false);
    assert.equal(result.text.trim(), clause);
  }
  const [manual] = await extractDocument(buffer, "avenant.pdf", [1]);
  assert.equal(manual.ocr, true);
});
test(
  "OCR réel sur un scan avec ou sans pied de page natif",
  { timeout: 120000 },
  async () => {
    const canvas = createCanvas(1000, 400);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 1000, 400);
    ctx.fillStyle = "black";
    ctx.font = "40px Arial";
    ctx.fillText("CONTRAT DE DEMONSTRATION", 40, 110);
    ctx.fillText("Document de test pour Peritumia", 40, 180);
    const buffer = await pdf((d) => {
      const scan = canvas.toBuffer("image/png");
      d.image(scan, 45, 70, { width: 500 });
      d.addPage().image(scan, 45, 70, { width: 500 });
      d.text("Page 2", 45, 700);
      d.addPage().rect(45, 70, 300, 150).stroke();
      d.text("Page 3", 45, 700);
    });
    const pages = await extractDocument(buffer, "scan.pdf");
    assert.deepEqual(
      pages.map((page) => page.ocr),
      [true, true, true],
    );
    assert.match(pages[0].text, /DEMONSTRATION/i);
    assert.match(pages[1].text, /DEMONSTRATION/i);
  },
);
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
