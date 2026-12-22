import { PublicError } from "./public-error";
import type { PDFPageProxy } from "pdfjs-dist/types/src/display/api";
import mammoth from "mammoth";
import { createWorker } from "tesseract.js";
import { createCanvas } from "@napi-rs/canvas";
import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { checkWordInflation, documentError } from "./document-zip";
import { validateDepositedWord } from "./word-template-file";
const models = process.env.PERITUMIA_OCR_DIR;
const cacheDir = resolve(process.env.PERITUMIA_LOCAL_OCR_CACHE || ".data");
const maxText = 2_000_000;
export function textBudget(text: string, remaining = maxText) {
  if (text.length > remaining)
    throw documentError("Le texte extrait dépasse la taille maximale admise.");
  return text;
}
export async function convertWord(buffer: Buffer, html: boolean) {
  await checkWordInflation(buffer);
  const { value } = html
    ? await mammoth.convertToHtml({ buffer }, { externalFileAccess: false })
    : await mammoth.extractRawText({ buffer });
  return textBudget(value, html ? 1_000_000 : maxText);
}
async function openPdf(buffer: Buffer) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    canvasMaxAreaInBytes: 88_000_000,
  });
  const pdf = await loading.promise;
  if (pdf.numPages > 150) {
    await loading.destroy();
    throw new PublicError(
      "Limite du pilote : 150 pages par fichier. Divisez ce document.",
    );
  }
  return { pdf, loading };
}

export async function pdfPageCount(buffer: Buffer) {
  const { pdf, loading } = await openPdf(buffer);
  try {
    return pdf.numPages;
  } finally {
    await loading.destroy();
  }
}

async function nativeText(page: PDFPageProxy, remaining = maxText) {
  const reader = page.streamTextContent().getReader();
  const parts: string[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const item of value.items) {
        if (!("str" in item)) continue;
        const text = textBudget(
          item.str + (item.hasEOL ? "\n" : " "),
          remaining,
        );
        remaining -= text.length;
        parts.push(text);
      }
    }
  } finally {
    await reader.cancel();
  }
  return parts.join("");
}

// PDF images occupy the transformed unit square. Count their displayed area
// (including tiled scans), not their resolution: a small logo may be high DPI.
const areaScale = ([a, b, c, d]: number[]) => Math.abs(a * d - b * c);
async function pageGraphics(page: PDFPageProxy) {
  const { OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const [x0, y0, x1, y1] = page.view;
  const threshold = Math.abs((x1 - x0) * (y1 - y0)) * 0.05;
  const { fnArray, argsArray } = await page.getOperatorList();
  const stack: number[] = [];
  let scale = 1;
  let area = 0;
  let paths = false;
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i];
    const args = argsArray[i];
    switch (op) {
      case OPS.save:
      case OPS.paintFormXObjectBegin:
        stack.push(scale);
        if (op === OPS.paintFormXObjectBegin && args[0])
          scale *= areaScale(args[0]);
        break;
      case OPS.restore:
      case OPS.paintFormXObjectEnd:
        scale = stack.pop() ?? 1;
        break;
      case OPS.transform:
        scale *= areaScale(args);
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
        area += scale;
        break;
      case OPS.paintImageXObjectRepeat:
        area += scale * Math.abs(args[1] * args[2]) * (args[3].length / 2);
        break;
      case OPS.paintImageMaskXObjectRepeat:
        area += scale * areaScale(args.slice(1, 5)) * (args[5].length / 2);
        break;
      case OPS.paintInlineImageXObjectGroup:
      case OPS.paintImageMaskXObjectGroup:
        for (const tile of args[
          op === OPS.paintInlineImageXObjectGroup ? 1 : 0
        ])
          area += scale * areaScale(tile.transform);
        break;
      case OPS.constructPath:
      case OPS.rawFillPath:
      case OPS.shadingFill:
        paths = true;
        break;
    }
    if (area >= threshold) return { image: true, paths };
  }
  return { image: false, paths };
}

async function extractionPlan(
  page: PDFPageProxy,
  text: string,
  force: boolean,
) {
  const length = text.trim().length;
  const { image, paths } = await pageGraphics(page);
  // Keep automatic OCR for a scan with a short footer. With substantial
  // native text, flag the unread image and let the user compare both layers.
  return {
    ocr: force || !length || (length < 30 && (image || paths)),
    image,
    canKeepNative: !force && !!length && image,
  };
}

export function pdfText(
  native: string,
  recognized: string | undefined,
  image: boolean,
) {
  const normalize = (s: string) => s.trim().replace(/\s+/gu, " ");
  const original = normalize(native);
  const read = normalize(textBudget(recognized || ""));
  const mixedPdf = image && (!read || original.includes(read));
  // Never discard an exact reference just because the recognizer misread it.
  const text =
    !read || original.includes(read)
      ? native
      : !original || read.includes(original)
        ? recognized!
        : native.trimEnd() + "\n\n[Lecture OCR de la page]\n" + recognized;
  return {
    text: textBudget(text),
    ocr: recognized !== undefined,
    ...(mixedPdf && { mixedPdf: true }),
  };
}

