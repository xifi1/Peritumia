import { posix } from "node:path";
import { createHash } from "node:crypto";
import {
  openCheckedZip,
  readZipPart,
  archiveZipLimits,
  documentError,
} from "./document-zip";
import type { MessageArchive } from "./eml";
const MiB = 1024 * 1024;
const hash = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const fail = (message: string) => documentError(message, 400);
type ArchiveFile = MessageArchive["files"][number];

// ZIPs without a Unicode filename flag may use the original ZIP code page.
const dosFilenameCharacters =
  "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ";
function decodeZipFilename(data: Uint8Array | string[]) {
  const bytes =
    data instanceof Uint8Array ? data : Uint8Array.from(data, Number);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return Array.from(bytes, (b) =>
      b < 128 ? String.fromCharCode(b) : dosFilenameCharacters[b - 128],
    ).join("");
  }
}

export async function inspectBarreauZip(
  buffer: Buffer,
  name: string,
  signal?: AbortSignal,
): Promise<MessageArchive> {
  if (buffer.length > 20 * MiB || !name.toLowerCase().endsWith(".zip"))
    throw fail("Choisissez un export ZIP e-Barreau de 20 Mo au maximum.");
  const zip = await openCheckedZip(buffer, archiveZipLimits, decodeZipFilename);
  const entries = Object.values(zip.files);
  const files: ArchiveFile[] = [];
  const budget = { remaining: archiveZipLimits.total };
  for (const entry of entries) {
    signal?.throwIfAborted();
    if (entry.dir) continue;
    const path = entry.name.replaceAll("\\", "/").normalize("NFC");
    if (
      entry.unsafeOriginalName !== entry.name ||
      path.length > 512 ||
      /^(?:\/|\w+:)|[\x00-\x1f]/.test(path) ||
      path.split("/").some((part) => !part || part === "." || part === "..") ||
      files.some((f) => f.path === path)
    )
      throw fail(
        "L’archive contient un chemin de fichier invalide ou dupliqué.",
      );
    const name = posix.basename(path);
    if (path.startsWith("__MACOSX/") || name === ".DS_Store") continue;
    const bytes = await readZipPart(
      entry,
      budget,
      archiveZipLimits.part(),
      true,
      signal,
    );
    const digest = hash(bytes);
    const body = /^corps du message\.pdf$/i.test(name);
    files.push({
      path,
      name,
      size: bytes.length,
      bytes,
      hash: digest,
      body,
      duplicatePath: !body
        ? files.find((f) => !f.body && f.hash === digest)?.path
        : undefined,
    });
  }
  if (files.filter((f) => f.body).length !== 1)
    throw fail(
      "L’export e-Barreau doit contenir un seul fichier « Corps du message.pdf ».",
    );
  const identity = files
    .map((f) => [f.path, f.hash])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return {
    id: hash(Buffer.from(JSON.stringify(identity))),
    originalHash: hash(buffer),
    name,
    files,
  };
}
