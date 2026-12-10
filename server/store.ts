import { currentAccess } from "./access";
import { randomUUID, createHash } from "node:crypto";
import type { Draft, DraftVersion, Piece } from "../src/types";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { resolve } from "node:path";
export const dataDir = resolve(process.env.DATA_DIR || ".data");
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
chmodSync(dataDir, 0o700);
export const db = new DatabaseSync(resolve(dataDir, "peritumia.sqlite"));
chmodSync(resolve(dataDir, "peritumia.sqlite"), 0o600);
db.exec(
  "PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL, id TEXT PRIMARY KEY, data TEXT NOT NULL)",
);
db.exec(
  "CREATE INDEX IF NOT EXISTS draft_versions_document ON records(json_extract(data, '$.draftId')) WHERE kind='draftVersions'",
);
// Preserve the local pilot before introducing ownership; its rows stay inaccessible
// until the first account claims them into its personal workspace.
if (
  !(db.prepare("PRAGMA table_info(records)").all() as any[]).some(
    (c) => c.name === "workspace_id",
  )
) {
  if (Number(db.prepare("SELECT count(*) AS n FROM records").get()!.n)) {
    const backup = resolve(dataDir, `before-accounts-${Date.now()}.sqlite`);
    db.exec(`VACUUM INTO '${backup.replaceAll("'", "''")}'`);
    chmodSync(backup, 0o600);
  }
  db.exec(
    "ALTER TABLE records ADD COLUMN workspace_id TEXT; ALTER TABLE records ADD COLUMN owner_id TEXT; CREATE INDEX IF NOT EXISTS records_workspace ON records(workspace_id,kind)",
  );
}
// Keep the high-water mark after a piece is removed. Legacy imports receive
// numbers in their original insertion order, including unclaimed pilot data.
db.exec(`
  BEGIN IMMEDIATE;
  CREATE TABLE IF NOT EXISTS piece_sequences (
    matter_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
    last_number INTEGER NOT NULL
  );
  CREATE TEMP TABLE unnumbered_pieces AS
    SELECT p.id, m.id AS matter_id,
      COALESCE(s.last_number, 0) + ROW_NUMBER() OVER (PARTITION BY m.id ORDER BY p.rowid) AS number
    FROM records p
    JOIN records m ON m.kind='matters' AND m.id=json_extract(p.data,'$.matterId')
      AND m.workspace_id IS p.workspace_id
    LEFT JOIN piece_sequences s ON s.matter_id=m.id
    WHERE p.kind='pieces' AND json_extract(p.data,'$.number') IS NULL;
  UPDATE records SET data=json_set(data,'$.number',u.number)
    FROM unnumbered_pieces u WHERE records.id=u.id;
  INSERT INTO piece_sequences SELECT matter_id, MAX(number) FROM unnumbered_pieces GROUP BY matter_id
    ON CONFLICT(matter_id) DO UPDATE SET last_number=excluded.last_number;
  DROP TABLE unnumbered_pieces;
  COMMIT;
`);
const recordKinds = new Set([
  "matters",
  "pieces",
  "drafts",
  "conversations",
  "office",
  "draftVersions",
]);
function requireKind(kind: string) {
  if (!recordKinds.has(kind))
    throw Object.assign(new Error("Type de ressource non autorisé."), {
      status: 400,
    });
}
function row(kind: string, id: string) {
  const access = currentAccess();
  requireKind(kind);
  return db
    .prepare(
      "SELECT id,data,owner_id,workspace_id FROM records WHERE workspace_id=? AND kind=? AND id=?",
    )
    .get(access.workspaceId, kind, id);
}
function visible(kind: string, record: ReturnType<typeof row>): boolean {
  const access = currentAccess();
  if (!record || record.workspace_id !== access.workspaceId) return false;
  const data = JSON.parse(String(record.data));
  if (kind === "matters")
    return data.visibility === "team" || record.owner_id === access.userId;
  if (kind === "office")
    return visible(
      "drafts",
      row("drafts", String(record.id).replace(/^office:/, "")),
    );
  if (kind === "draftVersions")
    return visible("drafts", row("drafts", data.draftId));
  if (data.matterId) return visible("matters", row("matters", data.matterId));
  return record.owner_id === access.userId;
}
export function list<T>(kind: string): T[] {
  const access = currentAccess();
  requireKind(kind);
  return db
    .prepare(
      "SELECT id,data,owner_id,workspace_id FROM records WHERE kind=? AND workspace_id=? ORDER BY rowid DESC",
    )
    .all(kind, access.workspaceId)
    .filter((r) => visible(kind, r))
    .map((r) => ({ ...JSON.parse(String(r.data)), ownerId: r.owner_id }));
}
export function get<T>(kind: string, id: string): T | undefined {
  const r = row(kind, id);
  return visible(kind, r)
    ? { ...JSON.parse(String(r!.data)), ownerId: r!.owner_id }
    : undefined;
}
export function recordExists(kind: string, id: string) {
  currentAccess();
  requireKind(kind);
  // A boolean existence check prevents a caller from claiming a foreign UUID as a new draft.
  return !!db
    .prepare("SELECT 1 FROM records WHERE kind=? AND id=?")
    .get(kind, id);
}
export function put(kind: string, data: { id: string }) {
  const access = currentAccess(true);
  requireKind(kind);
  const old = db
    .prepare(
      "SELECT id,kind,data,owner_id,workspace_id FROM records WHERE id=?",
    )
    .get(data.id);
  if (old && (old.kind !== kind || !visible(kind, old)))
    throw Object.assign(new Error("Élément introuvable."), { status: 404 });
  const target = (data as any).matterId;
  if (target && !get("matters", target))
    throw Object.assign(new Error("Dossier introuvable."), { status: 404 });
  if (kind === "draftVersions" || kind === "office") {
    const parentId =
      kind === "office"
        ? data.id.replace(/^office:/, "")
        : (data as any).draftId;
    const parent =
      typeof parentId === "string" ? get<Draft>("drafts", parentId) : undefined;
    if (!parent)
      throw Object.assign(new Error("Document introuvable."), { status: 404 });
    if (
      kind === "office" &&
      (data.id !== `office:${parent.id}` || target !== parent.matterId)
    )
      throw Object.assign(new Error("Document incohérent."), { status: 400 });
    if (
      kind === "draftVersions" &&
      ((data as any).draft?.id !== parent.id ||
        (old && JSON.parse(String(old.data)).draftId !== parent.id))
    )
      throw Object.assign(new Error("Version incohérente."), { status: 400 });
  }
  const owner = old?.owner_id || access.userId;
  db.prepare(
    "INSERT INTO records(kind,id,data,workspace_id,owner_id) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE records.workspace_id=excluded.workspace_id AND records.kind=excluded.kind",
  ).run(
    kind,
    data.id,
    JSON.stringify({ ...data, ownerId: owner }),
    access.workspaceId,
    owner,
  );
  return data;
}
export function saveImportedPiece(piece: Piece): Piece {
  if (!piece.matterId) {
    put("pieces", piece);
    return piece;
  }
  currentAccess(true);
  db.exec("SAVEPOINT import_piece");
  try {
    if (!get("matters", piece.matterId))
      throw Object.assign(new Error("Dossier introuvable."), { status: 404 });
    const sequence = db
      .prepare(
        `
      INSERT INTO piece_sequences(matter_id,last_number) VALUES(?,1)
      ON CONFLICT(matter_id) DO UPDATE SET last_number=last_number+1
      RETURNING last_number
    `,
      )
      .get(piece.matterId)!;
    const numbered = { ...piece, number: Number(sequence.last_number) };
    put("pieces", numbered);
    db.exec("RELEASE import_piece");
    return numbered;
  } catch (error) {
    db.exec("ROLLBACK TO import_piece; RELEASE import_piece");
    throw error;
  }
}
export function remove(kind: string, id: string) {
  const access = currentAccess(true);
  if (!get(kind, id))
    throw Object.assign(new Error("Élément introuvable."), { status: 404 });
  if (kind === "drafts") {
    db.prepare(
      "DELETE FROM records WHERE workspace_id=? AND kind='draftVersions' AND json_extract(data, '$.draftId')=?",
    ).run(access.workspaceId, id);
    db.prepare(
      "DELETE FROM records WHERE workspace_id=? AND kind='office' AND id=?",
    ).run(access.workspaceId, `office:${id}`);
  }
  db.prepare(
    "DELETE FROM records WHERE workspace_id=? AND kind=? AND id=?",
  ).run(access.workspaceId, kind, id);
}
type StoredVersion = DraftVersion & {
  draft: Draft;
  base64?: string;
  fingerprint: string;
};
export function draftVersions(draftId: string): DraftVersion[] {
  if (!get("drafts", draftId)) return [];
  return db
    .prepare(
      `SELECT id, json_extract(data, '$.number') AS number,
    json_extract(data, '$.createdAt') AS createdAt, json_extract(data, '$.title') AS title,
    json_extract(data, '$.restoredFrom') AS restoredFrom FROM records
    WHERE workspace_id=? AND kind='draftVersions' AND json_extract(data, '$.draftId')=? ORDER BY rowid DESC`,
    )
    .all(currentAccess().workspaceId, draftId)
    .map((row) => ({
      id: String(row.id),
      draftId,
      number: Number(row.number),
      createdAt: String(row.createdAt),
      title: String(row.title),
      ...(row.restoredFrom ? { restoredFrom: String(row.restoredFrom) } : {}),
    }));
}
export function getDraftVersion(draftId: string, id: string) {
  const version = get<StoredVersion>("draftVersions", id);
  return version?.draftId === draftId ? version : undefined;
}
function snapshot(draft: Draft, base64?: string, restoredFrom?: string) {
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([draft.title, draft.matterId, draft.html, base64]))
    .digest("hex");
  const head = draftVersions(draft.id)[0];
  if (
    !restoredFrom &&
    head &&
    getDraftVersion(draft.id, head.id)?.fingerprint === fingerprint
  )
    return;
  put("draftVersions", {
    id: randomUUID(),
    draftId: draft.id,
    number: (head?.number ?? 0) + 1,
    createdAt: new Date().toISOString(),
    title: draft.title,
    draft,
    base64,
    fingerprint,
    ...(restoredFrom ? { restoredFrom } : {}),
  } as StoredVersion);
}
function writeDraft(draft: Draft, base64?: string, restoredFrom?: string) {
  const old = get<Draft>("drafts", draft.id);
  if (old && !draftVersions(draft.id).length)
    snapshot(
      old,
      get<{ base64: string }>("office", `office:${draft.id}`)?.base64,
    );
  put("drafts", draft);
  if (base64)
    put("office", {
      id: `office:${draft.id}`,
      base64,
      matterId: draft.matterId,
    } as { id: string });
  else if (get("office", `office:${draft.id}`))
    remove("office", `office:${draft.id}`);
  snapshot(draft, base64, restoredFrom);
}
export function saveDraft(draft: Draft, buffer?: Buffer) {
  db.exec("BEGIN");
  try {
    writeDraft(draft, buffer?.toString("base64"));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export const saveOfficeDraft = saveDraft;
export function restoreDraftVersion(
  draftId: string,
  versionId: string,
  expectedHead: string,
) {
  db.exec("BEGIN");
  try {
    const current = get<Draft>("drafts", draftId);
    const version = getDraftVersion(draftId, versionId);
    if (!current || !version)
      throw Object.assign(new Error("Document ou version introuvable."), {
        status: 404,
      });
    if (draftVersions(draftId)[0]?.id !== expectedHead)
      throw Object.assign(
        new Error(
          "Le document a été enregistré depuis l’ouverture de l’historique. Rechargez les versions avant de restaurer.",
        ),
        { status: 409 },
      );
    // Restoring content never moves the document back to an old/deleted matter.
    const restored = {
      ...version.draft,
      matterId: current.matterId,
      updatedAt: new Date().toISOString(),
    };
    writeDraft(restored, version.base64, version.id);
    db.exec("COMMIT");
    return restored;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function deleteMatter(id: string) {
  const access = currentAccess(true);
  if (!get("matters", id))
    throw Object.assign(new Error("Dossier introuvable."), { status: 404 });
  db.exec("BEGIN");
  try {
    db.prepare(
      "DELETE FROM records WHERE workspace_id=? AND kind='draftVersions' AND json_extract(data, '$.draftId') IN (SELECT id FROM records WHERE kind='drafts' AND workspace_id=? AND json_extract(data, '$.matterId')=?)",
    ).run(access.workspaceId, access.workspaceId, id);
    for (const kind of ["pieces", "drafts", "conversations", "office"])
      db.prepare(
        "DELETE FROM records WHERE workspace_id=? AND kind=? AND json_extract(data, '$.matterId')=?",
      ).run(access.workspaceId, kind, id);
    remove("matters", id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
