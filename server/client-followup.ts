import { PublicError } from "./public-error";
import { mayExport, requireMatterExport } from "./matter-policy";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import {
  clientLetterText,
  type FollowupData,
  type RequestedPiece,
} from "../shared/client-followup";
import { findWorkflow, invalidWordCharacter } from "../shared/workflows";
import type { Matter, Piece } from "../src/types";
import { currentAccess } from "./access";
import { matterNotes } from "./matter-notes";
import { htmlToWord } from "./office";
import { db, get } from "./store";
import { getTeamTemplate, getTemplateWordFile } from "./team-templates";
import { renderClientLetterhead } from "./documents";

db.exec(`CREATE TABLE IF NOT EXISTS client_piece_requests (
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  id TEXT NOT NULL, revision INTEGER NOT NULL, label_key TEXT NOT NULL,
  label TEXT NOT NULL, provider TEXT NOT NULL, received INTEGER NOT NULL,
  piece_id TEXT REFERENCES records(id) ON DELETE SET NULL,
  PRIMARY KEY(matter_id, id), UNIQUE(matter_id, label_key)
)`);

const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const validText = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .refine(
      (s) => !invalidWordCharacter.test(s),
      "Caractère incompatible avec Word.",
    );
const label = validText(180).pipe(z.string().min(1));
const version = z.object({
  id: z.uuid(),
  revision: z.number().int().positive(),
});
const selected = z
  .array(version)
  .max(500)
  .refine((xs) => new Set(xs.map((x) => x.id)).size === xs.length);
const letter = z.object({
  kind: z.enum(["update", "reminder"]),
  recipient: label,
  facts: selected,
  requests: selected,
  actions: validText(6000),
  next: validText(4000),
  expectedAction: validText(4000),
});
const change = z.object({
  id: z.uuid(),
  expected: z.number().int().nonnegative(),
  label,
  provider: label,
  received: z.boolean(),
  pieceId: z.uuid().nullable(),
});
const conflict = () =>
  fail(
    "Le suivi du dossier a changé. Rechargez les éléments avant de poursuivre.",
    409,
  );
