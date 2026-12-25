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
  await t.test(
    "Supprimer un agent retire seulement sa saisie de modification",
    async () => {
      const { changeAgent, setupAgents } = await import("../server/agents");
      setupAgents();
      const id = randomUUID();
      const plan = {
        name: "Suivi de pièces",
        source: "pieces",
        rhythm: "change",
        terms: "",
        days: 7,
        instruction: "",
        template: "",
        revision: 0,
        assignee: owner.userId,
        automatic: false,
      };
      const edit = { ...scope, key: "local-agent:" + id };
      const creation = { ...scope, key: "local-agent" };
      const sibling = randomUUID();
      const otherEdit = { ...scope, key: "local-agent:" + sibling };
      const remove = { action: "remove", id, version: 1 };
      const forbid = (form: typeof edit, revision = 0) =>
        assert.throws(() => saveInputDraft({ ...form, revision, values }), {
          status: 409,
        });
      runWithAccess(owner, () => {
        for (const agentId of [id, sibling])
          changeAgent(matterId, { action: "create", id: agentId, plan });
        for (const form of [edit, creation, otherEdit])
          saveInputDraft({ ...form, revision: 0, values });
        const another = { id: randomUUID(), visibility: "team" };
        const elsewhere = { id: randomUUID(), visibility: "team" };
        put("matters", another);
        runWithAccess(other, () => put("matters", elsewhere));
        const foreign = [
          [owner, { ...edit, matterId: another.id }],
          [reader, { ...edit, userId: reader.userId }],
          [
            other,
            { ...edit, workspaceId: other.workspaceId, matterId: elsewhere.id },
          ],
        ] as const;
        // Older versions accepted any key. Even a matching key elsewhere belongs
        // to that other form and must be left alone.
        for (const [access, form] of foreign) {
          runWithAccess(access, () => forbid(form));
          db.prepare(
            "INSERT INTO input_drafts(user_id, workspace_id, matter_id, form_key, revision, payload) VALUES(?, ?, ?, ?, 1, ?)",
          ).run(
            form.userId,
            form.workspaceId,
            form.matterId,
            form.key,
            JSON.stringify(values),
          );
        }

        db.exec("BEGIN");
        try {
          changeAgent(matterId, remove);
          assert.deepEqual(readInputDrafts(edit), {
            revision: 2,
            values: null,
          });
        } finally {
          db.exec("ROLLBACK");
        }
        assert.deepEqual(readInputDrafts(edit), initial);
        changeAgent(matterId, remove);
        assert.deepEqual(readInputDrafts(edit), { revision: 2, values: null });
        assert.equal(
          draftIndex(identity).some(
            (r) => r.key === edit.key && r.matterId === matterId,
          ),
          false,
        );
        for (const revision of [1, 2]) forbid(edit, revision);
        for (const form of [creation, otherEdit])
          assert.deepEqual(readInputDrafts(form), initial);
        for (const [access, form] of foreign)
          runWithAccess(access, () => {
            assert.deepEqual(readInputDrafts(form), initial);
            saveInputDraft({ ...form, revision: 1, values: null });
          });
        deleteMatter(another.id);
        runWithAccess(other, () => deleteMatter(elsewhere.id));

        // The first autosave can arrive when there was no draft to clear yet.
        const late = randomUUID();
        changeAgent(matterId, { action: "create", id: late, plan });
        changeAgent(matterId, { ...remove, id: late });
        const delayed = { ...scope, key: "local-agent:" + late };
        forbid(delayed);
        assert.deepEqual(readInputDrafts(delayed), empty);
      });
    },
  );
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
