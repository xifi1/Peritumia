import { randomUUID, createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { Matter, Piece } from "../src/types";
import { importIssue, pieceCategories } from "../shared/folder-import";
import { currentAccess } from "./access";
import { db, get, saveImportedPiece } from "./store";
import { PublicError } from "./public-error";
import {
  admitDocumentUpload,
  documentRequestSignal,
  receiveImportedDocument,
} from "./document-upload";
import { extractDocument } from "./documents";
import { auditMatter } from "./matter-policy";
import { attachOriginal } from "./matter-delivery";
import { discussionApi } from "./document-threads";

export const documentToolsApi = Router();
documentToolsApi.use(discussionApi);

db.exec(`CREATE INDEX IF NOT EXISTS piece_by_matter_hash
  ON records(workspace_id,json_extract(data,'$.matterId'),json_extract(data,'$.contentHash'))
  WHERE kind='pieces'`);

function writable(id: string) {
  currentAccess(true);
  const matter = get<Matter>("matters", z.uuid().parse(id));
  if (!matter) throw new PublicError("Dossier introuvable.", 404);
  if (matter.closedAt)
    throw new PublicError("Rouvrez le dossier avant tout import.", 409);
}

function duplicate(id: string, hash: string) {
  const match = db
    .prepare(
      `SELECT id FROM records WHERE kind='pieces' AND workspace_id=?
    AND json_extract(data,'$.matterId')=? AND json_extract(data,'$.contentHash')=? LIMIT 1`,
    )
    .get(currentAccess().workspaceId, id, hash);
  return match && get<Piece>("pieces", String(match.id));
}

const schema = z.object({
  path: z.string().min(1).max(1024).optional(),
  label: z
    .string()
    .trim()
    .min(1)
    .max(240)
    .regex(/^[^\p{Cc}]+$/u),
  selection: z.string().regex(/^[a-f0-9]{64}:[^:]+$/),
});

export async function importFolderFile(
  matterId: string,
  name: string,
  bytes: Buffer,
  fields: unknown,
  signal?: AbortSignal,
) {
  writable(matterId);
  const { path, label, selection } = schema.parse(fields);
  const [expected, value] = selection.split(":");
  const category = z.enum(pieceCategories).parse(value);
  const issue = importIssue(path ?? name, bytes.length);
  if (issue || name.includes("/") || (path && path.split("/").at(-1) !== name))
    throw new PublicError(issue || "Le chemin ne correspond pas au fichier.");
  const contentHash = createHash("sha256").update(bytes).digest("hex");
  if (contentHash !== expected)
    throw new PublicError(
      "Le fichier a changé depuis la sélection. Reprenez l’aperçu.",
      409,
    );
  const existing = duplicate(matterId, contentHash);
  if (existing) return { piece: existing, duplicate: true };

  const pages = await extractDocument(bytes, name, [], signal);
  if (!pages.some((page) => page.text.trim()))
    throw new PublicError("Aucun texte exploitable détecté dans ce document.");
  signal?.throwIfAborted();

  // OCR can take minutes. Recheck access and deduplicate again inside the
  // transaction that assigns the number and archives the verified original.
  db.exec("SAVEPOINT folder_file");
  try {
    writable(matterId);
    const found = duplicate(matterId, contentHash);
    const piece =
      found ??
      saveImportedPiece({
        id: randomUUID(),
        matterId,
        name,
        pages,
        contentHash,
        label,
        size: bytes.length,
        createdAt: new Date().toISOString(),
        folderImport: { ...(path && { sourcePath: path }), category },
        communicationLabel: null,
      });
    if (!found) {
      attachOriginal(matterId, piece.id, bytes);
      auditMatter(
        matterId,
        "Import d’une arborescence · pièce n° " + piece.number,
      );
    }
    db.exec("RELEASE folder_file");
    return { piece, duplicate: !!found };
  } catch (error) {
    db.exec("ROLLBACK TO folder_file; RELEASE folder_file");
    throw error;
  }
}

documentToolsApi.post(
  "/matters/:id/folder-import",
  (req, _res, next) => {
    writable(z.uuid().parse(req.params.id));
    next();
  },
  admitDocumentUpload,
  receiveImportedDocument,
  async (req, res) => {
    if (!req.file) throw new PublicError("Choisissez un fichier.");
    const name = Buffer.from(req.file.originalname, "latin1").toString("utf8");
    res.json(
      await importFolderFile(
        z.uuid().parse(req.params.id),
        name,
        req.file.buffer,
        req.body,
        documentRequestSignal(res),
      ),
    );
  },
);
