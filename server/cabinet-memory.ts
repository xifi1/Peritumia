import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { parseDocument, DomUtils } from "htmlparser2";
import { currentAccess } from "./access";
import {
  db,
  get,
  getDraftVersion,
  canReadDraftVersion,
  policyFor,
} from "./store";
import {
  requireMatterExport,
  mayExport,
  approvalCount,
  auditMatter,
} from "./matter-policy";
import type { Draft, Matter } from "../src/types";
import {
  maskExcerpt,
  memoryKey,
  type MemoryEntry,
  type MemoryResults,
} from "../shared/cabinet-memory";

db.exec(`CREATE TABLE IF NOT EXISTS cabinet_memory (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL,
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  draft_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  creator_id TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL,
  UNIQUE(version_id,content)
);
CREATE INDEX IF NOT EXISTS memory_by_workspace ON cabinet_memory(workspace_id,created_at)`);
const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const fields = z.object({
  draftId: z.uuid(),
  versionId: z.uuid(),
  title: z.string().trim().min(1).max(120),
  tags: z.string().trim().max(250),
  text: z.string().trim().min(8).max(4000),
  hide: z.array(z.string().trim().min(1).max(150)).max(50),
});
const publish = fields.extend({
  confirmed: z.literal(true),
  preview: z.object({
    title: z.string(),
    tags: z.string(),
    text: z.string(),
  }),
});

