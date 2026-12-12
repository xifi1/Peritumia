import { requireMatterExport } from "./matter-policy";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { posix } from "node:path";
import {
  openCheckedZip,
  readZipPart,
  archiveZipLimits,
  documentError,
} from "./document-zip";
import { admitDocumentUpload, documentRequestSignal } from "./document-upload";
import { currentAccess } from "./access";
import { db, get, saveImportedPiece } from "./store";
import {
  extractDocument,
  inspectEmailMessage,
  previewAttachmentText,
} from "./documents";
import type { MessageArchive } from "./eml";
import type { Matter, Piece } from "../src/types";
import type { BarreauMessage, MessageFile } from "../shared/exhibits";

const MiB = 1024 * 1024;
const hash = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const fail = (message: string, status = 400) =>
  Object.assign(new Error(message), { status });
const receive = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * MiB,
    files: 1,
    fields: 1,
    fieldSize: 100_000,
    parts: 3,
  },
}).single("file");
db.exec(`
  CREATE TABLE IF NOT EXISTS barreau_messages (
    matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    id TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(matter_id,id)
  );
  CREATE TABLE IF NOT EXISTS message_email_details (
    matter_id TEXT NOT NULL, message_id TEXT NOT NULL, details TEXT NOT NULL,
    PRIMARY KEY (matter_id,message_id),
    FOREIGN KEY (matter_id,message_id) REFERENCES barreau_messages(matter_id,id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS barreau_archives (
    matter_id TEXT NOT NULL, message_id TEXT NOT NULL, sha256 TEXT NOT NULL,
    PRIMARY KEY (matter_id,message_id,sha256),
    FOREIGN KEY (matter_id,message_id) REFERENCES barreau_messages(matter_id,id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS barreau_files (
    matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    hash TEXT NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY(matter_id,hash)
  );
  CREATE TABLE IF NOT EXISTS barreau_attachments (
    matter_id TEXT NOT NULL, message_id TEXT NOT NULL, path TEXT NOT NULL,
    hash TEXT NOT NULL, body INTEGER NOT NULL,
    PRIMARY KEY (matter_id,message_id,path),
    FOREIGN KEY (matter_id,message_id) REFERENCES barreau_messages(matter_id,id) ON DELETE CASCADE,
    FOREIGN KEY (matter_id,hash) REFERENCES barreau_files(matter_id,hash) ON DELETE CASCADE
  );
`);

function requireMatter(id: string, write = false) {
  currentAccess(write);
  const matter = get<Matter>("matters", z.uuid().parse(id));
  if (!matter) throw fail("Dossier introuvable.", 404);
  return matter;
}
type RegisteredPiece = Pick<
  Piece,
  "id" | "number" | "opponentNumber" | "label" | "contentHash" | "name" | "size"
>;
function matterPieces(id: string): RegisteredPiece[] {
  return db
    .prepare(
      `SELECT id, json_extract(data,'$.number') number,
    json_extract(data,'$.opponentNumber') opponentNumber, json_extract(data,'$.name') name,
    json_extract(data,'$.label') label, json_extract(data,'$.contentHash') contentHash,
    json_extract(data,'$.size') size FROM records WHERE kind='pieces' AND workspace_id=? AND json_extract(data,'$.matterId')=?`,
    )
    .all(currentAccess().workspaceId, id) as RegisteredPiece[];
}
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

function describe(file: MessageFile, pieces: RegisteredPiece[]): MessageFile {
  const duplicate = pieces.find((p) => p.contentHash === file.hash);
  return {
    path: file.path,
    name: file.name,
    size: file.size,
    hash: file.hash,
    body: file.body,
    duplicatePath: file.duplicatePath,
    pieceId: duplicate?.id,
    number: duplicate?.number,
    possibleDuplicate:
      !duplicate &&
      pieces.some(
        (p) => !p.contentHash && p.name === file.name && p.size === file.size,
      ),
  };
}

export function storedBarreauMessages(matterId: string): BarreauMessage[] {
  requireMatter(matterId);
  const pieces = matterPieces(matterId);
  const messages = db
    .prepare(
      `SELECT m.id,m.name,e.details FROM barreau_messages m
       LEFT JOIN message_email_details e ON e.matter_id=m.matter_id AND e.message_id=m.id
       WHERE m.matter_id=? ORDER BY m.rowid DESC`,
    )
    .all(matterId);
  const attachments = db
    .prepare(
      `SELECT a.message_id,a.path,a.hash,a.body,length(f.bytes) size
    FROM barreau_attachments a JOIN barreau_files f USING(matter_id,hash) WHERE a.matter_id=? ORDER BY a.rowid`,
    )
    .all(matterId);
  return messages.map((m) => {
    const email: BarreauMessage["email"] = m.details
      ? JSON.parse(String(m.details))
      : undefined;
    return {
      id: String(m.id),
      name: String(m.name),
      email,
      files: attachments
        .filter((a) => a.message_id === m.id)
        .map((a) =>
          describe(
            {
              path: String(a.path),
              name:
                a.body && email
                  ? email.fileName
                  : posix.basename(String(a.path)),
              hash: String(a.hash),
              body: !!a.body,
              size: Number(a.size),
            },
            pieces,
          ),
        ),
    };
  });
}