const key = (s: string) => s.normalize("NFC").toLocaleLowerCase("fr");
function requireMatter(id: string, write = false) {
  currentAccess(write);
  const matter = get<Matter>("matters", id);
  if (!matter) throw fail("Dossier introuvable.", 404);
  return matter;
}
export function requestedPieces(id: string): RequestedPiece[] {
  requireMatter(id);
  return db
    .prepare(
      "SELECT id, revision, label, provider, received, piece_id FROM client_piece_requests WHERE matter_id=? ORDER BY rowid",
    )
    .all(id)
    .map((row) => ({
      id: String(row.id),
      revision: Number(row.revision),
      label: String(row.label),
      provider: String(row.provider),
      received: Boolean(row.received),
      pieceId: row.piece_id ? String(row.piece_id) : null,
    }));
}
export function clientFollowup(matterId: string): FollowupData {
  const facts = matterNotes(matterId)
    .flatMap((n) =>
      n.kind === "fact"
        ? [
            {
              id: n.id,
              revision: n.revision,
              text: n.text,
              date: n.date,
              status: n.status,
            },
          ]
        : [],
    )
    .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  return { facts, requests: requestedPieces(matterId) };
}
function transaction<T>(fn: () => T) {
  db.exec("SAVEPOINT change_followup");
  try {
    const result = fn();
    db.exec("RELEASE change_followup");
    return result;
  } catch (e) {
    db.exec("ROLLBACK TO change_followup; RELEASE change_followup");
    throw e;
  }
}
// A revision change closes the old deposit slots and deletion cascades to them.
// Check inside the same transaction so neither can discard an unreviewed file.
function requireNoPendingDeposit(
  matterId: string,
  id: string,
  revision: number,
) {
  if (
    db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='client_deposit_items'",
      )
      .get() &&
    db
      .prepare(
        "SELECT 1 FROM client_deposit_items WHERE matter_id=? AND request_id=? AND request_revision=? AND state='pending'",
      )
      .get(matterId, id, revision)
  )
    throw fail(
      "Vérifiez le fichier dans « Dépôts clients ». Acceptez-le ou demandez une nouvelle copie avant de modifier ou de retirer ce justificatif.",
      409,
    );
}
export function saveRequest(matterId: string, input: unknown) {
  const record = change.parse(input);
  return transaction(() => {
    requireMatter(matterId, true);
    const all = requestedPieces(matterId);
    const existing = all.find((r) => r.id === record.id);
    if (
      existing &&
      [record.expected, record.expected + 1].includes(existing.revision) &&
      existing.label === record.label &&
      existing.provider === record.provider &&
      existing.received === record.received &&
      existing.pieceId === record.pieceId
    )
      return existing;
    if ((existing?.revision ?? 0) !== record.expected) throw conflict();
    if (existing)
      requireNoPendingDeposit(matterId, existing.id, existing.revision);
    if (
      all.some((r) => r.id !== record.id && key(r.label) === key(record.label))
    )
      throw fail("Ce justificatif figure déjà dans le dossier.");
    if (
      record.pieceId &&
      (!record.received ||
        get<Piece>("pieces", record.pieceId)?.matterId !== matterId)
    )
      throw fail("Sélectionnez une pièce reçue dans ce dossier.");
    const revision = record.expected + 1;
    db.prepare(
      `INSERT INTO client_piece_requests VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(matter_id,id) DO UPDATE SET revision=excluded.revision, label_key=excluded.label_key, label=excluded.label,
      provider=excluded.provider, received=excluded.received, piece_id=excluded.piece_id`,
    ).run(
      matterId,
      record.id,
      revision,
      key(record.label),
      record.label,
      record.provider,
      Number(record.received),
      record.pieceId,
    );
    return {
      id: record.id,
      revision,
      label: record.label,
      provider: record.provider,
      received: record.received,
      pieceId: record.pieceId,
    };
  });
}
export function removeRequest(matterId: string, id: string, revision: unknown) {
  return transaction(() => {
    requireMatter(matterId, true);
    const expected = z.coerce.number().int().positive().parse(revision);
    requireNoPendingDeposit(matterId, id, expected);
    const row = db
      .prepare(
        "DELETE FROM client_piece_requests WHERE matter_id=? AND id=? AND revision=?",
      )
      .run(matterId, id, expected);
    if (!row.changes) throw conflict();
  });
}
export function applyRequestTemplate(matterId: string, templateId: string) {
  return transaction(() => {
    requireMatter(matterId, true);
    const template = findWorkflow(templateId) ?? getTeamTemplate(templateId);
    if (!template?.expectedPieces?.length)
      throw fail("Aucune liste publiée pour ce modèle.", 404);
    const insert = db.prepare(
      `INSERT INTO client_piece_requests VALUES(?,?,1,?,?, 'Client',0,NULL) ON CONFLICT(matter_id,label_key) DO NOTHING`,
    );
    for (const name of template.expectedPieces)
      insert.run(matterId, randomUUID(), key(name), name);
    return requestedPieces(matterId);
  });
}
export function prepareClientLetter(matterId: string, input: unknown) {
  const { reference } = requireMatter(matterId, true);
  if (!mayExport(matterId))
    throw fail(
      "Les courriers externes sont réservés au responsable des exports de ce dossier.",
      403,
    );
  const value = letter.parse(input);
  const data = clientFollowup(matterId);
  const facts = value.facts.map((item) => {
    const fact = data.facts.find(
      (f) => f.id === item.id && f.revision === item.revision,
    );
    if (!fact) throw conflict();
    return fact;
  });
  const pending = value.requests.map((item) => {
    const request = data.requests.find(
      (r) => r.id === item.id && r.revision === item.revision && !r.received,
    );
    if (!request) throw conflict();
    return request;
  });
  if (new Set(pending.map((r) => r.provider)).size > 1)
    throw fail("Choisissez un seul destinataire par courrier.");
  if (
    value.kind === "reminder" &&
    (!pending.length || facts.length || value.actions || value.next)
  )
    throw fail(
      "Sélectionnez au moins une pièce encore attendue pour la relance.",
    );
  if (
    !facts.length &&
    !pending.length &&
    !value.actions &&
    !value.next &&
    !value.expectedAction
  )
    throw fail("Choisissez au moins un élément à communiquer.");
  return clientLetterText(reference, value, facts, pending);
}
export const clientFollowupApi = Router();
clientFollowupApi.get("/:id/client", (req, res) =>
  res.json(clientFollowup(req.params.id)),
);
clientFollowupApi.post("/:id/client/requests", (req, res) =>
  res.json(saveRequest(req.params.id, req.body)),
);
clientFollowupApi.post("/:id/client/requests/apply", (req, res) => {
  const { templateId } = z
    .object({ templateId: z.string().min(1).max(80) })
    .parse(req.body);
  res.json(applyRequestTemplate(req.params.id, templateId));
});
clientFollowupApi.delete("/:id/client/requests/:requestId", (req, res) => {
  removeRequest(req.params.id, req.params.requestId, req.query.revision);
  res.json({ ok: true });
});
clientFollowupApi.post("/:id/client/letter", (req, res) =>
  res.json({ text: prepareClientLetter(req.params.id, req.body) }),
);
clientFollowupApi.post("/:id/client/word", async (req, res) => {
  const { selection, reviewed, templateId, answers } = z
    .object({
      selection: letter,
      reviewed: validText(180000).pipe(z.string().min(1)),
      templateId: z.string().max(80).optional(),
      answers: z
        .record(z.string().max(180), validText(800))
        .refine((v) => Object.keys(v).length <= 15)
        .default({}),
    })
    .parse(req.body);
  prepareClientLetter(req.params.id, selection);
  const escape = (s: string) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const content = await htmlToWord(
    reviewed
      .split(/\r?\n/)
      .map((s) => "<p>" + escape(s) + "</p>")
      .join(""),
  );
  let bytes = content;
  if (templateId) {
    const source = getTemplateWordFile(templateId);
    if (!source) throw fail("Papier à en-tête introuvable.", 404);
    bytes = await renderClientLetterhead(
      source,
      new Map(Object.entries(answers)),
      content,
    );
  }
  prepareClientLetter(req.params.id, selection);
  requireMatterExport(req.params.id);
  res
    .attachment(
      `${selection.kind === "update" ? "point-etape" : "relance-pieces"}.docx`,
    )
    .send(bytes);
});
