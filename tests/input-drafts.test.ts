import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runWithAccess, type Access } from "../server/access";

test("Saisies automatiques privées par compte, espace, dossier et formulaire", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-saisies-"));
  process.env.DATA_DIR = dir;
  const { db, put, deleteMatter } = await import("../server/store");
  const { readInputDrafts, saveInputDraft, consumeInputDraft, draftIndex } =
    await import("../server/input-drafts");
  await import("../server/auth");
  await import("../server/credentials");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const owner: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    sessionId: randomUUID(),
    role: "admin",
    validate: () => true,
  };
  const reader: Access = { ...owner, userId: randomUUID(), role: "reader" };
  const other = { ...owner, workspaceId: randomUUID() };
  for (const access of [owner, reader, other]) {
    db.prepare("INSERT OR IGNORE INTO workspaces VALUES(?,?,?)").run(
      access.workspaceId,
      "Cabinet",
      "team",
    );
    db.prepare(
      "INSERT OR IGNORE INTO users(id,name,email,password) VALUES(?,?,?,?)",
    ).run(access.userId, "Membre", access.userId + "@example.test", "unused");
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      access.userId,
      access.workspaceId,
      access.role,
    );
  }
  const matterId = randomUUID();
  const scope = {
    userId: owner.userId,
    workspaceId: owner.workspaceId,
    matterId,
  };
  const target = { ...scope, key: "Retour d’audience" };
  const identity = { userId: owner.userId, workspaceId: owner.workspaceId };
  const global = { ...target, matterId: "" };
  const values = {
    note: "Échanges\n  ",
    rows: [{ date: "", count: 0 }],
    active: false,
  };
  const empty = { revision: 0, values: null };
  const initial = { revision: 1, values };
  runWithAccess(owner, () => {
    const matter = { id: matterId, visibility: "team" };
    put("matters", matter);
    assert.deepEqual(readInputDrafts(scope), { drafts: [] });
    assert.deepEqual(readInputDrafts(target), empty);
    assert.deepEqual(
      saveInputDraft({ ...target, revision: 0, values }),
      initial,
    );
    assert.deepEqual(readInputDrafts(target), initial);
    const index = draftIndex(identity);
    assert.equal(index.length, 1);
    assert.equal(index[0].matterId, matterId);
    assert.equal(index[0].key, target.key);
    assert.equal(index[0].revision, 1);
    assert.equal(typeof index[0].updatedAt, "number");
    assert.deepEqual(Object.keys(index[0]).sort(), [
      "key",
      "matterId",
      "revision",
      "updatedAt",
    ]);
    assert.deepEqual(readInputDrafts(global), empty);
    assert.deepEqual(
      saveInputDraft({ ...global, revision: 0, values }),
      initial,
    );
    assert.throws(() => saveInputDraft({ ...global, ...empty }), {
      status: 409,
    });
    assert.throws(() => saveInputDraft({ ...target, ...empty }), {
      status: 409,
    });
    assert.deepEqual(saveInputDraft({ ...target, revision: 1, values: null }), {
      revision: 2,
      values: null,
    });
    assert.deepEqual(
      draftIndex(identity).map((r) => r.matterId),
      [""],
    );
    assert.throws(() => saveInputDraft({ ...target, ...initial }), {
      status: 409,
    });
    assert.deepEqual(readInputDrafts(scope), {
      drafts: [{ key: target.key, revision: 2, values: null }],
    });
    assert.throws(
      () =>
        saveInputDraft({
          ...global,
          revision: 1,
          values: { note: "é".repeat(530000) },
        }),
      { status: 413 },
    );
    assert.deepEqual(readInputDrafts(global), initial);
    db.exec("BEGIN IMMEDIATE");
    try {
      assert.throws(() => consumeInputDraft(global.key, "", 0), {
        status: 409,
      });
      consumeInputDraft(global.key, "", 1);
      assert.deepEqual(readInputDrafts(global), { revision: 2, values: null });
    } finally {
      db.exec("ROLLBACK");
    }
    assert.deepEqual(readInputDrafts(global), initial);
  });
  runWithAccess(other, () => {
    assert.throws(() => draftIndex(identity), { status: 403 });
    assert.deepEqual(
      draftIndex({ ...identity, workspaceId: other.workspaceId }),
      [],
    );
    assert.throws(() => readInputDrafts(scope), { status: 403 });
    assert.throws(() => saveInputDraft({ ...global, ...initial }), {
      status: 403,
    });
    assert.deepEqual(
      readInputDrafts({ ...global, workspaceId: other.workspaceId }),
      empty,
    );
    assert.throws(
      () => readInputDrafts({ ...scope, workspaceId: other.workspaceId }),
      { status: 404 },
    );
  });
  const own = { ...target, userId: reader.userId };
  runWithAccess(reader, () => {
    assert.throws(() => readInputDrafts(target), { status: 403 });
    assert.deepEqual(readInputDrafts(own), empty);
    assert.deepEqual(saveInputDraft({ ...own, revision: 0, values }), initial);
    assert.deepEqual(
      draftIndex({ ...identity, userId: reader.userId }).map((r) => r.matterId),
      [matterId],
    );
  });
  db.prepare("INSERT INTO matter_policies VALUES(?,?)").run(
    matterId,
    JSON.stringify({ members: [owner.userId] }),
  );
  runWithAccess(reader, () => {
    assert.throws(() => readInputDrafts(own), { status: 404 });
    assert.deepEqual(draftIndex({ ...identity, userId: reader.userId }), []);
    assert.throws(() => saveInputDraft({ ...own, ...initial }), {
      status: 404,
    });
  });
  runWithAccess(owner, () => deleteMatter(matterId));
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM input_drafts").get()?.n,
    1,
  );
  db.prepare("DELETE FROM memberships WHERE workspace_id=? AND user_id=?").run(
    owner.workspaceId,
    owner.userId,
  );
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM input_drafts").get()?.n,
    0,
  );
});
