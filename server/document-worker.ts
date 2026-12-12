// Run only in the dedicated container. This process has no SQL connection,
// app secrets, business volumes, listening TCP port or network interface.
import { chmodSync, lstatSync, unlinkSync } from "node:fs";
import { createServer } from "node:http";
import { isAbsolute } from "node:path";
import { runParser } from "./document-process";
import type { DocumentJob } from "./document-child";
import type { MessageArchive } from "./eml";
import { readPacket } from "./document-protocol";
import { DocumentQueue } from "./document-queue";
import { PublicError } from "./public-error";

const socket = process.env.PERITUMIA_DOCUMENT_SOCKET;
if (
  !socket ||
  !isAbsolute(socket) ||
  !isAbsolute(process.env.PERITUMIA_OCR_DIR ?? "")
)
  throw new Error(
    "Configurez le socket et les modèles OCR locaux du service documentaire.",
  );
const previous = lstatSync(socket, { throwIfNoEntry: false });
if (previous) {
  if (!previous.isSocket() || previous.uid !== process.getuid?.())
    throw new Error("Le chemin du service documentaire est occupé.");
  unlinkSync(socket);
}
process.umask(0o077);
const MiB = 1024 * 1024;
const queue = new DocumentQueue(1, 1);
const server = createServer(
  { requestTimeout: 20_000, headersTimeout: 5_000 },
  async (req, res) => {
    res.setHeader("Connection", "close");
    if (req.method !== "POST" || req.url !== "/process") {
      res.writeHead(404).end();
      return;
    }
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    try {
      await queue.run(async (signal) => {
        const packet = await readPacket(req, 33 * MiB + 4);
        const n = packet.readUInt32BE();
        if (
          n > 8 * MiB ||
          n + 4 > packet.length ||
          packet.length - n - 4 > 25 * MiB
        )
          throw new Error();
        const job: DocumentJob = JSON.parse(packet.toString("utf8", 4, n + 4));
        const buffer = packet.subarray(n + 4);
        if (signal.aborted) return;
        const result = await runParser(job, buffer, signal);
        if (signal.aborted) return;
        let body: Buffer;
        if (Buffer.isBuffer(result)) body = result;
        else if (job.kind === "inspect-eml" || job.kind === "inspect-zip") {
          const archive = result as MessageArchive;
          body = Buffer.from(
            JSON.stringify({
              ...archive,
              files: archive.files.map((f) => ({
                ...f,
                bytes: f.bytes.toString("base64"),
              })),
            }),
          );
        } else body = Buffer.from(JSON.stringify(result ?? null));
        if (body.length > 68 * MiB) throw new Error();
        res.writeHead(200, { "Content-Length": body.length }).end(body);
      }, controller.signal);
    } catch (error) {
      if (res.destroyed || res.headersSent) return;
      const status = Number((error as { status?: number })?.status);
      const known =
        error instanceof PublicError &&
        [400, 404, 408, 413, 422, 429].includes(status);
      const message = known
        ? error.message.slice(0, 512)
        : "Le document est illisible ou son format n’est pas pris en charge.";
      const body = Buffer.from(JSON.stringify({ message }));
      res
        .writeHead(known ? status : 422, { "Content-Length": body.length })
        .end(body);
    }
  },
);
server.maxConnections = 3;
server.listen(socket, () => chmodSync(socket, 0o600));
