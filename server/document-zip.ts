import { Readable } from "node:stream";
import { crc32 } from "node:zlib";
import JSZip from "jszip";
import { PublicError } from "./public-error";

const MiB = 1024 * 1024;
export const pdfPageLimit = 150;
export const pdfPageLimitMessage = `Limite du pilote : ${pdfPageLimit} pages par fichier. Divisez ce document.`;
export const wordZipLimits = {
  entries: 2000,
  input: 25 * MiB,
  total: 40 * MiB,
  part: (name: string) =>
    /\.(?:xml|rels|svg)$/i.test(name) ? 5 * MiB : 20 * MiB,
};
export const archiveZipLimits = {
  entries: 200,
  input: 20 * MiB,
  total: 48 * MiB,
  part: () => 20 * MiB,
};
type Limits = typeof wordZipLimits;
const utf8 = new TextDecoder("utf-8", { fatal: true });
const endSignature = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
export const documentError = (message: string, status = 413) =>
  new PublicError(message, status);
const invalid = () =>
  documentError(
    "L’archive contient un répertoire ZIP ambigu, invalide ou non pris en charge.",
    422,
  );
const tooLarge = () =>
  documentError(
    "Le nombre de parties ou la taille décompressée du document dépasse la limite admise.",
  );

// Keep both identities. ZIP producers may encode the same entry name using
// a legacy code page and a Unicode extra field.
export class ZipEntryNames {
  private raw = new Set<string>();
  private canonical = new Set<string>();

  add(bytes: Buffer, spellings: Iterable<string>) {
    const raw = bytes.toString("hex");
    if (this.raw.has(raw)) throw invalid();
    this.raw.add(raw);
    const aliases = new Set<string>();
    for (const spelling of spellings) {
      const name = spelling
        .replaceAll("\\", "/")
        .normalize("NFC")
        .replace(/\/$/, "");
      if (
        !name ||
        name.length > 512 ||
        /^(?:\/|\w+:)|[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name) ||
        name.split("/").some((p) => !p || p === "." || p === "..")
      )
        throw invalid();
      aliases.add(name);
    }
    if (aliases.size !== 1) throw invalid();
    const [name] = aliases;
    if (this.canonical.has(name)) throw invalid();
    this.canonical.add(name);
    return name;
  }
}

// Only single-disk ZIP32 is needed for these bounded uploads. Inspect physical
// records before JSZip indexes names, including the alternate Unicode spelling.
export function inspectZipDirectory(
  buffer: Buffer,
  limits: Limits,
  decode: (b: Uint8Array) => string = (b) => utf8.decode(b),
) {
  if (buffer.length > limits.input) throw tooLarge();
  const end = buffer.lastIndexOf(endSignature);
  if (
    end < 0 ||
    end + 22 > buffer.length ||
    end + 22 + buffer.readUInt16LE(end + 20) !== buffer.length
  )
    throw invalid();
  const count = buffer.readUInt16LE(end + 10);
  const start = buffer.readUInt32LE(end + 16);
  if (count > limits.entries) throw tooLarge();
  if (
    buffer.readUInt32LE(end + 4) !== 0 ||
    count !== buffer.readUInt16LE(end + 8) ||
    start + buffer.readUInt32LE(end + 12) !== end
  )
    throw invalid();
  const names = new ZipEntryNames();
  let offset = start,
    total = 0;
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || buffer.readUInt32LE(offset) !== 0x02014b50)
      throw invalid();
    const length = buffer.readUInt16LE(offset + 28),
      extra = buffer.readUInt16LE(offset + 30),
      comment = buffer.readUInt16LE(offset + 32);
    const flags = buffer.readUInt16LE(offset + 8);
    const local = buffer.readUInt32LE(offset + 42),
      packed = buffer.readUInt32LE(offset + 20),
      size = buffer.readUInt32LE(offset + 24);
    const next = offset + 46 + length + extra + comment;
    if (
      !length ||
      length > 2048 ||
      next > end ||
      flags & 1 ||
      buffer.readUInt16LE(offset + 34) ||
      local + 30 > start ||
      buffer.readUInt32LE(local) !== 0x04034b50
    )
      throw invalid();
    const localLength = buffer.readUInt16LE(local + 26),
      localExtra = buffer.readUInt16LE(local + 28);
    if (
      localLength !== length ||
      local + 30 + length + localExtra + packed > start
    )
      throw invalid();
    const bytes = buffer.subarray(offset + 46, offset + 46 + length);
    if (!bytes.equals(buffer.subarray(local + 30, local + 30 + length)))
      throw invalid();
    const spellings = new Set<string>();
    try {
      spellings.add(flags & 0x800 ? utf8.decode(bytes) : decode(bytes));
      // Some producers carry a Unicode name alongside a legacy byte spelling.
      // Inspect both local and central declarations, including their checksum.
      for (const [from, to] of [
        [offset + 46 + length, next - comment],
        [local + 30 + length, local + 30 + length + localExtra],
      ]) {
        let at = from;
        while (at < to) {
          if (at + 4 > to) throw invalid();
          const tag = buffer.readUInt16LE(at),
            len = buffer.readUInt16LE(at + 2);
          at += 4;
          if (at + len > to) throw invalid();
          if (tag === 0x7075) {
            if (
              len <= 5 ||
              buffer[at] !== 1 ||
              buffer.readUInt32LE(at + 1) !== crc32(bytes)
            )
              throw invalid();
            spellings.add(utf8.decode(buffer.subarray(at + 5, at + len)));
          }
          at += len;
        }
      }
    } catch {
      throw invalid();
    }
    const name = names.add(bytes, spellings);
    total += size;
    if (size > limits.part(name) || total > limits.total) throw tooLarge();
    offset = next;
  }
  if (offset !== end) throw invalid();
  return count;
}

export async function openCheckedZip(
  buffer: Buffer,
  limits: Limits,
  decode?: (b: Uint8Array) => string,
) {
  const count = inspectZipDirectory(buffer, limits, decode);
  const zip = await JSZip.loadAsync(
    buffer,
    decode ? { decodeFileName: (b) => decode(Uint8Array.from(b, Number)) } : {},
  );
  if (Object.keys(zip.files).length !== count) throw invalid();
  return zip;
}

export async function readZipPart(
  entry: JSZip.JSZipObject,
  budget: { remaining: number },
  maxBytes: number,
  keep: boolean,
  signal?: AbortSignal,
) {
  const chunks: Buffer[] = [];
  let size = 0;
  const stream = new Readable({ read() {} }).wrap(entry.nodeStream());
  for await (const chunk of stream) {
    signal?.throwIfAborted();
    size += chunk.length;
    budget.remaining -= chunk.length;
    if (size > maxBytes || budget.remaining < 0) throw tooLarge();
    if (keep) chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// Mammoth reopens the original file. Measure actual inflated content as well as
// declared sizes before handing it over to any secondary parser.
export async function checkWordInflation(buffer: Buffer) {
  const zip = await openCheckedZip(buffer, wordZipLimits);
  const budget = { remaining: wordZipLimits.total };
  for (const entry of Object.values(zip.files)) {
    if (!entry.dir)
      await readZipPart(entry, budget, wordZipLimits.part(entry.name), false);
  }
}
