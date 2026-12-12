import { fork } from "node:child_process";
import { DocumentQueue } from "./document-queue";
import { documentError } from "./document-zip";
import type { DocumentJob, DocumentReply } from "./document-child";
import type * as processing from "./document-processing";
import type { RedactionArea } from "../shared/pdf-redaction";

const queue = new DocumentQueue();
function processDocument<T>(
  job: DocumentJob,
  buffer: Buffer,
  signal?: AbortSignal,
): Promise<T> {
  if (buffer.length > 25 * 1024 * 1024)
    return Promise.reject(
      documentError("Le fichier dépasse la limite de traitement."),
    );
  return queue.run(
    (active) =>
      new Promise<T>((resolve, reject) => {
        // Native PDF, XML and OCR code may not yield. A process boundary makes the
        // deadline enforceable and also stops the OCR library’s nested workers.
        const child = fork(
          new URL("./document-child.ts", import.meta.url),
          [],
          {
            serialization: "advanced",
            stdio: ["ignore", "ignore", "ignore", "ipc"],
            execArgv: ["--max-old-space-size=320", "--import", "tsx"],
          },
        );
        let response: DocumentReply | undefined;
        let error: Error | undefined;
        const stop = () => child.kill("SIGKILL");
        active.addEventListener("abort", stop, { once: true });
        child.once("error", (e) => {
          error = e;
          stop();
        });
        child.once("message", (msg: DocumentReply) => {
          response = msg;
        });
        child.once("close", () => {
          active.removeEventListener("abort", stop);
          if (active.aborted)
            return reject(
              documentError(
                "Traitement du document interrompu ou délai dépassé.",
                408,
              ),
            );
          if (!response)
            return reject(
              error ||
                documentError(
                  "Le traitement a dépassé les capacités disponibles.",
                  413,
                ),
            );
          if (!response.ok)
            return reject(
              Object.assign(new Error(response.message), {
                status: response.status,
              }),
            );
          resolve(response.value as T);
        });
        child.send({ job, buffer }, (e) => {
          if (e) {
            error = e;
            stop();
          }
        });
      }),
    signal,
  );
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
