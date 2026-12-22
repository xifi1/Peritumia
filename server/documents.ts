import { runParser } from "./document-process";
import { isolatedParser, unavailableWorker } from "./document-protocol";
import { documentSecurityStatus, screenDocument } from "./document-security";
import type { MessageArchive } from "./eml";
import { DocumentQueue } from "./document-queue";
import { documentError } from "./document-zip";
import type { DocumentJob } from "./document-child";
import type * as processing from "./document-processing";
import type { RedactionArea } from "../shared/pdf-redaction";
import type { Piece } from "../src/types";
import { PublicError } from "./public-error";

const queue = new DocumentQueue();
function processDocument<T>(
  job: DocumentJob,
  buffer: Buffer,
  signal?: AbortSignal,
): Promise<T> {
  if (
    "name" in job &&
    (!job.name ||
      job.name.length > 512 ||
      /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(job.name))
  )
    return Promise.reject(documentError("Nom de fichier invalide.", 400));
  if (buffer.length > 25 * 1024 * 1024)
    return Promise.reject(
      documentError("Le fichier dépasse la limite de traitement."),
    );
  return queue.run(async (active) => {
    await screenDocument(buffer, active);
    const worker = documentSecurityStatus().worker;
    if (worker === "unconfigured") throw unavailableWorker();
    const value =
      worker === "isolated"
        ? await isolatedParser<T>(job, buffer, active)
        : await runParser<T>(job, buffer, active);
    if (job.kind === "inspect-eml" || job.kind === "inspect-zip") {
      // Scan individual attachments, including formats without a preview,
      // before any extracted content leaves the quarantine boundary.
      for (const file of (value as MessageArchive).files) {
        if (file.bytes.length) await screenDocument(file.bytes, active);
      }
    }
    return value;
  }, signal);
}
export function extractDocument(
  buffer: Buffer,
  name: string,
  ocrPages: number[] = [],
  signal?: AbortSignal,
) {
  return processDocument<
    Awaited<ReturnType<typeof processing.extractDocument>>
  >({ kind: "extract", name, ocrPages }, buffer, signal);
}
export function previewPdfPage(
  buffer: Buffer,
  page: number,
  ocr: boolean,
  signal?: AbortSignal,
) {
  return processDocument<Awaited<ReturnType<typeof processing.previewPdfPage>>>(
    { kind: "preview-page", page, ocr },
    buffer,
    signal,
  );
}
export function inspectEmailMessage(
  buffer: Buffer,
  name: string,
  signal?: AbortSignal,
) {
  return processDocument<import("./eml").MessageArchive>(
    { kind: "inspect-eml", name },
    buffer,
    signal,
  );
}

export function inspectBarreauZip(
  buffer: Buffer,
  name: string,
  signal?: AbortSignal,
) {
  return processDocument<MessageArchive>(
    { kind: "inspect-zip", name },
    buffer,
    signal,
  );
}

export function renderWordTemplate(
  buffer: Buffer,
  values: ReadonlyMap<string, string>,
  content: Buffer | null,
) {
  return processDocument<Buffer>(
    {
      kind: "render-template",
      values: [...values],
      content: content?.toString("base64") ?? null,
    },
    buffer,
  );
}
export function renderClientLetterhead(
  buffer: Buffer,
  values: ReadonlyMap<string, string>,
  content: Buffer,
) {
  return processDocument<Buffer>(
    {
      kind: "render-letterhead",
      values: [...values],
      content: content.toString("base64"),
    },
    buffer,
  );
}

export function previewAttachmentText(
  buffer: Buffer,
  name: string,
  signal?: AbortSignal,
) {
  return processDocument<string>(
    { kind: "preview-text", name },
    buffer,
    signal,
  );
}
export function convertWordDocument(
  buffer: Buffer,
  html: boolean,
  signal?: AbortSignal,
) {
  return processDocument<string>({ kind: "word", html }, buffer, signal);
}

export const pdfPageCount = (bytes: Buffer, signal?: AbortSignal) =>
  processDocument<number>({ kind: "pdf-page-count" }, bytes, signal);

export const combineHearingPdfs = (archive: Buffer, signal?: AbortSignal) =>
  processDocument<Buffer>({ kind: "hearing-pdfs" }, archive, signal);

