import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { runWithAccess, type Role } from "../server/access";
import { clauseExamples } from "../shared/clause-examples";
import { clauseFields, validClauseFields, fillClause } from "../shared/clauses";

test("Champs du clausier et exemples de prestation", () => {
  for (const c of clauseExamples) {
    assert.ok(validClauseFields(c.body));
    assert.ok(clauseFields(c.body).length);
  }
  assert.equal(validClauseFields("{{ }}"), false);
  assert.equal(validClauseFields("{{champ}"), false);
  const text = "{{ Nom }} et {{ Nom }} : {{constructor}}";
  assert.deepEqual(clauseFields(text), ["Nom", "constructor"]);
  assert.equal(
    fillClause(
      text,
      new Map([
        ["Nom", "A & B"],
        ["constructor", "$&"],
      ]),
    ),
    "A & B et A & B : $&",
  );
});

test("Droits, publications immuables et brouillons concurrents du clausier", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-clauses-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  const { db } = await import("../server/store");
  const { listClauses, changeClause } = await import("../server/clauses");
  const workspace = randomUUID(),
    other = randomUUID();
  const act = <T>(role: Role, fn: () => T, workspaceId = workspace) =>
    runWithAccess(
      {
        workspaceId,
        userId: role,
        sessionId: role,
        role,
        validate: () => true,
      },
      fn,
    );
  try {
    for (const ws of [workspace, other])
      db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
        ws,
        "Cabinet",
        "team",
      );
    const id = randomUUID(),
      initial = { id, expected: null, content: clauseExamples[0] };
    const draft = act("editor", () => changeClause(initial, false));
    assert.deepEqual(act("reader", listClauses), []);
    assert.throws(() => act("reader", () => changeClause(initial, false)), {
      status: 403,
    });
    assert.throws(
      () =>
        act("editor", () => changeClause({ id, expected: draft.stamp }, true)),
      { status: 403 },
    );
    assert.throws(
      () =>
        act(
          "admin",
          () => changeClause({ id, expected: draft.stamp }, true),
          other,
        ),
      { status: 409 },
    );
    const updated = act("editor", () =>
      changeClause({ ...initial, expected: draft.stamp }, false),
    );
    assert.throws(
      () =>
        act("admin", () => changeClause({ id, expected: draft.stamp }, true)),
      { status: 409 },
    );
    const first = act("admin", () =>
      changeClause({ id, expected: updated.stamp }, true),
    );
    const next = act("editor", () =>
      changeClause(
        {
          ...initial,
          expected: first.stamp,
          content: { ...initial.content, body: "Autre texte." },
        },
        false,
      ),
    );
    assert.equal(next.revision, 2);
    assert.deepEqual(act("reader", listClauses), [first]);
    assert.throws(
      () =>
        act("editor", () =>
          changeClause({ ...initial, expected: first.stamp }, false),
        ),
      { status: 409 },
    );
    const second = act("admin", () =>
      changeClause({ id, expected: next.stamp }, true),
    );
    assert.deepEqual(act("reader", listClauses), [second, first]);
    assert.deepEqual(act("admin", listClauses, other), []);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
