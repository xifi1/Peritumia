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
    db.prepare("DELETE FROM records WHERE kind='office' AND id=?").run(
      `office:${id}`,
    );
  db.prepare("DELETE FROM records WHERE kind=? AND id=?").run(kind, id);
}
export function saveOfficeDraft(
  draft: import("../src/types").Draft,
  buffer: Buffer,
) {
  db.exec("BEGIN");
  try {
    put("drafts", draft);
    put("office", {
      id: `office:${draft.id}`,
      base64: buffer.toString("base64"),
      matterId: draft.matterId,
    } as { id: string });
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function deleteMatter(id: string) {
  db.exec("BEGIN");
  try {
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