export async function importBarreauZip(
  matterId: string,
  archive: MessageArchive,
  selected: string[],
  signal = AbortSignal.timeout(180_000),
  triage?: "message" | "attachments",
): Promise<Piece[]> {
  requireMatter(matterId, true);
  const wanted = new Set(selected);
  if (
    [...wanted].some(
      (path) => !archive.files.some((f) => f.path === path && !f.body),
    )
  )
    throw fail(
      "La sélection ne correspond pas aux pièces jointes de ce message.",
    );
  if (triage === "message")
    for (const f of archive.files) if (f.body) wanted.add(f.path);
  const previous = matterPieces(matterId);
  const prepared = new Map<string, Piece>();
  let remainingText = 4_000_000;
  for (const f of archive.files) {
    if (
      !wanted.has(f.path) ||
      prepared.has(f.hash) ||
      previous.some((p) => p.contentHash === f.hash)
    )
      continue;
    // The original remains downloadable even for formats without text extraction.
    let pages: Piece["pages"] = [];
    if (f.body && archive.email) {
      pages = [
        {
          number: 1,
          text: [
            archive.name,
            archive.email.sender,
            archive.email.date,
            archive.email.excerpt,
          ].join("\n"),
        },
      ];
    } else if (/\.(pdf|docx|txt|md)$/i.test(f.name)) {
      try {
        pages = await extractDocument(f.bytes, f.name, [], signal);
        remainingText -= pages.reduce((sum, p) => sum + p.text.length, 0);
        if (remainingText < 0)
          throw documentError(
            "Le texte extrait du lot dépasse la taille maximale admise.",
          );
      } catch (error) {
        if ((error as { status?: number })?.status) throw error;
        /* Preserve original; the UI signals that its text is unavailable. */
      }
    }
    prepared.set(f.hash, {
      id: randomUUID(),
      matterId,
      name: f.name,
      size: f.size,
      pages,
      contentHash: f.hash,
      createdAt: new Date().toISOString(),
    });
  }
  signal.throwIfAborted();
  db.exec("BEGIN IMMEDIATE");
  try {
    const destination = requireMatter(matterId, true);
    if (triage && destination.closedAt)
      throw fail("Ce dossier est clos. Choisissez un dossier actif.", 409);
    db.prepare(
      "INSERT OR IGNORE INTO barreau_messages(matter_id,id,name) VALUES(?,?,?)",
    ).run(matterId, archive.id, archive.name);
    db.prepare(
      "INSERT OR IGNORE INTO barreau_archives(matter_id,message_id,sha256) VALUES(?,?,?)",
    ).run(matterId, archive.id, archive.originalHash);
    if (archive.email) {
      db.prepare(
        "INSERT OR IGNORE INTO message_email_details(matter_id,message_id,details) VALUES(?,?,?)",
      ).run(matterId, archive.id, JSON.stringify(archive.email));
    }
    const pieces = matterPieces(matterId);
    const added = new Map<string, Piece>();
    for (const f of archive.files) {
      db.prepare(
        "INSERT OR IGNORE INTO barreau_files(matter_id,hash,bytes) VALUES(?,?,?)",
      ).run(matterId, f.hash, f.bytes);
      db.prepare(
        "INSERT OR IGNORE INTO barreau_attachments(matter_id,message_id,path,hash,body) VALUES(?,?,?,?,?)",
      ).run(matterId, archive.id, f.path, f.hash, +f.body);
      if (!wanted.has(f.path) || added.has(f.hash)) continue;
      const existing = pieces.find((p) => p.contentHash === f.hash);
      const candidate = prepared.get(f.hash);
      if (!existing && !candidate)
        throw fail(
          "Une pièce a été supprimée pendant l’import. Réessayez.",
          409,
        );
      const piece = existing
        ? get<Piece>("pieces", existing.id)!
        : saveImportedPiece(candidate!);
      added.set(f.hash, piece);
    }
    db.exec("COMMIT");
    return [...added.values()];
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function removeBarreauMessage(matterId: string, messageId: string) {
  requireMatter(matterId, true);
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM barreau_messages WHERE matter_id=? AND id=?").run(
      matterId,
      messageId,
    );
    db.prepare(
      `DELETE FROM barreau_files WHERE matter_id=? AND NOT EXISTS (
      SELECT 1 FROM barreau_attachments a WHERE a.matter_id=barreau_files.matter_id AND a.hash=barreau_files.hash
    )`,
    ).run(matterId);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export const exhibitApi = Router();
exhibitApi.post(
  "/mail-triage",
  (_req, _res, next) => {
    currentAccess(true);
    next();
  },
  admitDocumentUpload,
  receive,
  async (req, res) => {
    if (!req.file)
      throw fail("Choisissez un courriel .eml ou un export ZIP e-Barreau.");
    const name = Buffer.from(req.file.originalname, "latin1").toString("utf8");
    const signal = documentRequestSignal(res);
    const msg = await (
      /\.eml$/i.test(name) ? inspectEmailMessage : inspectBarreauZip
    )(req.file.buffer, name, signal);
    const main = msg.files.find((f) => f.body)!;
    const pages = msg.email
      ? [
          {
            number: 1,
            text: [
              msg.name,
              msg.email.sender,
              msg.email.date,
              msg.email.excerpt,
            ].join("\n"),
          },
        ]
      : await extractDocument(main.bytes, main.name, [], signal);
    currentAccess(true);
    res.json({
      name: msg.name,
      id: msg.id,
      email: msg.email,
      files: msg.files.map(({ bytes, ...f }) => f),
      pages,
    });
  },
);
exhibitApi.get("/:id/exhibit-index", (req, res) => {
  requireMatter(req.params.id);
  res.json(
    matterPieces(req.params.id).map(
      ({ number, opponentNumber, label, name }) => ({
        number,
        opponentNumber,
        label,
        name,
      }),
    ),
  );
});
exhibitApi.get("/:id/barreau", (req, res) =>
  res.json(storedBarreauMessages(req.params.id)),
);
exhibitApi.delete("/:id/barreau/:messageId", (req, res) => {
  removeBarreauMessage(
    req.params.id,
    z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(req.params.messageId),
  );
  res.json({ ok: true });
});
exhibitApi.post(
  [
    "/:id/barreau/preview",
    "/:id/barreau/preview-file",
    "/:id/barreau/import",
    "/:id/barreau/file-message",
  ],
  (req, _res, next) => {
    requireMatter(z.uuid().parse(req.params.id), true);
    next();
  },
  admitDocumentUpload,
  receive,
  async (req, res) => {
    if (!req.file)
      throw fail("Choisissez un courriel .eml ou un export ZIP e-Barreau.");
    const mid = z.uuid().parse(req.params.id);
    const signal = documentRequestSignal(res);
    const given = req.file.originalname;
    const decoded = Buffer.from(given, "latin1").toString("utf8");
    const name = decoded.includes("\uFFFD") ? given : decoded;
    const inspect = /\.eml$/i.test(name)
      ? inspectEmailMessage
      : inspectBarreauZip;
    const archive = await inspect(req.file.buffer, name, signal);
    requireMatter(mid, true);
    if (req.path.endsWith("/preview")) {
      const pieces = matterPieces(mid);
      res.json({
        id: archive.id,
        name: archive.name,
        email: archive.email,
        files: archive.files.map((f) => describe(f, pieces)),
      });
    } else if (req.path.endsWith("/preview-file")) {
      const path = z.string().max(512).parse(req.body.path);
      const file = archive.files.find((f) => f.path === path);
      if (!file) throw fail("Fichier absent de cet export.", 404);
      const text = await previewAttachmentText(file.bytes, file.name, signal);
      requireMatter(mid, true);
      res.json({ text });
    } else {
      let selection: unknown;
      try {
        selection = JSON.parse(req.body.selection);
      } catch {
        throw fail("La sélection de pièces est illisible.");
      }
      const selected = z.array(z.string().max(512)).max(200).parse(selection);
      res.json(
        await importBarreauZip(
          mid,
          archive,
          selected,
          signal,
          req.path.endsWith("/file-message")
            ? req.query.body === "0"
              ? "attachments"
              : "message"
            : undefined,
        ),
      );
    }
  },
);
exhibitApi.get("/:id/barreau/:messageId/original", (req, res) => {
  requireMatter(req.params.id);
  const path = z.string().max(512).parse(req.query.path);
  const row = db
    .prepare(
      `SELECT bytes FROM barreau_attachments JOIN barreau_files USING(matter_id,hash)
    WHERE matter_id=? AND message_id=? AND path=?`,
    )
    .get(req.params.id, req.params.messageId, path);
  if (!row) throw fail("Fichier du message introuvable.", 404);
  requireMatterExport(req.params.id);
  res
    .attachment(posix.basename(path))
    .type("application/octet-stream")
    .send(Buffer.from(row.bytes as Uint8Array));
});
