import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { importLegi } from "../server/legi-import";
import {
  LegiIndex,
  openLegiDatabase,
  legiStatus,
  localLegi,
  requireLegi,
  searchSchema,
} from "../server/legi-index";
import { parseLegiXml } from "../server/legi-xml";
import { legiCitation } from "../shared/legi";
const fixture = resolve("tests/fixtures/legi");
const xml = readFileSync(
  join(fixture, "article/LEGIARTI000000000002.xml"),
  "utf8",
);
test("LEGI : SQLite standard en lecture seule, ancien index et renouvellement du cache", async () => {
  const dir = mkdtempSync(join(tmpdir(), "legi-local-")),
    path = join(dir, "références #100%.sqlite"),
    original = process.env.LEGI_INDEX_PATH;
  process.env.LEGI_INDEX_PATH = path;
  try {
    assert.equal(legiStatus().ready, false);
    await importLegi(fixture, path, () => {}, "2025-07-13");
    assert.equal(
      readFileSync(path).subarray(0, 16).toString(),
      "SQLite format 3\0",
    );
    // The first published schema did not have exportDate or citation history.
    const legacy = new DatabaseSync(path);
    try {
      legacy.exec(
        "DELETE FROM meta WHERE key='exportDate'; DROP TABLE article_changes",
      );
      // Rebuild the postings with the previous engine and query them with r2.
      legacy.exec(
        "INSERT INTO article_search(article_search) VALUES('rebuild')",
      );
    } finally {
      legacy.close();
    }
    const index = requireLegi();
    assert.equal(index.status().exportDate, "2025-07-13");
    assert.equal(
      index.db.prepare("SELECT sqlite_version() version").get()?.version,
      "3.55.0",
    );
    assert.equal(
      index.db.prepare("PRAGMA trusted_schema").get()?.trusted_schema,
      0,
    );
    assert.equal(index.db.prepare("PRAGMA query_only").get()?.query_only, 1);
    // r2 passes a typed cursor to auxiliary functions, including on an
    // external-content index rebuilt by the previous engine.
    const rows = index.db
      .prepare(
        `SELECT typeof(article_search) AS cursorType, bm25(article_search) AS score,
                highlight(article_search, 2, '[', ']') AS excerpt
         FROM article_search WHERE article_search MATCH ? ORDER BY rank`,
      )
      .all("responsabilite");
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.equal(row.cursorType, "null");
      assert.ok(Number(row.score) < 0);
    }
    assert.ok(
      rows.some((row) => /\[responsabilité\]/iu.test(String(row.excerpt))),
    );
    assert.equal("loadExtension" in index.db, false);
    assert.equal("enableLoadExtension" in index.db, false);
    assert.equal("unsafeMode" in index.db, false);
    assert.equal("database" in index.db.prepare("SELECT 1"), false);
    assert.throws(
      () => index.db.prepare("SELECT load_extension(NULL)").get(),
      /not authorized/,
    );
    assert.throws(() => index.db.exec("CREATE TABLE write_test(id INTEGER)"));
    assert.deepEqual(
      index.search({ query: "responsabilite deuxieme" }).items.map((a) => a.id),
      ["LEGIARTI000000000002"],
    );

    await importLegi(fixture, path, () => {}, "2026-10-15");
    assert.equal(legiStatus().exportDate, "2026-10-15");
    assert.equal(index.db.isOpen, false);
    const current = requireLegi();
    assert.equal(current.search({ query: "responsabilité" }).items.length, 2);

    // A missing mount or a different SQLite file cannot keep the old results live.
    const saved = join(dir, "saved.sqlite");
    renameSync(path, saved);
    assert.equal(legiStatus().ready, false);
    assert.equal(current.db.isOpen, false);
    new DatabaseSync(path).close();
    assert.equal(legiStatus().ready, false);
    assert.throws(() => requireLegi(), { status: 503, message: /illisible/ });
    renameSync(saved, path);
    assert.equal(requireLegi().status().exportDate, "2026-10-15");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    localLegi();
    if (original === undefined) delete process.env.LEGI_INDEX_PATH;
    else process.env.LEGI_INDEX_PATH = original;
  }
});
test("LEGI : mode défensif à la construction et lecture seule au niveau du fichier", () => {
  const dir = mkdtempSync(join(tmpdir(), "legi-mode-"));
  const path = join(dir, "public.sqlite");
  try {
    assert.throws(() => openLegiDatabase(path, "read"));
    const db = openLegiDatabase(path, "build");
    try {
      assert.equal(
        db.prepare("PRAGMA cipher_version").get()?.cipher_version,
        "4.22.0 community",
      );
      assert.equal(
        db.prepare("PRAGMA trusted_schema").get()?.trusted_schema,
        0,
      );
      db.exec("PRAGMA writable_schema=ON");
      assert.equal(
        db.prepare("PRAGMA writable_schema").get()?.writable_schema,
        0,
      );
      assert.throws(
        () => db.prepare("SELECT load_extension(NULL)").get(),
        /not authorized/,
      );
      db.exec("CREATE TABLE corpus(id TEXT PRIMARY KEY)");
    } finally {
      db.close();
    }
    const reader = openLegiDatabase(path, "read");
    try {
      reader.exec("PRAGMA query_only=OFF");
      assert.throws(() => reader.exec("INSERT INTO corpus VALUES('lecture')"), {
        code: "SQLITE_READONLY",
      });
    } finally {
      reader.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("LEGI : les changements et les retours d’articles traversent plusieurs lots", async () => {
  const dir = mkdtempSync(join(tmpdir(), "legi-lots-"));
  const path = join(dir, "public.sqlite"),
    root = join(dir, "xml");
  const ids = Array.from(
    { length: 261 },
    (_, i) => "LEGIARTI" + String(i + 100).padStart(12, "0"),
  );
  try {
    mkdirSync(root);
    for (const id of ids)
      writeFileSync(
        join(root, id + ".xml"),
        xml.replaceAll("LEGIARTI000000000002", id),
      );
    const run = (date: string) => importLegi(root, path, () => {}, date);
    await run("2025-10-01");
    for (const id of ids.slice(1)) rmSync(join(root, id + ".xml"));
    await run("2025-11-01");
    for (const id of ids.slice(1))
      writeFileSync(
        join(root, id + ".xml"),
        xml.replaceAll("LEGIARTI000000000002", id),
      );
    await run("2025-12-01");
    const db = openLegiDatabase(path, "read");
    try {
      assert.deepEqual(
        db
          .prepare(
            "SELECT export_date, count(distinct article_id) n, count(after_json) present FROM article_changes GROUP BY export_date ORDER BY export_date",
          )
          .all(),
        [
          { export_date: "2025-11-01", n: 260, present: 0 },
          { export_date: "2025-12-01", n: 260, present: 260 },
        ],
      );
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("LEGI : un décalage entre FTS5 et les articles conserve la version publiée", async () => {
  const dir = mkdtempSync(join(tmpdir(), "legi-fts-")),
    path = join(dir, "index.sqlite");
  try {
    await importLegi(fixture, path, () => {}, "2025-07-13");
    const published = readFileSync(path);
    // Simulate an edit to a fixture after the full-text rebuild. SQLite's
    // structural quick_check alone accepts this inconsistent external content.
    function editAfterRebuild(phase: string) {
      if (!phase.startsWith("Comparaison des versions")) return;
      const work = new DatabaseSync(`${path}.building`);
      try {
        work.exec("UPDATE articles SET content='Texte de remplacement'");
        assert.equal(
          work.prepare("PRAGMA quick_check").get()?.quick_check,
          "ok",
        );
      } finally {
        work.close();
      }
    }
    await assert.rejects(
      importLegi(fixture, path, editAfterRebuild, "2026-10-15"),
      /vérification FTS5/,
    );
    assert.deepEqual(readFileSync(path), published);
    const rebuilt = await importLegi(fixture, path, () => {}, "2026-10-15");
    assert.equal(rebuilt.articles, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("LEGI : XML, paragraphes, dates, versions et référence traçable", () => {
  const a = parseLegiXml(xml)!;
  assert.match(a.content, /fictive & test\.\nDeuxième/);
  assert.equal(a.versions.length, 2);
  assert.equal(a.path[0], "Chapitre : exemple");
  assert.match(a.nota, /date des faits/);
  assert.match(legiCitation(a), /LEGIARTI000000000002/);
  assert.match(legiCitation(a), /export du 13 juillet 2025/);
  assert.match(legiCitation(a), /2020-01-01/);
  assert.equal(
    parseLegiXml(
      xml
        .replace('cid="LEGITEXT000000000001" nature="CODE"', "")
        .replace("<TITRE_TXT>", '<TITRE_TXT id_txt="LEGITEXT000000000001">'),
    )!.textId,
    "LEGITEXT000000000001",
  );
  const untrusted = parseLegiXml(
    xml.replace(
      "Responsabilité",
      "<script>secret()</script>&lt;img src=x onerror=evil()&gt;Responsabilité",
    ),
  )!;
  assert.ok(!untrusted.content.includes("secret()"));
  assert.ok(untrusted.content.includes("<img"));
});
test("LEGI : import atomique, plein texte, pagination, numéro, date et index absent", async () => {
  const dir = mkdtempSync(join(tmpdir(), "legi-test-")),
    path = join(dir, "index.sqlite");
  try {
    const result = await importLegi(fixture, path, () => {});
    assert.equal(result.articles, 2);
    const db = new DatabaseSync(path, { readOnly: true }),
      index = new LegiIndex(db);
    try {
      assert.equal(index.status().ready, true);
      assert.equal(index.status().exportDate, "2025-07-13");
      assert.equal(
        index.search({ query: "responsabilite", limit: 1 }).hasMore,
        true,
      );
      assert.equal(
        index.search({ query: "responsabilité", offset: 1, limit: 1 }).items
          .length,
        1,
      );
      assert.equal(
        index.search({ query: "L. 123-1", at: "2020-01-01" }).items[0].id,
        "LEGIARTI000000000002",
      );
      assert.equal(
        index.search({ query: "article L123-1", at: "2019-12-31" }).items[0].id,
        "LEGIARTI000000000001",
      );
      assert.equal(
        index.search({ query: "LEGIARTI000000000002" }).items.length,
        1,
      );
      assert.equal(index.search({ query: '" OR * -' }).items.length, 0);
      assert.equal(index.search({ nature: "TNC" }).items.length, 0);
      assert.equal(
        index.search({ textId: "LEGITEXT000000000099" }).items.length,
        0,
      );
      assert.equal(index.texts("Code exemple").items.length, 1);
      assert.equal(index.texts("%'").items.length, 0);
      assert.throws(() => index.article("../../.env"));
      assert.throws(
        () => index.article("LEGIARTI000000000099"),
        /pas disponible/,
      );
      assert.throws(() => searchSchema.parse({ at: "2020-02-31" }));
      assert.throws(() => searchSchema.parse({ offset: -1 }));
    } finally {
      db.close();
    }
    copyFileSync(path, `${path}.building`);
    process.env.LEGI_RESUME = "1";
    try {
      const resumed = await importLegi(fixture, path, () => {});
      assert.equal(resumed.articles, 2);
    } finally {
      delete process.env.LEGI_RESUME;
    }
    const bad = join(dir, "bad");
    mkdirSync(bad);
    writeFileSync(join(bad, "LEGIARTI000000000001.xml"), "<ARTICLE>");
    await assert.rejects(
      importLegi(bad, path, () => {}),
      /ancien index/,
    );
    const previous = new DatabaseSync(path);
    assert.equal(new LegiIndex(previous).status().articles, 2);
    previous.close();
    writeFileSync(`${path}.lock`, "test");
    await assert.rejects(
      importLegi(fixture, path, () => {}),
      /verrouillée/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
