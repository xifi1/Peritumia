import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { importLegi } from "../server/legi-import";
import { LegiIndex, searchSchema } from "../server/legi-index";
import { parseLegiXml } from "../server/legi-xml";
import { legiCitation } from "../shared/legi";
const fixture = resolve("tests/fixtures/legi");
const xml = readFileSync(
  join(fixture, "article/LEGIARTI000000000002.xml"),
  "utf8",
);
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
