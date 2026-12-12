import {
  convertWord,
  pdfPageCount,
  extractDocument,
  previewAttachmentText,
  previewPdfPage,
} from "./document-processing";
import type { RedactionArea } from "../shared/pdf-redaction";
export type DocumentJob =
  | { kind: "extract"; name: string; ocrPages: number[] }
  | { kind: "preview-page"; page: number; ocr: boolean }
  | { kind: "preview-text"; name: string }
  | { kind: "inspect-eml"; name: string }
  | { kind: "word"; html: boolean }
  | { kind: "pdf-page-count" }
  | { kind: "hearing-pdfs" }
  | {
      kind: "stamp-pdf";
      number: number;
      stamp: import("../shared/exhibit-stamp").Stamp;
    }
  | { kind: "check-deposit" }
  | { kind: "redaction-page"; page: number }
  | { kind: "redacted-copy"; areas: RedactionArea[] }
  | { kind: "inspect-template" };
export type DocumentReply =
  | { ok: true; value: unknown }
  | { ok: false; message: string; status?: number };
process.once("disconnect", () => process.exit());
process.once(
  "message",
  async ({ job, buffer }: { job: DocumentJob; buffer: Buffer }) => {
    let reply: DocumentReply;
    try {
      let value;
      switch (job.kind) {
        case "stamp-pdf":
          value = await (
            await import("./exhibit-stamp")
          ).stampPdf(buffer, job.number, job.stamp);
          break;
        case "redaction-page":
          value = await (
            await import("./pdf-redaction")
          ).redactionPage(buffer, job.page);
          break;
        case "redacted-copy":
          value = await (
            await import("./pdf-redaction")
          ).buildRedaction(buffer, job.areas);
          break;
        case "inspect-eml":
          value = await (await import("./eml")).inspectEml(buffer, job.name);
          break;
        case "extract":
          value = await extractDocument(buffer, job.name, job.ocrPages);
          break;
        case "preview-page":
          value = await previewPdfPage(buffer, job.page, job.ocr);
          break;
        case "preview-text":
          value = await previewAttachmentText(buffer, job.name);
          break;
        case "pdf-page-count":
          value = await pdfPageCount(buffer);
          break;
        case "hearing-pdfs":
          value = await (
            await import("./hearing-pdf")
          ).combineHearingPdfs(buffer);
          break;
        case "check-deposit":
          await (
            await import("./word-template-file")
          ).validateDepositedWord(buffer);
          break;
        case "inspect-template":
          value = await (
            await import("./word-template-file")
          ).inspectWordTemplate(buffer);
          break;
        case "word":
          value = await convertWord(buffer, job.html);
          break;
      }
      reply = { ok: true, value };
    } catch (e) {
      reply = {
        ok: false,
        message:
          e instanceof Error ? e.message : "Traitement du document impossible.",
        status: (e as { status?: number })?.status,
      };
    }
    process.send!(reply, () => process.exit());
  },
);
