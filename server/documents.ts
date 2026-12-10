import type { PDFPageProxy } from "pdfjs-dist/types/src/display/api";
import mammoth from "mammoth";
import { createWorker } from "tesseract.js";
import { createCanvas } from "@napi-rs/canvas";
import { dataDir } from "./store";
async function openPdf(buffer: Buffer) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });
  const pdf = await loading.promise;
  if (pdf.numPages > 150) {
    await loading.destroy();
    throw new Error(
      "Limite du pilote : 150 pages par fichier. Divisez ce document.",
    );
  }
  return { pdf, loading };
}

async function nativeText(page: PDFPageProxy) {
  const content = await page.getTextContent();
  return content.items
    .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""))
    .join("");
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

async function renderPage(page: PDFPageProxy) {
  const viewport = page.getViewport({ scale: 1.6 });
  if (viewport.width * viewport.height > 22000000)
    throw new Error("Une page dépasse la taille maximale de traitement OCR.");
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

const startOcr = () => createWorker("fra+eng", 1, { cachePath: dataDir });

export async function previewPdfPage(
  buffer: Buffer,
  number: number,
  forceOcr: boolean,
) {
  const { pdf, loading } = await openPdf(buffer);
  let worker: Awaited<ReturnType<typeof startOcr>> | undefined;
  try {
    if (number > pdf.numPages) throw new Error("Page introuvable.");
    const page = await pdf.getPage(number);
    const image = await renderPage(page);
    let text = await nativeText(page);
    const ocr = forceOcr || text.trim().length < 30;
    if (ocr) {
      worker = await startOcr();
      text = (await worker.recognize(image)).data.text;
    }
    return {
      number,
      total: pdf.numPages,
      text,
      ocr,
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
  if (extension === "txt" || extension === "md")
    return [{ number: 1, text: buffer.toString("utf8") }];
  if (extension === "docx")
    return [
      { number: 1, text: (await mammoth.extractRawText({ buffer })).value },
    ];
  if (extension !== "pdf")
    throw new Error("Formats acceptés : PDF, DOCX, TXT et MD.");
  const { pdf, loading } = await openPdf(buffer);
  const pages: { number: number; text: string; ocr?: boolean }[] = [];
  let worker: Awaited<ReturnType<typeof startOcr>> | undefined;
  try {
    if (ocrPages.some((number) => number > pdf.numPages))
      throw new Error("Page OCR introuvable.");
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      let text = await nativeText(page);
      const ocr = ocrPages.includes(i) || text.trim().length < 30;
      if (ocr) {
        const image = await renderPage(page);
        worker ||= await startOcr();
        text = (await worker.recognize(image)).data.text;
      }
      pages.push({ number: i, text, ocr });
      page.cleanup();
    }
    return pages;
  } finally {
    await worker?.terminate();
    await loading.destroy();
  }
}
export function selectContext(
  pieces: {
    id?: string;
    name: string;
    pages: { number: number; text: string }[];
  }[],
  question: string,
  budget = 90000,
) {
  const words =
    question.toLocaleLowerCase("fr").match(/[\p{L}\p{N}]{4,}/gu) || [];
  const all = pieces.flatMap((p) =>
    p.pages.map((page) => ({
      id: p.id,
      name: p.name,
      ...page,
      score: words.reduce(
        (n, w) => n + (page.text.toLocaleLowerCase("fr").includes(w) ? 1 : 0),
        0,
      ),
    })),
  );
  const total = all.reduce((n, p) => n + p.text.length + 80, 0);
  const ranked =
    total > budget ? [...all].sort((a, b) => b.score - a.score) : all;
  const selected = [];
  let remaining = budget;
  for (const p of ranked) {
    if (remaining < 200) break;
    const text = p.text.slice(0, remaining);
    remaining -= text.length + 80;
    selected.push({
      id: p.id,
      page: p.number,
      text: `[Pièce : ${p.name} — page ${p.number}]\n${text}`,
    });
  }
  return {
    text: selected.map((item) => item.text).join("\n\n"),
    excerpts: selected,
    partial: total > budget,
    pagesIncluded: selected.length,
    pagesTotal: all.length,
  };
}
