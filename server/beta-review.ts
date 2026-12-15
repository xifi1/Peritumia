import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import { currentAccess, requireAdmin } from "./access";
import { db, get } from "./store";
import { auditMatter, mayExport, requireMatterExport } from "./matter-policy";
import { publishedClause } from "./clauses";
import { extractCells } from "./review-extraction";
import { communicationLabel } from "../shared/matter-delivery";
import { exportReview } from "./review-export";
import type { Matter, Piece } from "../src/types";
import {
  fold,
  initialColumns,
  needsApproval,
  type CabinetRule,
  type ReviewData,
  type ReviewRow,
  type ReviewSheet,
} from "../shared/document-review";
import { invalidWordCharacter } from "../shared/workflows";

// A row belongs to its original piece. Changing its extracted text or moving the
// piece invalidates the entire row, including any human sign-off on its excerpts.
db.exec(`
CREATE TABLE IF NOT EXISTS review_policies (
  workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL, rules TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS document_reviews (
  matter_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL, applied INTEGER NOT NULL, columns TEXT NOT NULL, rules TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS document_review_rows (
  matter_id TEXT NOT NULL REFERENCES document_reviews(matter_id) ON DELETE CASCADE,
  piece_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  PRIMARY KEY(matter_id,piece_id)
);
CREATE INDEX IF NOT EXISTS review_source ON document_review_rows(piece_id);
CREATE TRIGGER IF NOT EXISTS invalidate_review_sources
AFTER UPDATE OF data ON records WHEN OLD.kind='pieces' AND (
  json_extract(OLD.data,'$.matterId') IS NOT json_extract(NEW.data,'$.matterId')
  OR json_extract(OLD.data,'$.pages') IS NOT json_extract(NEW.data,'$.pages')
) BEGIN
  DELETE FROM document_review_rows WHERE piece_id=OLD.id;
END;
CREATE TRIGGER IF NOT EXISTS invalidate_review_revision
AFTER DELETE ON document_review_rows BEGIN
  UPDATE document_reviews SET revision=revision+1 WHERE matter_id=OLD.matter_id;
END;`);

const fail = (status: number, message: string) =>
  new PublicError(message, status);
const conflict = () =>
  fail(
    409,
    "La revue ou les règles ont changé. Rechargez la revue avant de poursuivre.",
  );
const plain = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .refine((t) => !invalidWordCharacter.test(t));
const required = (n: number) => plain(n).refine(Boolean);
const version = z.number().int().min(0);
const column = z.object({
  id: z.union([z.uuid(), z.enum(["duration", "notice", "liability"])]),
  title: required(90),
  terms: required(240).refine((s) =>
    s.split(/[,;\n]/).some((t) => fold(t).length > 0),
  ),
  mode: z.enum(["time", "money", "date", "excerpt"]),
});
const rule = column.extend({
  id: z.uuid(),
  preferred: required(320),
  fallback: plain(320),
  clause: z
    .object({ id: z.uuid(), revision: z.number().int().positive() })
    .nullable(),
});
const sync = z.object({
  action: z.literal("run"),
  expected: version,
  policy: version,
  pieceIds: z.array(z.uuid()).min(1).max(80),
  columns: z.array(column).max(12),
  confirmReplace: z.boolean().default(false),
  retry: z.boolean().default(false),
});
const policy = z.object({
  action: z.literal("rules"),
  policy: version,
  rules: z.array(rule).max(8),
});
const change = z.object({
  action: z.enum([
    "save",
    "verify",
    "request",
    "approve",
    "refuse",
    "reopen",
    "rerun",
  ]),
  expected: version,
  policy: version,
  pieceId: z.uuid(),
  columnId: column.shape.id,
  answer: plain(800).optional(),
  selected: z.number().int().min(0).max(2).optional(),
  note: plain(800).default(""),
});
const operation = z.union([sync, policy, change]);

