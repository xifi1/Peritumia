import {
  convertWord,
  extractDocument,
  previewAttachmentText,
  previewPdfPage,
} from "./document-processing";
export type DocumentJob =
  | { kind: "extract"; name: string; ocrPages: number[] }
  | { kind: "preview-page"; page: number; ocr: boolean }
  | { kind: "preview-text"; name: string }
  | { kind: "word"; html: boolean }
  | { kind: "check-deposit" }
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
        case "extract":
          value = await extractDocument(buffer, job.name, job.ocrPages);
          break;
        case "preview-page":
          value = await previewPdfPage(buffer, job.page, job.ocr);
          break;
        case "preview-text":
          value = await previewAttachmentText(buffer, job.name);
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
