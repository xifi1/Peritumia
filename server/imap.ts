import { connect } from "node:tls";
import type { Duplex } from "node:stream";
import PostalMime from "postal-mime";
import { PublicError } from "./public-error";
import type { MailPreview } from "../shared/connections";

export type Mailbox = {
  host: string;
  login: string;
  password: string;
  folder: string;
  revision: string;
};
export const mailLimit = 20 * 1024 * 1024;
const invalid = () =>
  new PublicError(
    "Lecture IMAP impossible. Vérifiez le serveur, le dossier et le mot de passe d’application.",
    502,
  );
const tooLarge = () =>
  new PublicError(
    "Message ou en-têtes trop volumineux. Importez un fichier .eml de 20 Mo au maximum.",
    413,
  );
export function allowedImapHosts() {
  return [
    ...new Set(
      (process.env.PERITUMIA_IMAP_HOSTS ?? "")
        .split(",")
        .map((v) => v.trim().toLowerCase())
        .filter(
          (v) =>
            v.length <= 253 &&
            /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(v),
        ),
    ),
  ];
}
function quote(value: string) {
  if (!/^[\x20-\x7e]+$/.test(value))
    throw new PublicError(
      "Utilisez des caractères ASCII imprimables pour la connexion IMAP.",
    );
  return '"' + value.replace(/["\\]/g, "\\$&") + '"';
}
// Only EXAMINE, FETCH and UID FETCH are exposed. A literal is consumed by length,
// never scanned for tags: a message body may contain arbitrary protocol lines.
export async function imapSession(
  socket: Duplex,
  box: Mailbox,
  query: "check" | "list" | { id: string },
): Promise<MailPreview[] | Buffer> {
  const iterator = socket[Symbol.asyncIterator]();
  let buffer: Buffer = Buffer.alloc(0),
    total = 0,
    tagNo = 0;
  async function more() {
    const { value, done } = await iterator.next();
    if (done) throw invalid();
    total += value.length;
    if (total > mailLimit + 1024 * 1024) throw tooLarge();
    buffer = buffer.length
      ? Buffer.concat([buffer, value])
      : Buffer.from(value);
  }
  async function line() {
    while (true) {
      const end = buffer.indexOf("\r\n");
      if (end > 65536 || (end < 0 && buffer.length > 65536)) throw tooLarge();
      if (end < 0) {
        await more();
        continue;
      }
      const str = buffer.toString("latin1", 0, end);
      buffer = buffer.subarray(end + 2);
      return str;
    }
  }
  async function literal(n: number) {
    if (n > (typeof query === "object" ? mailLimit : 65536)) throw tooLarge();
    const result = Buffer.alloc(n);
    for (let offset = 0; offset < n;) {
      if (!buffer.length) await more();
      const size = buffer.copy(
        result,
        offset,
        0,
        Math.min(n - offset, buffer.length),
      );
      offset += size;
      buffer = buffer.subarray(size);
    }
    return result;
  }
  async function command(cmd: string) {
    const tag = "A" + ++tagNo;
    socket.write(tag + " " + cmd + "\r\n", "ascii");
    const parts: { head: string; body?: Buffer }[] = [];
    while (parts.length < 1000) {
      const head = await line();
      if (head.startsWith(tag + " ")) {
        if (!/^OK(?: |$)/i.test(head.slice(tag.length + 1))) throw invalid();
        return parts;
      }
      if (!head.startsWith("* ") || /^\* BYE/i.test(head)) throw invalid();
      const size = /\{(\d{1,10})\}$/.exec(head);
      if (size) {
        if (!/^\* \d+ FETCH \(/i.test(head) || !cmd.includes("FETCH "))
          throw invalid();
        const body = await literal(Number(size[1]));
        const tail = await line();
        if (!tail.endsWith(")")) throw invalid();
        parts.push({ head: head + tail, body });
      } else parts.push({ head });
    }
    throw invalid();
  }
  if (!/^\* OK(?: |$)/i.test(await line())) throw invalid();
  await command("LOGIN " + quote(box.login) + " " + quote(box.password));
  const state = await command("EXAMINE " + quote(box.folder));
  const joined = state.map((r) => r.head).join("\n");
  const validity = /\[UIDVALIDITY (\d+)\]/i.exec(joined)?.[1];
  const count = Number(/^\* (\d+) EXISTS/im.exec(joined)?.[1]);
  if (!validity || !Number.isSafeInteger(count)) throw invalid();
  if (query === "check") return [];
  if (query === "list") {
    if (!count) return [];
    const items = await command(
      "FETCH " +
        Math.max(1, count - 19) +
        ":" +
        count +
        " (UID RFC822.SIZE BODY.PEEK[HEADER.FIELDS (SUBJECT FROM DATE)])",
    );
    const messages: MailPreview[] = [];
    for (const item of items.reverse()) {
      const uid = /\bUID (\d+)\b/i.exec(item.head)?.[1];
      if (!uid || !item.body) continue;
      const mail = await new PostalMime({
        maxNestingDepth: 2,
        maxHeadersSize: 65536,
      }).parse(item.body);
      messages.push({
        id: validity + "-" + uid,
        subject: mail.subject?.slice(0, 240) || "Sans objet",
        from: mail.from?.address?.slice(0, 254) || "",
        date: mail.date || "",
        size: Number(/RFC822\.SIZE (\d+)/i.exec(item.head)?.[1] || 0),
      });
    }
    return messages;
  }
  const match = /^(\d{1,10})-(\d{1,10})$/.exec(query.id);
  if (!match || match[1] !== validity)
    throw new PublicError(
      "Le dossier IMAP a changé. Rechargez les messages.",
      409,
    );
  const uid = match[2];
  const results = await command("UID FETCH " + uid + " (UID BODY.PEEK[])");
  const message = results.find(
    (i) => /\bUID (\d+)\b/i.exec(i.head)?.[1] === uid && i.body,
  )?.body;
  if (!message) throw new PublicError("Ce message n’est plus disponible.", 404);
  return message;
}
export async function imap(
  box: Mailbox,
  query: Parameters<typeof imapSession>[2],
) {
  if (!allowedImapHosts().includes(box.host))
    throw new PublicError(
      "Le serveur IMAP n’est pas autorisé sur cette installation.",
      403,
    );
  const socket = connect({
    host: box.host,
    servername: box.host,
    port: 993,
    minVersion: "TLSv1.2",
    rejectUnauthorized: true,
  });
  const timer = setTimeout(() => socket.destroy(invalid()), 25000);
  try {
    return await imapSession(socket, box, query);
  } catch (e) {
    throw e instanceof PublicError ? e : invalid();
  } finally {
    clearTimeout(timer);
    socket.destroy();
  }
}