function requireMatter(id: string, write = false) {
  currentAccess(write);
  const matter = get<Matter>("matters", z.uuid().parse(id));
  if (!matter) throw fail(404, "Dossier introuvable.");
  return matter;
}
function requirePiece(id: string, pieceId: string) {
  const piece = get<Piece>("pieces", pieceId);
  if (!piece || piece.matterId !== id)
    throw fail(404, "Pièce indisponible dans ce dossier.");
  return piece;
}
function reviewPolicy(): ReviewData["policy"] {
  const definition = db
    .prepare("SELECT revision,rules FROM review_policies WHERE workspace_id=?")
    .get(currentAccess().workspaceId);
  return {
    revision: Number(definition?.revision ?? 0),
    rules: JSON.parse(String(definition?.rules ?? "[]")),
  };
}
export function reviewData(id: string): ReviewData {
  requireMatter(id);
  const { workspaceId, role } = currentAccess();
  const config = db
    .prepare("SELECT * FROM document_reviews WHERE matter_id=?")
    .get(id);
  const rows = db
    .prepare(
      `SELECT r.data, json_extract(p.data,'$.label') label,json_extract(p.data,'$.name') name
    FROM document_review_rows r JOIN records p ON p.id=r.piece_id
    WHERE r.matter_id=? AND p.workspace_id=? AND p.kind='pieces' AND json_extract(p.data,'$.matterId')=?
    ORDER BY json_extract(p.data,'$.number'),p.rowid`,
    )
    .all(id, workspaceId, id);
  return {
    admin: role === "admin",
    canExport: mayExport(id),
    policy: reviewPolicy(),
    sheet: {
      revision: Number(config?.revision ?? 0),
      applied: Number(config?.applied ?? 0),
      columns: config ? JSON.parse(String(config.columns)) : initialColumns,
      rules: JSON.parse(String(config?.rules ?? "[]")),
      rows: rows.map((r) => ({
        ...JSON.parse(String(r.data)),
        name: r.label || r.name,
      })),
    },
  };
}

function checkNames(columns: ReviewSheet["columns"]) {
  if (
    !columns.length ||
    new Set(columns.map((c) => c.id)).size !== columns.length ||
    new Set(columns.map((c) => fold(c.title))).size !== columns.length
  )
    throw fail(
      400,
      "Prévoyez au moins une colonne et des intitulés distincts, règles comprises.",
    );
}
function publishRules(rules: CabinetRule[], revision: number) {
  const { workspaceId } = requireAdmin();
  if (rules.length) checkNames(rules);
  for (const rule of rules)
    if (rule.clause) publishedClause(rule.clause.id, rule.clause.revision);
  db.prepare(
    `INSERT INTO review_policies VALUES(?,?,?) ON CONFLICT(workspace_id)
      DO UPDATE SET revision=excluded.revision,rules=excluded.rules`,
  ).run(workspaceId, revision + 1, JSON.stringify(rules));
}
function saveRow(id: string, row: ReviewRow) {
  db.prepare(
    `INSERT INTO document_review_rows VALUES(?,?,?) ON CONFLICT(matter_id,piece_id)
    DO UPDATE SET data=excluded.data`,
  ).run(id, row.pieceId, JSON.stringify(row));
}