function checkAdmin() {
  const access = currentAccess(true);
  if (access.role !== "admin")
    throw fail(
      "La validation des extraits est réservée aux administrateurs de l’espace.",
      403,
    );
  return access;
}
function validApproval(matterId: string, versionId: string) {
  const unresolved = db
    .prepare(
      "SELECT 1 FROM version_approvals WHERE versionId=? AND state IN ('pending','corrections')",
    )
    .get(versionId);
  return (
    !unresolved &&
    (!policyFor(matterId).doubleApproval || approvalCount(versionId) >= 2)
  );
}
function prepare(input: z.infer<typeof fields>) {
  checkAdmin();
  const { draftId, versionId, title, tags, text, hide } = input;
  const draft = get<Draft>("drafts", draftId);
  const version = getDraftVersion(draftId, versionId);
  const matter = draft?.matterId && get<Matter>("matters", draft.matterId);
  if (
    !matter ||
    !version ||
    version.draft.matterId !== matter.id ||
    !canReadDraftVersion(draftId, versionId)
  )
    throw fail(
      "Utilisez une version enregistrée dans son dossier actuel.",
      404,
    );
  if (!mayExport(matter.id))
    throw fail(
      "Le responsable des exports doit autoriser cette publication.",
      403,
    );
  if (!validApproval(matter.id, versionId))
    throw fail("La version attend une correction ou un visa requis.", 409);
  const original = DomUtils.innerText(
    parseDocument(version.draft.html.replace(/<\/(p|h[1-6]|li|tr)>/gi, "$&\n"))
      .children,
  ).replace(/\r\n?/g, "\n");
  if (!original.includes(text))
    throw fail("Sélectionnez un passage exact de cette version.");
  const mask = (s: string) =>
    maskExcerpt(s, matter.client, [...hide, matter.reference]);
  const preview = { title: mask(title), tags: mask(tags), text: mask(text) };
  if (
    preview.text.length > 6000 ||
    preview.title.length > 200 ||
    preview.tags.length > 500
  )
    throw fail("Réduisez les éléments à masquer.");
  return { preview, matterId: matter.id, number: version.number };
}
export function previewExcerpt(input: unknown) {
  return prepare(fields.parse(input)).preview;
}
export function publishExcerpt(input: unknown) {
  const { userId, workspaceId } = checkAdmin();
  const data = publish.parse(input);
  const { preview, matterId, number } = prepare(data);
  if (JSON.stringify(data.preview) !== JSON.stringify(preview))
    throw fail("L’aperçu a changé. Vérifiez-le à nouveau.", 409);
  requireMatterExport(matterId, data.versionId);
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO cabinet_memory
  (id,workspace_id,matter_id,draft_id,version_id,creator_id,content,created_at)
  VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(version_id,content) DO NOTHING`,
    )
    .run(
      id,
      workspaceId,
      matterId,
      data.draftId,
      data.versionId,
      userId,
      JSON.stringify({ ...preview, number }),
      createdAt,
    );
  if (!result.changes)
    throw fail("Cet extrait figure déjà dans la mémoire.", 409);
  auditMatter(matterId, "Extrait validé dans la mémoire · version " + number);
  return { id };
}
type Row = {
  id: string;
  matter_id: string;
  draft_id: string;
  version_id: string;
  content: string;
  created_at: string;
};
function authorized(row: Row) {
  const { matter_id: m, draft_id: d, version_id: v } = row;
  return (
    get<Matter>("matters", m) &&
    get<Draft>("drafts", d)?.matterId === m &&
    canReadDraftVersion(d, v)
  );
}
function unpack(row: Row): MemoryEntry {
  return {
    ...JSON.parse(row.content),
    id: row.id,
    draftId: row.draft_id,
    versionId: row.version_id,
    createdAt: row.created_at,
  };
}
export function searchMemory(query: string): MemoryResults {
  const { role, workspaceId } = currentAccess();
  const keys = memoryKey(query).split(/\s+/).filter(Boolean);
  const entries: MemoryEntry[] = [];
  let more = false;
  const rows = db
    .prepare(
      "SELECT * FROM cabinet_memory WHERE workspace_id=? ORDER BY created_at DESC",
    )
    .iterate(workspaceId);
  for (const raw of rows) {
    const row = raw as Row;
    if (
      !authorized(row) ||
      !mayExport(row.matter_id) ||
      !validApproval(row.matter_id, row.version_id)
    )
      continue;
    const entry = unpack(row);
    const index = memoryKey([entry.title, entry.tags, entry.text].join(" "));
    if (!keys.every((token) => index.includes(token))) continue;
    if (entries.length >= 50) {
      more = true;
      break;
    }
    entries.push(entry);
  }
  return { entries, more, canWithdraw: role === "admin" };
}
function source(id: string) {
  const row = db
    .prepare("SELECT * FROM cabinet_memory WHERE workspace_id=? AND id=?")
    .get(currentAccess().workspaceId, id) as Row | undefined;
  if (!row || !authorized(row)) throw fail("Extrait indisponible.", 404);
  return row;
}
export function reuseExcerpt(id: string) {
  const row = source(id);
  if (!validApproval(row.matter_id, row.version_id))
    throw fail("Le visa de cette version est à vérifier.", 409);
  requireMatterExport(row.matter_id, row.version_id);
  return unpack(row);
}
export function withdrawExcerpt(id: string) {
  checkAdmin();
  const row = source(id);
  db.prepare("DELETE FROM cabinet_memory WHERE id=? AND workspace_id=?").run(
    row.id,
    currentAccess().workspaceId,
  );
  auditMatter(
    row.matter_id,
    "Extrait retiré de la mémoire · version " + unpack(row).number,
  );
  return { ok: true };
}
export const memoryApi = Router();
memoryApi.post("/search", (req, res) =>
  res.json(searchMemory(z.string().max(150).parse(req.body?.query))),
);
memoryApi.post("/preview", (req, res) => res.json(previewExcerpt(req.body)));
memoryApi.post("/publish", (req, res) => res.json(publishExcerpt(req.body)));
memoryApi.post("/:id/reuse", (req, res) =>
  res.json(reuseExcerpt(z.uuid().parse(req.params.id))),
);
memoryApi.post("/:id/withdraw", (req, res) =>
  res.json(withdrawExcerpt(z.uuid().parse(req.params.id))),
);
