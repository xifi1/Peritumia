import {
  createCanvas,
  loadImage,
  PDFDocument,
  type SKRSContext2D,
} from "@napi-rs/canvas";
import type { PDFPageProxy } from "pdfjs-dist/types/src/display/api";
import { z } from "zod";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { documentError } from "./document-zip";
import type { RedactionArea } from "../shared/pdf-redaction";

const coordinate = z.number().min(0).max(1);
export const areasSchema = z
  .array(
    z
      .object({
        page: z.int().min(1).max(150),
        left: coordinate,
        top: coordinate,
        right: coordinate,
        bottom: coordinate,
      })
      .refine(
        (area) => area.left < area.right && area.top < area.bottom,
        "Zone vide ou inversée.",
      ),
  )
  .min(1)
  .max(500);

const MiB = 1024 * 1024;
const pdfAssets = dirname(
  createRequire(import.meta.url).resolve("pdfjs-dist/package.json"),
);
async function withPdf<T>(
  buffer: Buffer,
  run: (
    pdf: import("pdfjs-dist/types/src/display/api").PDFDocumentProxy,
  ) => Promise<T>,
) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: false,
    cMapUrl: pdfAssets + "/cmaps/",
    standardFontDataUrl: pdfAssets + "/standard_fonts/",
    wasmUrl: pdfAssets + "/wasm/",
    stopAtErrors: true,
    canvasMaxAreaInBytes: 88_000_000,
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 150)
      throw documentError("Le fichier dépasse la limite de 150 pages.");
    return await run(pdf);
  } finally {
    await task.destroy();
  }
}

async function render(
  page: PDFPageProxy,
  budget: { pixels: number },
  areas: RedactionArea[],
) {
  const viewport = page.getViewport({ scale: 1.6 });
  const width = Math.ceil(viewport.width),
    height = Math.ceil(viewport.height);
  const pixels = width * height;
  if (
    !Number.isSafeInteger(pixels) ||
    width < 1 ||
    height < 1 ||
    width > 16384 ||
    height > 16384 ||
    pixels > 22_000_000 ||
    pixels > budget.pixels
  )
    throw documentError(
      "Dimensions ou nombre de pages trop importants pour la copie expurgée.",
    );
  budget.pixels -= pixels;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  // Use exactly the same rotated crop box and annotation settings in the editor and export.
  await page.render({
    canvas: canvas as any,
    canvasContext: ctx as any,
    viewport,
    background: "white",
    annotationMode: 0,
  }).promise;
  ctx.fillStyle = "#000";
  for (const area of areas) {
    const x = Math.floor(area.left * width),
      y = Math.floor(area.top * height);
    ctx.fillRect(
      x,
      y,
      Math.ceil(area.right * width) - x,
      Math.ceil(area.bottom * height) - y,
    );
  }
  const png = canvas.toBuffer("image/png");
  if (png.length > 12 * MiB)
    throw documentError("L’image d’une page dépasse 12 Mo.");
  return png;
}

export async function redactionPage(buffer: Buffer, pageNumber: number) {
  return withPdf(buffer, async (pdf) => {
    if (
      !Number.isInteger(pageNumber) ||
      pageNumber < 1 ||
      pageNumber > pdf.numPages
    )
      throw documentError("Page introuvable.", 404);
    const page = await pdf.getPage(pageNumber);
    const image = await render(page, { pixels: 22_000_000 }, []);
    return {
      page: pageNumber,
      total: pdf.numPages,
      image: image.toString("base64"),
    };
  });
}

export async function buildRedaction(buffer: Buffer, input: RedactionArea[]) {
  const areas = areasSchema.parse(input);
  return withPdf(buffer, async (pdf) => {
    if (areas.some((area) => area.page > pdf.numPages))
      throw documentError("Une zone désigne une page absente.", 400);
    const result = new PDFDocument({ creator: "Peritumia" });
    const budget = { pixels: 160_000_000 };
    let encoded = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      try {
        const bitmap = await render(
          page,
          budget,
          areas.filter((area) => area.page === n),
        );
        encoded += bitmap.length;
        if (encoded > 32 * MiB)
          throw documentError(
            "La copie expurgée dépasse la capacité de traitement de 32 Mo.",
          );
        const { width, height } = page.getViewport({ scale: 1 });
        // Only decoded, flattened pixels enter the fresh PDF. Never copy input PDF objects.
        const ctx = result.beginPage(width, height) as SKRSContext2D;
        ctx.drawImage(await loadImage(bitmap), 0, 0, width, height);
        result.endPage();
      } finally {
        page.cleanup();
      }
    }
    const bytes = result.close();
    if (bytes.length > 32 * MiB)
      throw documentError("La copie expurgée dépasse 32 Mo.");
    return bytes;
  });
}
