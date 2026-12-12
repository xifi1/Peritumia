// Run with node --import tsx server/check-documents.ts inside the app container.
// This fixture uses no credentials, API, database or user-provided files.
import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { documentSecurityStatus } from "./document-security";
import { extractDocument } from "./documents";
import { serverMode } from "./runtime";

const { worker, scanner } = documentSecurityStatus();
if (worker !== "isolated" || (serverMode && scanner !== "required"))
  throw new Error("Configuration documentaire isolée absente.");
const image = createCanvas(1000, 400);
const context = image.getContext("2d");
context.fillStyle = "white";
context.fillRect(0, 0, image.width, image.height);
context.fillStyle = "black";
context.font = '44px "DejaVu Sans", Arial';
context.fillText("CONTRAT DE DEMONSTRATION", 45, 105);
context.fillText("Texte fictif pour le test local", 45, 185);
const pdf = await PDFDocument.create();
const page = pdf.addPage([600, 360]);
const png = await pdf.embedPng(image.toBuffer("image/png"));
page.drawImage(png, { x: 50, y: 80, width: 500, height: 200 });
const [result] = await extractDocument(
  Buffer.from(await pdf.save()),
  "controle.pdf",
);
if (!result?.ocr || !/DEMONSTRATION/i.test(result.text))
  throw new Error("La reconnaissance du document de contrôle a échoué.");
console.log(
  serverMode
    ? "ClamAV et OCR isolé vérifiés sur une page fictive."
    : "OCR isolé vérifié sur une page fictive en mode local.",
);
