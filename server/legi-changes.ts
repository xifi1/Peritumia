import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import type { LegiDatabase } from "./legi-index";
import { pathToFileURL } from "node:url";
import { legiExportDate, type LegiArticle } from "../shared/legi";

// This table travels with the public corpus only. Document references and
// decisions stay in the cabinet's separate database.
export function compareLegiImport(
  db: LegiDatabase,
  previousPath: string,
  exportDate: string,
) {
  db.exec(`CREATE TABLE IF NOT EXISTS article_changes (
    article_id TEXT NOT NULL, change_id TEXT NOT NULL, export_date TEXT NOT NULL,
    previous_date TEXT NOT NULL, before_json TEXT NOT NULL, after_json TEXT,
    successors TEXT NOT NULL, PRIMARY KEY(article_id, change_id)
  )`);
  if (!existsSync(previousPath)) return;
  const previous = pathToFileURL(previousPath);
  previous.searchParams.set("mode", "ro");
  db.prepare("ATTACH DATABASE ? AS prior").run(previous.href);
  const previousDate = String(
    db.prepare("SELECT value FROM prior.meta WHERE key='exportDate'").get()
      ?.value ?? legiExportDate,
  );
  if (
    db
      .prepare("SELECT 1 FROM prior.sqlite_master WHERE name='article_changes'")
      .get()
  )
    db.exec(
      "INSERT OR IGNORE INTO article_changes SELECT * FROM prior.article_changes",
    );

  // A new version may reference its predecessor even when the XML of that
  // predecessor was not republished. Use explicit LEGI links, never a guess by number.
  db.exec(
    "CREATE TEMP TABLE new_successors(article_id TEXT, successor TEXT, PRIMARY KEY(article_id, successor))",
  );
  const predecessor = db.prepare("SELECT start FROM prior.articles WHERE id=?");
  const addSuccessor = db.prepare(
    "INSERT OR IGNORE INTO new_successors VALUES(?,?)",
  );
  // The defensive driver rejects writes while a SELECT iterator is active.
  // Materialize bounded batches, then write the differences. Rowids in these
  // tables are automatically allocated by the importer, starting at one.
  function* pages(sql: string) {
    const page = db.prepare(sql);
    let cursor = 0;
    for (;;) {
      const rows = page.all(cursor, 128);
      if (!rows.length) return;
      yield* rows;
      cursor = Number(rows.at(-1)!.cursor);
    }
  }
  for (const row of pages(
    `SELECT a.rowid AS cursor, a.detail FROM main.articles a LEFT JOIN prior.articles p ON p.id=a.id
     WHERE a.rowid > ? AND p.id IS NULL ORDER BY a.rowid LIMIT ?`,
  )) {
    const article: LegiArticle = JSON.parse(String(row.detail));
    for (const v of article.versions) {
      if (
        v.id === article.id ||
        !article.start ||
        !v.start ||
        v.start >= article.start
      )
        continue;
      if (predecessor.get(v.id)) addSuccessor.run(v.id, article.id);
    }
  }
  db.exec(`CREATE TEMP TABLE returning_articles AS
    SELECT c.before_json, a.detail, c.previous_date FROM article_changes c
    JOIN main.articles a ON a.id=c.article_id
    WHERE c.after_json IS NULL
      AND NOT EXISTS (SELECT 1 FROM prior.articles p WHERE p.id=c.article_id)
      AND c.rowid=(SELECT MAX(last.rowid) FROM article_changes last WHERE last.article_id=c.article_id)`);
  function* changes() {
    yield* pages(`SELECT p.rowid AS cursor, p.detail old, a.detail fresh, NULL restored_date FROM prior.articles p
      LEFT JOIN main.articles a ON p.id=a.id
      WHERE p.rowid > ? AND (a.detail IS NOT p.detail OR EXISTS (SELECT 1 FROM new_successors s WHERE s.article_id=p.id))
      ORDER BY p.rowid LIMIT ?`);
    yield* pages(`SELECT rowid AS cursor, before_json AS old, detail AS fresh, previous_date AS restored_date
      FROM returning_articles WHERE rowid > ? ORDER BY rowid LIMIT ?`);
  }
  const linked =
    db.prepare(`SELECT a.id,a.start,a.end,a.state,a.num FROM new_successors s
    JOIN main.articles a ON a.id=s.successor WHERE s.article_id=? ORDER BY a.start,a.id`);
  const insert = db.prepare(
    "INSERT OR IGNORE INTO article_changes VALUES(?,?,?,?,?,?,?)",
  );
  db.exec("BEGIN");
  for (const row of changes()) {
    const before: LegiArticle = JSON.parse(String(row.old));
    const after: LegiArticle | null =
      row.fresh === null ? null : JSON.parse(String(row.fresh));
    const known = new Set(before.versions.map((v) => v.id));
    const additional = (
      linked.all(before.id) as LegiArticle["versions"]
    ).filter((v) => !known.has(v.id));
    if (
      after &&
      !row.restored_date &&
      !additional.length &&
      watchFields(before) === watchFields(after)
    )
      continue;
    const successors = [
      ...new Map(
        [
          ...(after?.versions ?? []).filter(
            (v) => v.id !== before.id && v.start >= before.start,
          ),
          ...additional,
        ].map((v) => [v.id, v]),
      ).values(),
    ].sort(
      (a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id),
    );
    const snapshotDate = String(row.restored_date ?? previousDate);
    const key = createHash("sha256")
      .update(
        JSON.stringify([
          snapshotDate,
          exportDate,
          watchFields(before),
          after && watchFields(after),
          successors,
        ]),
      )
      .digest("hex");
    insert.run(
      before.id,
      key,
      exportDate,
      snapshotDate,
      String(row.old),
      row.fresh,
      JSON.stringify(successors),
    );
  }
  db.exec("COMMIT; DETACH DATABASE prior");
}

function watchFields(a: LegiArticle) {
  return JSON.stringify([
    a.id,
    a.title,
    a.num,
    a.state,
    a.start,
    a.end,
    a.content,
    a.nota,
    [...a.versions].sort((a, b) => a.id.localeCompare(b.id)),
  ]);
}