export const stampExhibit = (
  buffer: Buffer,
  number: number,
  stamp: import("../shared/exhibit-stamp").Stamp,
  signal?: AbortSignal,
) =>
  processDocument<Buffer>({ kind: "stamp-pdf", number, stamp }, buffer, signal);

export const checkDepositWord = (buffer: Buffer, signal?: AbortSignal) =>
  processDocument<void>({ kind: "check-deposit" }, buffer, signal);
export const preflightWord = (buffer: Buffer, signal?: AbortSignal) =>
  processDocument<
    Awaited<
      ReturnType<typeof import("./word-template-file").inspectTransmissionWord>
    >
  >({ kind: "preflight-word" }, buffer, signal);
export const redactionPage = (buffer: Buffer, page: number) =>
  processDocument<{ page: number; total: number; image: string }>(
    { kind: "redaction-page", page },
    buffer,
  );
export const redactedCopy = (buffer: Buffer, areas: RedactionArea[]) =>
  processDocument<Buffer>({ kind: "redacted-copy", areas }, buffer);
export const inspectUploadedTemplate = (buffer: Buffer, signal?: AbortSignal) =>
  processDocument<{ fields: string[]; contentMarker: boolean }>(
    { kind: "inspect-template" },
    buffer,
    signal,
  );

// A correction is a new piece. A file name alone must never link two
// unrelated PDFs, nor may a new OCR pass discard an earlier corrected page.
export function ocrRevision(
  piece: Piece,
  source: Piece | undefined,
  ocrPages: number[],
): Piece {
  const pages = [...new Set(ocrPages)].sort((a, b) => a - b);
  if (
    !source?.number ||
    !piece.matterId ||
    piece.matterId !== source.matterId ||
    !piece.contentHash ||
    source.contentHash !== piece.contentHash ||
    !/\.pdf$/i.test(piece.name) ||
    !/\.pdf$/i.test(source.name) ||
    piece.pages.length !== source.pages.length ||
    !pages.length ||
    pages.some((n) => !piece.pages[n - 1]?.ocr)
  )
    throw new PublicError(
      "Impossible d’associer cette correction à l’original. Vérifiez le dossier et le PDF choisi.",
      409,
    );
  let remaining = 2_000_000;
  const corrected = piece.pages.map((page, index) => {
    const previous = source.pages[index];
    const result =
      !pages.includes(page.number) &&
      previous.ocr &&
      previous.number === page.number
        ? previous
        : page;
    remaining -= result.text.length;
    if (remaining < 0)
      throw documentError(
        "Le texte extrait dépasse la taille maximale admise.",
      );
    return result;
  });
  return {
    ...piece,
    pages: corrected,
    ocrRevision: {
      sourceId: source.id,
      sourceNumber: source.number,
      version: (source.ocrRevision?.version ?? 1) + 1,
      pages,
    },
  };
}

export function selectContext(
  pieces: {
    id?: string;
    name: string;
    fileName?: string;
    number?: number;
    temporary?: boolean;
    ocrRevision?: Piece["ocrRevision"];
    pages: Piece["pages"];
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
      fileName: p.fileName ?? p.name,
      pieceNumber: p.number,
      temporary: p.temporary,
      version: p.ocrRevision?.version,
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
    const unit = /\.pdf$/i.test(p.fileName) ? "page" : "bloc";
    const title = p.pieceNumber
      ? `Pièce n° ${p.pieceNumber}`
      : p.temporary
        ? "Pièce temporaire"
        : "Pièce sans numéro";
    const version = p.version ? ` · version OCR ${p.version}` : "";
    const warning = p.mixedPdf ? " · image non lue" : "";
    selected.push({
      id: p.id,
      page: p.number,
      fileName: p.fileName,
      label: `${title} · ${p.name} · ${unit} ${p.number}${version}${warning}`,
      mixedPdf: p.mixedPdf,
      text: `[Pièce : ${p.name} — ${unit} ${p.number}]\n${text}`,
      // Reapply saved passage edits even when RC1 called a text block a page.
      ...(unit === "bloc" && {
        fingerprintText: `[Pièce : ${p.name} — page ${p.number}]\n${text}`,
      }),
    });
  }
  return {
    text: selected.map((item) => item.text).join("\n\n"),
    excerpts: selected,
    partial:
      total > budget ||
      selected.length < all.length ||
      selected.some((item) => item.mixedPdf),
    pagesIncluded: selected.length,
    pagesTotal: all.length,
  };
}
