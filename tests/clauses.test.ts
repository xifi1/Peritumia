import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { runWithAccess, type Role } from "../server/access";
import { clauseExampleGroups, clauseExamples } from "../shared/clause-examples";
import { clauseFields, validClauseFields, fillClause } from "../shared/clauses";
import { workflowTemplates } from "../shared/workflows";

test("Chaque modèle de contrat dispose d’exemples distincts à adapter aux champs de sa fiche", () => {
  const contracts = workflowTemplates.filter(
    (t) => t.category === "Contrats" && t.kind === "draft",
  );
  assert.deepEqual(
    new Set(clauseExampleGroups.map((g) => g.contract)),
    new Set(
      contracts.map((t) =>
        t.id === "contrat-prestation" ? "Prestation de services" : t.title,
      ),
    ),
  );
  assert.equal(clauseExampleGroups.length, contracts.length);
  const titles = clauseExamples.map((c) =>
    c.title.normalize("NFC").toLocaleLowerCase("fr"),
  );
  assert.equal(new Set(titles).size, titles.length);
  for (const { contract, examples } of clauseExampleGroups) {
    assert.ok(examples.length >= 2, contract);
    const model = contracts.find((t) => t.title === contract);
    for (const c of examples) {
      assert.equal(c.contract, contract);
      for (const value of Object.values(c)) assert.ok(value.trim(), c.title);
      assert.ok(validClauseFields(c.body), c.title);
      const fields = clauseFields(c.body);
      assert.ok(fields.length, c.title);
      if (model)
        assert.ok(
          model.fields.some((f) => fields.includes(f.label)),
          c.title,
        );
      assert.doesNotMatch(
        fillClause(c.body, new Map(fields.map((f) => [f, "Valeur d’essai"]))),
        /[{}]/,
      );
    }
  }
  assert.deepEqual(
    clauseExampleGroups[0].examples.slice(0, 10).map((c) => c.title),
    [
      "Réversibilité · restitution simple",
      "Réversibilité · reprise accompagnée",
      "Recette · validation expresse",
      "Recette · livraisons par lots",
      "Gouvernance · suivi de projet",
      "Périmètre · demande de modification",
      "Assistance · signalement",
      "Facturation · par jalon",
      "Documentation · remise",
      "Confidentialité · accès au projet",
    ],
  );
  const nda = clauseExamples.filter(
    (c) => c.contract === "Accord de confidentialité",
  );
  for (const [family, field] of [
    ["Confidentialité", "Informations couvertes"],
    ["Durée", "Prise d’effet et durée"],
    ["Restitution", "Sort des informations"],
  ])
    assert.ok(
      nda.some(
        (c) => c.family === family && clauseFields(c.body).includes(field),
      ),
      field,
    );
});

test("Substitution et validation des champs du clausier", () => {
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
  const { db, put } = await import("../server/store");
  const { saveInputDraft, readInputDrafts } =
    await import("../server/input-drafts");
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

    const userId = randomUUID();
    db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
      userId,
      "editeur@example.test",
      "Test",
      "fiction",
    );
    db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
      userId,
      workspace,
      "editor",
    );
    runWithAccess(
      {
        userId,
        workspaceId: workspace,
        role: "editor",
        sessionId: "test",
        validate: () => true,
      },
      () => {
        const doc = { id: randomUUID(), matterId: "", title: "Contrat fictif" };
        put("drafts", doc);
        const scope = { userId, workspaceId: workspace, matterId: "" };
        const form = { ...scope, key: "clausier:" + doc.id };
        const next = {
          id: randomUUID(),
          expected: null,
          content: clauseExamples[1],
        };
        const values = { preparation: { kind: "edit", form: next.content } };
        saveInputDraft({ ...form, revision: 0, values });
        const old = { ...scope, documentId: doc.id, revision: 1 };
        const latest = { ...old, revision: 2 };
        saveInputDraft({ ...form, revision: 1, values });
        assert.throws(() => changeClause({ ...next, inputDraft: old }, false), {
          status: 409,
        });
        assert.throws(
          () =>
            changeClause(
              { ...next, inputDraft: { ...latest, userId: randomUUID() } },
              false,
            ),
          { status: 403 },
        );
        assert.throws(
          () =>
            changeClause(
              { ...next, inputDraft: { ...latest, documentId: randomUUID() } },
              false,
            ),
          { status: 409 },
        );
        assert.equal(
          listClauses().some((c) => c.id === next.id),
          false,
        );
        assert.deepEqual(readInputDrafts(form), { revision: 2, values });
        assert.equal(
          changeClause({ ...next, inputDraft: latest }, false).status,
          "draft",
        );
        assert.deepEqual(readInputDrafts(form), { revision: 3, values: null });
        saveInputDraft({ ...form, revision: 3, values });
        assert.throws(
          () =>
            changeClause(
              { ...next, inputDraft: { ...latest, revision: 4 } },
              false,
            ),
          { status: 409 },
        );
        assert.deepEqual(readInputDrafts(form), { revision: 4, values });
      },
    );
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
