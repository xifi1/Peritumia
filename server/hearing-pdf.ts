import { PublicError } from "./public-error";
import { PDFDocument, PDFName } from "pdf-lib";
import JSZip from "jszip";

// The archive is produced by Peritumia, with one entry per selected PDF in register order.
// Parsing users' PDF objects runs inside the existing bounded document worker.
export async function combineHearingPdfs(zipBytes: Buffer) {
  const zip = await JSZip.loadAsync(zipBytes);
  const target = await PDFDocument.create();
  const names = Object.keys(zip.files).sort();
  for (const name of names) {
    const source = await PDFDocument.load(
      await zip.file(name)!.async("uint8array"),
    );
    if (
      !source.getPageCount() ||
      target.getPageCount() + source.getPageCount() > 1000
    )
      throw new PublicError(
        "Limite de 1 000 pages par cahier. Choisissez les fichiers séparés.",
      );
    if (
      source.catalog.has(PDFName.of("AcroForm")) ||
      source.catalog.has(PDFName.of("Perms"))
    )
      throw new PublicError(
        "Un PDF contient un formulaire ou une signature à conserver dans le fichier original.",
      );
    const pages = await target.copyPages(source, source.getPageIndices());
    for (const page of pages) target.addPage(page);
  }
  target.setTitle("Bordereau et pièces communiquées");
  const pdf = await target.save();
  if (pdf.length > 64 * 1024 * 1024)
    throw new PublicError(
      "Cahier trop volumineux. Choisissez les fichiers séparés.",
    );
  return Buffer.from(pdf);
}
