import { createHash } from "node:crypto";
import { posix } from "node:path";
import { Parser } from "htmlparser2";
import PostalMime, { type Address } from "postal-mime";
import { documentError } from "./document-zip";
import { safeFilePart } from "../shared/matter-delivery";
import type { BarreauMessage, MessageFile } from "../shared/exhibits";

export type MessageArchive = Omit<BarreauMessage, "files"> & {
  originalHash: string;
  files: (MessageFile & { bytes: Buffer })[];
};

const sha256 = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const isCalendar = (type: string) =>
  type === "application/ics" || type === "text/calendar";

// PostalMime normalizes calendar attachments for display. The decoded MIME
// nodes retain their original bytes (including charset and line endings).
type MimeNode = {
  content: ArrayBuffer | null;
  contentType: { parsed: { value: string } };
  childNodes: MimeNode[];
};
function calendarOriginals(node: MimeNode): ArrayBuffer[] {
  return [
    ...(node.content && isCalendar(node.contentType.parsed.value)
      ? [node.content]
      : []),
    ...node.childNodes.flatMap(calendarOriginals),
  ];
}

function previewText(text: string | undefined, html: string | undefined) {
  // Never send email HTML to the browser or fetch remote content.
  if (!text && html) {
    let output = "";
    let hidden = 0;
    const skip = new Set(["script", "style", "head", "template"]);
    const parser = new Parser({
      onopentag(name) {
        if (skip.has(name)) hidden++;
        if (!hidden && ["p", "div", "br", "li", "tr"].includes(name))
          output += "\n";
      },
      onclosetag(name) {
        if (skip.has(name)) hidden--;
      },
      ontext(value) {
        if (!hidden && output.length <= 2400) output += value.slice(0, 2401);
      },
    });
    parser.end(html.slice(0, 128_000));
    text = output;
  }
  const clean = (text || "").trim();
  return clean.length <= 2400 ? clean : clean.slice(0, 2400) + "…";
}

function addresses(values: Address[]) {
  return values
    .flatMap((entry) => entry.group || [entry])
    .map((mailbox) =>
      mailbox.name
        ? mailbox.name + " <" + mailbox.address + ">"
        : mailbox.address,
    )
    .join(", ")
    .slice(0, 1600);
}

const safeName = (name: string, fallback: string) =>
  safeFilePart(posix.basename(name.replaceAll("\\", "/"))).slice(0, 180) ||
  fallback;

export async function inspectEml(
  bytes: Buffer,
  filename: string,
  signal?: AbortSignal,
): Promise<MessageArchive> {
  if (
    !bytes.length ||
    bytes.length > 20 * 1024 * 1024 ||
    !/\.eml$/i.test(filename)
  )
    throw documentError(
      "Choisissez un courriel .eml de 20 Mo au maximum.",
      400,
    );
  signal?.throwIfAborted();
  const parser = new PostalMime({
    maxHeadersSize: 256 * 1024,
    maxNestingDepth: 30,
    maxPartCount: 200,
    forceRfc822Attachments: true,
  });
  const email = await parser.parse(bytes).catch(() => {
    throw documentError(
      "Courriel MIME illisible ou trop complexe (200 parties au maximum).",
      422,
    );
  });
  signal?.throwIfAborted();
  if (
    !email.headers.some((h) =>
      ["from", "to", "subject", "date", "message-id"].includes(h.key),
    )
  )
    throw documentError(
      "Aucun en-tête de courriel reconnu dans ce fichier.",
      422,
    );
  const originalHash = sha256(bytes);
  const fileName = safeName(filename, "message.eml");
  const files: MessageArchive["files"] = [
    {
      path: "message.eml",
      name: fileName,
      bytes,
      size: bytes.length,
      hash: originalHash,
      body: true,
    },
  ];
  const calendars = email.attachments.some((attachment) =>
    isCalendar(attachment.mimeType),
  )
    ? calendarOriginals((parser as unknown as { root: MimeNode }).root)
    : [];
  for (const [index, attachment] of email.attachments.entries()) {
    const content = isCalendar(attachment.mimeType)
      ? calendars.shift()
      : attachment.content;
    if (!content || typeof content === "string")
      throw documentError(
        "Impossible de conserver une pièce jointe dans son format original.",
        422,
      );
    const data = Buffer.from(content as ArrayBuffer);
    const fallback = "Annexe-" + (index + 1);
    const name = safeName(attachment.filename || "", fallback);
    const hash = sha256(data);
    files.push({
      path: index + 1 + "/" + name,
      name,
      bytes: data,
      size: data.length,
      hash,
      body: false,
      duplicatePath: files.find((f) => !f.body && f.hash === hash)?.path,
    });
  }
  return {
    id: originalHash,
    originalHash,
    files,
    name: email.subject?.trim().slice(0, 512) || safeName(filename, "Courriel"),
    email: {
      fileName,
      sender: email.from ? addresses([email.from]) : "",
      recipients: addresses([...(email.to || []), ...(email.cc || [])]),
      date: email.date?.slice(0, 160) || "",
      excerpt: previewText(email.text, email.html),
    },
  };
}