function syncSheet(
  id: string,
  data: ReviewData,
  request: z.infer<typeof sync>,
) {
  const { columns, pieceIds, retry } = request;
  const criteria = [...columns, ...data.policy.rules];
  checkNames(criteria);
  const existing = new Map(data.sheet.rows.map((row) => [row.pieceId, row]));
  const before = [...data.sheet.columns, ...data.sheet.rules];
  const unchanged = new Set(
    criteria
      .filter((c) =>
        before.some((old) => JSON.stringify(old) === JSON.stringify(c)),
      )
      .map((c) => c.id),
  );
  const removed = data.sheet.rows.filter(
    (row) => !pieceIds.includes(row.pieceId),
  );
  const replacing =
    data.sheet.rows.length && before.some((c) => !unchanged.has(c.id));
  if ((removed.length || replacing) && !request.confirmReplace)
    throw fail(
      409,
      "Confirmez le retrait des lignes ou la réanalyse des critères modifiés.",
    );
  if (new Set(pieceIds).size !== pieceIds.length)
    throw fail(400, "Une même pièce ne peut figurer deux fois.");
  db.prepare(
    `INSERT INTO document_reviews VALUES(?,?,?,?,?) ON CONFLICT(matter_id)
      DO UPDATE SET applied=excluded.applied,columns=excluded.columns,rules=excluded.rules`,
  ).run(
    id,
    0,
    data.policy.revision,
    JSON.stringify(columns),
    JSON.stringify(data.policy.rules),
  );
  for (const row of removed)
    db.prepare(
      "DELETE FROM document_review_rows WHERE matter_id=? AND piece_id=?",
    ).run(id, row.pieceId);
  let budget = 24_000_000;
  for (const pieceId of pieceIds) {
    const row = existing.get(pieceId);
    const changed = criteria.filter((c) => {
      if (!row || !unchanged.has(c.id)) return true;
      const cell = row.results[c.id];
      return (
        retry &&
        cell.state === "open" &&
        !cell.decision &&
        cell.answer === (cell.findings[cell.selected]?.value ?? "")
      );
    });
    if (row && !changed.length && !replacing) continue;
    const piece = requirePiece(id, pieceId);
    budget -= piece.pages.reduce((n, page) => n + page.text.length, 0);
    if (budget < 0)
      throw fail(
        413,
        "Ajoutez moins de pièces à la fois (24 millions de caractères par analyse).",
      );
    const fresh = extractCells(piece, changed);
    if (row)
      for (const key of unchanged) fresh.results[key] ??= row.results[key];
    saveRow(id, fresh);
  }
}
function editCell(id: string, data: ReviewData, input: z.infer<typeof change>) {
  const { sheet } = data;
  if (sheet.applied !== data.policy.revision) throw conflict();
  const row = sheet.rows.find((r) => r.pieceId === input.pieceId);
  const c = [...sheet.columns, ...sheet.rules].find(
    (c) => c.id === input.columnId,
  );
  if (!row || !c) throw conflict();
  const cell = row.results[c.id];
  const { userId } = currentAccess(true);
  const stamp = {
    userId,
    name: String(
      db.prepare("SELECT name FROM users WHERE id=?").get(userId)!.name,
    ),
    at: new Date().toISOString(),
    note: input.note,
  };
  if (input.action === "approve" || input.action === "refuse") {
    requireAdmin();
    if (cell.state !== "pending" || !input.note)
      throw fail(
        400,
        "Sélectionnez une demande en attente et motivez votre décision.",
      );
    cell.state = input.action === "approve" ? "approved" : "refused";
    cell.decision = stamp;
  } else if (input.action === "reopen") {
    if (cell.state === "open") throw conflict();
    if (cell.state === "approved" || cell.state === "refused") requireAdmin();
    cell.state = "open";
    delete cell.request;
    delete cell.decision;
  } else {
    if (cell.state !== "open")
      throw fail(409, "Rouvrez la cellule avant de la modifier.");
    if (input.action === "rerun") {
      const piece = requirePiece(id, row.pieceId);
      row.results[c.id] = extractCells(piece, [c]).results[c.id];
    } else {
      const selected = input.selected ?? cell.selected;
      if (selected > 0 && !cell.findings[selected])
        throw fail(400, "Extrait introuvable.");
      cell.selected = selected;
      cell.answer = input.answer ?? cell.answer;
      if (!cell.answer)
        throw fail(
          400,
          "Renseignez une réponse, même si elle reste indéterminée.",
        );
      if (input.action === "request") {
        if (!needsApproval(c, cell) || !input.note)
          throw fail(400, "Décrivez l’écart à soumettre.");
        cell.state = "pending";
        cell.request = stamp;
        delete cell.decision;
      } else {
        if (input.action === "verify" && needsApproval(c, cell))
          throw fail(403, "Demandez une dérogation pour cet écart.");
        cell.state = input.action === "verify" ? "verified" : "open";
        cell.decision = stamp;
      }
    }
  }
  saveRow(id, row);
  const actions = {
    verify: "Réponse validée",
    request: "Dérogation demandée",
    approve: "Dérogation accordée",
    refuse: "Dérogation refusée",
    reopen: "Réponse rouverte",
    save: "Réponse corrigée",
    rerun: "Cellule relancée",
  };
  // Keep the action trace after a cell is changed, without duplicating text or
  // a reviewer's private rationale in the matter-level access log.
  auditMatter(
    id,
    actions[input.action] +
      (row.number ? " · pièce " + row.number : "") +
      " · colonne " +
      ([...sheet.columns, ...sheet.rules].findIndex((x) => x.id === c.id) + 1),
  );
}
export function changeReview(id: string, body: unknown) {
  requireMatter(id, true);
  const request = operation.parse(body);
  db.exec("BEGIN IMMEDIATE");
  try {
    const data = reviewData(id);
    if (request.policy !== data.policy.revision) throw conflict();
    if (request.action === "rules") {
      publishRules(request.rules, request.policy);
      auditMatter(
        id,
        "Règles de relecture du cabinet publiées · v" + (request.policy + 1),
      );
    } else {
      if (request.expected !== data.sheet.revision) throw conflict();
      if (request.action === "run") {
        syncSheet(id, data, request);
        auditMatter(
          id,
          "Revue actualisée · règles v" +
            data.policy.revision +
            " · " +
            request.pieceIds.length +
            " pièce" +
            (request.pieceIds.length > 1 ? "s" : ""),
        );
      } else editCell(id, data, request);
      db.prepare(
        "UPDATE document_reviews SET revision=revision+1 WHERE matter_id=?",
      ).run(id);
    }
    const result = reviewData(id);
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export const betaReviewApi = Router();
betaReviewApi.get("/:matter/reviews/policy", (req, res) => {
  requireMatter(req.params.matter);
  res.json(reviewPolicy());
});
betaReviewApi.get("/:matter/reviews", (req, res) =>
  res.json(reviewData(req.params.matter)),
);
betaReviewApi.post("/:matter/reviews", (req, res) =>
  res.json(changeReview(req.params.matter, req.body)),
);
betaReviewApi.get("/:matter/reviews/annexes", (req, res) => {
  const { id } = requireMatter(req.params.matter);
  const rows = db
    .prepare(
      `SELECT id, json_extract(data,'$.label') label,json_extract(data,'$.name') name
    FROM records WHERE kind='pieces' AND workspace_id=? AND json_extract(data,'$.matterId')=?
    ORDER BY json_extract(data,'$.number'),rowid`,
    )
    .all(currentAccess().workspaceId, id);
  res.json(rows.map((row) => ({ id: row.id, name: row.label || row.name })));
});
betaReviewApi.post("/:matter/reviews/annexes", (req, res) => {
  const { id } = requireMatter(req.params.matter);
  const ids = z.array(z.uuid()).min(1).max(5).parse(req.body.pieceIds);
  let budget = 2_000_000;
  const annexes = ids.map((pieceId) => {
    const piece = requirePiece(id, pieceId);
    for (const page of piece.pages) budget -= page.text.length;
    if (budget < 0)
      throw fail(
        413,
        "Choisissez moins d’annexes (deux millions de caractères par contrôle).",
      );
    return { name: piece.label || piece.name, pages: piece.pages };
  });
  res.json(annexes);
});
betaReviewApi.post("/:matter/reviews/export", async (req, res) => {
  const id = req.params.matter;
  const matter = requireMatter(id);
  if (!mayExport(id))
    throw fail(
      403,
      "Seul le responsable désigné peut exporter les fichiers de ce dossier.",
    );
  const { format, expected } = z
    .object({ format: z.enum(["xlsx", "docx"]), expected: version })
    .parse(req.body);
  const { sheet, policy } = reviewData(id);
  if (
    sheet.revision !== expected ||
    sheet.applied !== policy.revision ||
    !sheet.rows.length
  )
    throw conflict();
  function approvedName(pieceId: string) {
    const name = communicationLabel(requirePiece(id, pieceId));
    if (!name)
      throw fail(
        409,
        "Ce tableau contient une pièce interne. Vérifiez le périmètre de la revue avant son export.",
      );
    return name;
  }
  const rows = sheet.rows.map((row) => ({
    ...row,
    name: approvedName(row.pieceId),
  }));
  const file = await exportReview(matter, { ...sheet, rows }, format);
  requireMatter(id);
  const latest = reviewData(id);
  if (
    latest.sheet.revision !== expected ||
    rows.some((row) => row.name !== approvedName(row.pieceId)) ||
    latest.policy.revision !== sheet.applied
  )
    throw conflict();
  requireMatterExport(id);
  res.attachment("Revue-interne." + format).send(file);
});