// A short native-text preview lets the cabinet identify an attachment before
// import. Scans are handled by the regular extraction workflow after selection.
export async function previewAttachmentText(buffer: Buffer, name: string) {
  if (!name.toLowerCase().endsWith(".pdf")) {
    if (!/\.(?:docx|md|txt)$/i.test(name)) return "";
    const pages = await extractDocument(buffer, name);
    return pages[0]?.text.slice(0, 4000).trim() || "";
  }
  const { pdf, loading } = await openPdf(buffer);
  try {
    let excerpt = "";
    for (
      let i = 1;
      i <= Math.min(pdf.numPages, 3) && excerpt.length < 4000;
      i++
    ) {
      const page = await pdf.getPage(i);
      excerpt += (await nativeText(page)) + "\n";
      page.cleanup();
    }
    return excerpt.slice(0, 4000).trim();
  } finally {
    await loading.destroy();
  }
}

const maxDocumentPixels = 160_000_000;
export function chargeOcrPixels(
  budget: { pixels: number },
  width: number,
  height: number,
) {
  const pixels = Math.ceil(width) * Math.ceil(height);
  if (
    !Number.isSafeInteger(pixels) ||
    width <= 0 ||
    height <= 0 ||
    pixels > 22_000_000 ||
    pixels > budget.pixels
  )
    throw documentError(
      "Le nombre de pixels dépasse le budget de traitement OCR.",
    );
  budget.pixels -= pixels;
}
async function renderPage(page: PDFPageProxy, budget: { pixels: number }) {
  const viewport = page.getViewport({ scale: 1.6 });
  chargeOcrPixels(budget, viewport.width, viewport.height);
  const canvas = createCanvas(
    Math.ceil(viewport.width),
    Math.ceil(viewport.height),
  );
  await page.render({
    canvas: canvas as any,
    canvasContext: canvas.getContext("2d") as any,
    viewport,
  }).promise;
  return canvas.toBuffer("image/png");
}

// The isolated worker has no network and no mount of the database volume.
// Explicit model paths prevent any CDN fallback or cache writes.
async function startOcr(canKeepNative: boolean) {
  if (models) {
    try {
      await Promise.all(
        ["fra", "eng"].map((lang) =>
          access(resolve(models, lang + ".traineddata")),
        ),
      );
    } catch {
      // The mixed-page warning is still necessary when the short native
      // header is all we can recover without a configured OCR language pack.
      if (canKeepNative) return;
      throw new PublicError(
        "L’OCR local est indisponible. Vérifiez les modèles français et anglais avant de réessayer.",
        503,
      );
    }
  }
  return createWorker(
    "fra+eng",
    1,
    models
      ? { langPath: resolve(models), gzip: false, cacheMethod: "none" }
      : { cachePath: cacheDir },
  );
}

export async function previewPdfPage(
  buffer: Buffer,
  number: number,
  forceOcr: boolean,
) {
  const { pdf, loading } = await openPdf(buffer);
  let worker: Awaited<ReturnType<typeof startOcr>> | undefined;
  try {
    if (number > pdf.numPages) throw new PublicError("Page introuvable.");
    const page = await pdf.getPage(number);
    const image = await renderPage(page, { pixels: maxDocumentPixels });
    if (image.length > 12 * 1024 * 1024)
      throw documentError(
        "L’image d’aperçu dépasse la taille maximale admise.",
      );
    const native = await nativeText(page);
    const plan = await extractionPlan(page, native, forceOcr);
    if (plan.ocr) worker = await startOcr(plan.canKeepNative);
    const recognized = worker && (await worker.recognize(image)).data.text;
    return {
      number,
      total: pdf.numPages,
      ...pdfText(native, recognized, plan.image),
      image: image.toString("base64"),
    };
  } finally {
    await worker?.terminate();
    await loading.destroy();
  }
}

export async function extractDocument(
  buffer: Buffer,
  name: string,
  ocrPages: number[] = [],
) {
  const extension = name.toLowerCase().split(".").pop();
  if (extension === "txt" || extension === "md") {
    if (
      buffer.includes(0) ||
      !Buffer.from(buffer.toString("utf8")).equals(buffer)
    )
      throw documentError("Enregistrez le fichier texte en UTF-8.", 422);
    return [{ number: 1, text: textBudget(buffer.toString("utf8")) }];
  }
  if (extension === "docx") {
    // Apply the same active-content and inflation checks to direct imports,
    // extracted attachments and public deposits before a second parser runs.
    try {
      await validateDepositedWord(buffer);
    } catch {
      throw documentError(
        "Choisissez une copie DOCX lisible, sans macro, objet incorporé ni ressource externe à charger.",
        422,
      );
    }
    return [
      {
        number: 1,
        text: textBudget((await mammoth.extractRawText({ buffer })).value),
      },
    ];
  }
  if (extension !== "pdf")
    throw new PublicError("Formats acceptés : PDF, DOCX, TXT et MD.");
  const { pdf, loading } = await openPdf(buffer);
  const pages: {
    number: number;
    text: string;
    ocr?: boolean;
    mixedPdf?: boolean;
  }[] = [];
  let worker: Awaited<ReturnType<typeof startOcr>> | undefined;
  try {
    if (ocrPages.some((number) => number > pdf.numPages))
      throw new PublicError("Page OCR introuvable.");
    const budget = { pixels: maxDocumentPixels };
    let remaining = maxText;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const native = await nativeText(page, remaining);
      const plan = await extractionPlan(page, native, ocrPages.includes(i));
      let recognized: string | undefined;
      if (plan.ocr) {
        const image = await renderPage(page, budget);
        worker ||= await startOcr(plan.canKeepNative);
        if (worker) recognized = (await worker.recognize(image)).data.text;
      }
      const result = pdfText(native, recognized, plan.image);
      remaining -= textBudget(result.text, remaining).length;
      pages.push({ number: i, ...result });
      page.cleanup();
    }
    return pages;
  } finally {
    await worker?.terminate();
    await loading.destroy();
  }
}
