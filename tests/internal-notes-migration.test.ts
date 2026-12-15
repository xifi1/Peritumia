import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { testDatabase } from "./store-db";

test("Une ancienne note renommée est protégée dès la mise à jour, sans reclasser un projet homonyme", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pt-note-migration-"));
  process.env.DATA_DIR = dir;
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const workspace = randomUUID();
  const owner = randomUUID();
  const history = randomUUID();
  const heading = randomUUID();
  const other = randomUUID();
  const version = randomUUID();
  const seed = testDatabase(join(dir, "peritumia.sqlite"));
  try {
    seed.exec(
      "CREATE TABLE records(kind TEXT NOT NULL,id TEXT PRIMARY KEY,data TEXT NOT NULL,workspace_id TEXT,owner_id TEXT)",
    );
    const insert = seed.prepare("INSERT INTO records VALUES (?,?,?,?,?)");
    for (const id of [history, heading, other]) {
      const html =
        id === heading
          ? "<h1>Note interne de relecture</h1><p>Observations</p>"
          : "<p>Texte révisé</p>";
      insert.run(
        "drafts",
        id,
        JSON.stringify({ id, title: "Projet", html }),
        workspace,
        owner,
      );
    }
    insert.run(
      "draftVersions",
      version,
      JSON.stringify({
        id: version,
        draftId: history,
        title: "Note interne · Relecture",
        draft: { id: history, html: "<p>Première version</p>" },
      }),
      workspace,
      owner,
    );
  } finally {
    seed.close();
  }
  const { db, isInternalDocument } = await import("../server/store");
  try {
    assert.equal(isInternalDocument(history), true);
    assert.equal(isInternalDocument(heading), true);
    assert.equal(isInternalDocument(other), false);
    assert.ok(
      db
        .prepare("SELECT 1 FROM record_migrations WHERE name='internal-notes'")
        .get(),
    );
  } finally {
    db.close();
  }
});
