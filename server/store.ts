import { randomUUID, createHash } from "node:crypto";
import type { Draft, DraftVersion } from "../src/types";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { resolve } from "node:path";
export const dataDir = resolve(process.env.DATA_DIR || ".data");
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
chmodSync(dataDir, 0o700);
const db = new DatabaseSync(resolve(dataDir, "peritumia.sqlite"));
chmodSync(resolve(dataDir, "peritumia.sqlite"), 0o600);
db.exec(
  "PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL, id TEXT PRIMARY KEY, data TEXT NOT NULL)",
);
db.exec(
  "CREATE INDEX IF NOT EXISTS draft_versions_document ON records(json_extract(data, '$.draftId')) WHERE kind='draftVersions'",
);
export function list<T>(kind: string): T[] {
  return db
    .prepare("SELECT data FROM records WHERE kind = ? ORDER BY rowid DESC")
    .all(kind)
    .map((r) => JSON.parse(String(r.data)));
}
export function get<T>(kind: string, id: string): T | undefined {
  const r = db
    .prepare("SELECT data FROM records WHERE kind = ? AND id = ?")
    .get(kind, id);
  return r ? JSON.parse(String(r.data)) : undefined;
}
export function put(kind: string, data: { id: string }) {
  db.prepare(
    "INSERT INTO records (kind,id,data) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE records.kind=excluded.kind",
  ).run(kind, data.id, JSON.stringify(data));
  return data;
}
export function remove(kind: string, id: string) {
  if (kind === "drafts")
    db.prepare(
      "DELETE FROM records WHERE kind='draftVersions' AND json_extract(data, '$.draftId')=?",
    ).run(id);
  if (kind === "drafts")
    db.prepare("DELETE FROM records WHERE kind='office' AND id=?").run(
      `office:${id}`,
    );
  db.prepare("DELETE FROM records WHERE kind=? AND id=?").run(kind, id);
}
type StoredVersion = DraftVersion & {
  draft: Draft;
  base64?: string;
  fingerprint: string;
};
export function draftVersions(draftId: string): DraftVersion[] {
  return db
    .prepare(
      `SELECT id, json_extract(data, '$.number') AS number,
    json_extract(data, '$.createdAt') AS createdAt, json_extract(data, '$.title') AS title,
    json_extract(data, '$.restoredFrom') AS restoredFrom FROM records
    WHERE kind='draftVersions' AND json_extract(data, '$.draftId')=? ORDER BY rowid DESC`,
    )
    .all(draftId)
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
  else remove("office", `office:${draft.id}`);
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
  db.exec("BEGIN");
  try {
    db.prepare(
      "DELETE FROM records WHERE kind='draftVersions' AND json_extract(data, '$.draftId') IN (SELECT id FROM records WHERE kind='drafts' AND json_extract(data, '$.matterId')=?)",
    ).run(id);
    for (const kind of ["pieces", "drafts", "conversations", "office"])
      db.prepare(
        "DELETE FROM records WHERE kind=? AND json_extract(data, '$.matterId')=?",
      ).run(kind, id);
    remove("matters", id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
