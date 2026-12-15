import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import { currentAccess } from "./access";
import { canReadDraftVersion, db, get } from "./store";
import type { Draft, Piece } from "../src/types";
import {
  checkTypes,
  factStatuses,
  proofRoles,
  type MatterNote,
  type NoteSource,
} from "../shared/matter-notes";

db.exec(`CREATE TABLE IF NOT EXISTS matter_notes (
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  id TEXT NOT NULL, revision INTEGER NOT NULL, content TEXT NOT NULL,
  PRIMARY KEY(matter_id,id)
)`);
const piece = z.object({
  kind: z.literal("piece"),
  pieceId: z.uuid(),
  page: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  quote: z
    .string()
    .min(1)
    .max(4000)
    .refine((t) => !!t.trim()),
});
const version = z.object({
  kind: z.literal("version"),
  draftId: z.uuid(),
  versionId: z.uuid(),
});
const text = z.string().trim().min(1).max(4000);
const input = z.object({
  id: z.uuid(),
  expected: z.number().int().nonnegative(),
  content: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("fact"),
      text,
      date: z.union([z.iso.date(), z.literal("")]),
      status: z.enum(factStatuses),
      people: z.string().trim().max(400).optional(),
      evidence: z
        .array(z.object({ role: z.enum(proofRoles), source: piece }))
        .max(12)
        .optional(),
      source: piece.nullable(),
    }),
    z.object({
      kind: z.literal("check"),
      text,
      category: z.enum(checkTypes),
      resolved: z.boolean(),
      source: z.union([piece, version]).nullable(),
    }),
  ]),
});

const fail = (message: string, status: number) =>
  new PublicError(message, status);
function requireMatter(id: string, write = false) {
  currentAccess(write);
  if (!get("matters", id)) throw fail("Dossier introuvable.", 404);
}
function verifySource(id: string, src: NoteSource) {
  if (src.kind === "piece") {
    const p = get<Piece>("pieces", src.pieceId);
    if (!p || p.matterId !== id)
      throw fail("Pièce introuvable dans ce dossier.", 404);
    const page = p.pages.find((v) => v.number === src.page);
    if (
      !page ||
      page.text.slice(src.offset, src.offset + src.quote.length) !== src.quote
    )
      throw fail(
        "Le passage sélectionné ne correspond plus au texte de la pièce.",
        409,
      );
  } else {
    if (
      get<Draft>("drafts", src.draftId)?.matterId !== id ||
      !canReadDraftVersion(src.draftId, src.versionId)
    )
      throw fail("Version introuvable dans ce dossier.", 404);
  }
}
function canReadNote(source: NoteSource | null) {
  return (
    source?.kind !== "version" ||
    canReadDraftVersion(source.draftId, source.versionId)
  );
}
export function matterNotes(id: string): MatterNote[] {
  requireMatter(id);
  return db
    .prepare(
      "SELECT id, revision, content FROM matter_notes WHERE matter_id=? ORDER BY rowid",
    )
    .all(id)
    .map((row) => ({
      ...JSON.parse(String(row.content)),
      id: row.id,
      revision: row.revision,
    }))
    .filter((note) => canReadNote(note.source));
}
export function saveMatterNote(matterId: string, body: unknown): MatterNote {
  const { id, expected, content } = input.parse(body);
  const nested = db.isTransaction;
  if (!nested) db.exec("BEGIN IMMEDIATE");
  try {
    requireMatter(matterId, true);
    const row = db
      .prepare(
        "SELECT revision,content FROM matter_notes WHERE matter_id=? AND id=?",
      )
      .get(matterId, id);
    const encoded = JSON.stringify(content);
    const revision = Number(row?.revision ?? 0);
    if (row && !canReadNote(JSON.parse(String(row.content)).source))
      throw fail("Note introuvable.", 404);
    if (
      row?.content === encoded &&
      (expected === revision || expected + 1 === revision)
    ) {
      if (!nested) db.exec("COMMIT");
      return { ...content, id, revision };
    }
    if (
      revision !== expected ||
      (row && JSON.parse(String(row.content)).kind !== content.kind)
    )
      throw fail(
        "Cet élément a changé. Rouvrez-le pour consulter la dernière version.",
        409,
      );
    // Piece excerpts can outlive their source. A version note keeps the version's audience.
    const old = row
      ? (JSON.parse(String(row.content)) as MatterNote)
      : undefined;
    const retained = new Set(
      [
        old?.source,
        ...(old?.kind === "fact" ? (old.evidence ?? []) : []).map(
          (e) => e.source,
        ),
      ].map((s) => JSON.stringify(s)),
    );
    const links = content.kind === "fact" ? (content.evidence ?? []) : [];
    if (links.length && !content.source)
      throw fail("Choisissez une source principale.", 400);
    const seen = new Set<string>();
    for (const source of [content.source, ...links.map((e) => e.source)]) {
      if (!source) continue;
      const key = JSON.stringify(source);
      if (seen.has(key))
        throw fail("Ce passage est déjà rattaché à ce fait.", 400);
      if (!retained.has(key)) verifySource(matterId, source);
      seen.add(key);
    }
    db.prepare(
      `INSERT INTO matter_notes VALUES(?,?,?,?) ON CONFLICT(matter_id,id) DO UPDATE SET revision=excluded.revision, content=excluded.content`,
    ).run(matterId, id, revision + 1, encoded);
    if (!nested) db.exec("COMMIT");
    return { ...content, id, revision: revision + 1 };
  } catch (e) {
    if (!nested) db.exec("ROLLBACK");
    throw e;
  }
}

export const matterNotesApi = Router();
matterNotesApi.get("/:id/notes", (req, res) =>
  res.json(matterNotes(req.params.id)),
);
matterNotesApi.post("/:id/notes", (req, res) =>
  res.json(saveMatterNote(req.params.id, req.body)),
);
