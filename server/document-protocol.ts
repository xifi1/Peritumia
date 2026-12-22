import { request, type IncomingMessage } from "node:http";
import { z } from "zod";
import { createHash } from "node:crypto";
import type { DocumentJob } from "./document-child";
import type { MessageArchive } from "./eml";
import { documentError } from "./document-zip";
import { PublicError } from "./public-error";

const MiB = 1024 * 1024;
export const unavailableWorker = () =>
  new PublicError(
    "Le traitement isolé des documents est indisponible. Réessayez dans quelques instants.",
    503,
  );

// Both sides bound the declared and actual length. Do not deserialize JS
// objects from the parser service. Only JSON and raw bytes cross the socket.
export async function readPacket(stream: IncomingMessage, maximum: number) {
  const length = Number(stream.headers["content-length"]);
  if (!Number.isSafeInteger(length) || length < 1 || length > maximum)
    throw unavailableWorker();
  const data = Buffer.allocUnsafe(length);
  let offset = 0;
  for await (const part of stream) {
    offset += part.length;
    if (offset > length) throw unavailableWorker();
    (part as Buffer).copy(data, offset - part.length);
  }
  if (offset !== length) throw unavailableWorker();
  return data;
}

const archiveSchema = z.object({
  originalHash: z.hash("sha256"),
  id: z.hash("sha256"),
  name: z.string().max(512),
  email: z
    .object({
      fileName: z.string(),
      sender: z.string(),
      recipients: z.string(),
      date: z.string(),
      excerpt: z.string(),
    })
    .optional(),
  files: z
    .array(
      z.object({
        path: z.string().min(1).max(512),
        name: z.string().min(1).max(512),
        hash: z.hash("sha256"),
        size: z
          .int()
          .nonnegative()
          .max(20 * MiB),
        bytes: z.string(),
        body: z.boolean(),
        duplicatePath: z.string().optional(),
      }),
    )
    .max(201),
});

function bytesHash(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}
function decodeArchive(value: unknown, original: Buffer): MessageArchive {
  const archive = archiveSchema.parse(value);
  if (archive.originalHash !== bytesHash(original)) throw unavailableWorker();
  let total = 0;
  const paths = new Set<string>();
  const files = archive.files.map((file) => {
    const bytes = Buffer.from(file.bytes, "base64");
    total += bytes.length;
    if (
      total > 48 * MiB ||
      bytes.length !== file.size ||
      bytesHash(bytes) !== file.hash ||
      paths.has(file.path) ||
      file.path
        .split("/")
        .some((part) => !part || part === "." || part === "..") ||
      /[\\\x00-\x1f\x7f]/.test(file.path)
    )
      throw unavailableWorker();
    paths.add(file.path);
    return { ...file, bytes };
  });
  return { ...archive, files };
}

const page = z.object({
  number: z.int().positive(),
  text: z.string().max(2_000_000),
  ocr: z.boolean().optional(),
  mixedPdf: z.boolean().optional(),
});
function decodeReply(
  job: DocumentJob,
  data: Buffer,
  original: Buffer,
): unknown {
  switch (job.kind) {
    case "hearing-pdfs":
    case "stamp-pdf":
    case "redacted-copy":
    case "render-template":
    case "render-letterhead":
      if (data.length > 64 * MiB) throw unavailableWorker();
      return data;
  }
  const result: unknown = JSON.parse(data.toString("utf8"));
  switch (job.kind) {
    case "preflight-word":
      return z
        .strictObject({
          comments: z.boolean(),
          changes: z.boolean(),
          hidden: z.boolean(),
          placeholders: z.boolean(),
          text: z.string().max(2_000_000),
        })
        .parse(result);
    case "check-deposit":
      return z.null().parse(result) ?? undefined;
    case "inspect-zip":
    case "inspect-eml":
      return decodeArchive(result, original);
    case "pdf-page-count":
      return z.int().min(1).max(150).parse(result);
    case "word":
    case "preview-text":
      return z.string().max(2_000_000).parse(result);
    case "extract":
      return z
        .array(page)
        .max(150)
        .refine(
          (rows) => rows.reduce((n, x) => n + x.text.length, 0) <= 2_000_000,
        )
        .parse(result);
    case "preview-page":
      return page
        .extend({
          ocr: z.boolean(),
          total: z.int().positive(),
          image: z.string(),
        })
        .parse(result);
    case "redaction-page":
      return z
        .object({
          page: z.int().positive(),
          total: z.int().positive(),
          image: z.string(),
        })
        .parse(result);
    case "inspect-template":
      return z
        .object({ fields: z.array(z.string()), contentMarker: z.boolean() })
        .parse(result);
  }
}

export function isolatedParser<T>(
  job: DocumentJob,
  buffer: Buffer,
  signal: AbortSignal,
) {
  const socketPath = process.env.PERITUMIA_DOCUMENT_SOCKET;
  if (!socketPath) throw unavailableWorker();
  const metadata = Buffer.from(JSON.stringify(job));
  if (metadata.length > 8 * MiB)
    throw documentError("Les données du traitement sont trop volumineuses.");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(metadata.length);
  return new Promise<T>((resolve, reject) => {
    const fail = () =>
      reject(
        signal.aborted
          ? documentError("Traitement interrompu ou délai dépassé.", 408)
          : unavailableWorker(),
      );
    const req = request(
      {
        socketPath,
        path: "/process",
        method: "POST",
        signal,
        agent: false,
        headers: {
          "Content-Length": length.length + metadata.length + buffer.length,
        },
      },
      async (res) => {
        try {
          const data = await readPacket(
            res,
            res.statusCode === 200 ? 68 * MiB : 4096,
          );
          if (res.statusCode === 200) {
            resolve(decodeReply(job, data, buffer) as T);
          } else if (
            [400, 404, 408, 413, 422, 429].includes(res.statusCode ?? 0)
          ) {
            const { message } = z
              .object({ message: z.string().min(1).max(512) })
              .parse(JSON.parse(data.toString()));
            reject(documentError(message, res.statusCode));
          } else fail();
        } catch {
          res.destroy();
          fail();
        }
      },
    );
    req.on("error", fail);
    req.write(length);
    req.write(metadata);
    req.end(buffer);
  });
}
