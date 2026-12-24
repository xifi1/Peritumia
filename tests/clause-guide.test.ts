import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithAccess, type Role } from "../server/access";
import {
  emptyGuide,
  suggestClauses,
  type GuideRules,
} from "../shared/clause-guide";
import { assemblySlots } from "../shared/contract-assembly";
import {
  negotiationPositions,
  type Clause,
  type ClauseText,
} from "../shared/clauses";
import { clauseExamples } from "../shared/clause-examples";
import { findWorkflow } from "../shared/workflows";

const service = findWorkflow("contrat-prestation")!;
const base: ClauseText = {
  title: "Facturation sur procès-verbal",
  family: "Prix",
  contract: "Prestation de services",
  party: "Client",
  guidance: "Vérifier le jalon.",
  body: "Règlement à la réception.",
  position: "client",
};
test("Les suggestions locales distinguent contrat, rubrique, partie et position déclarée", () => {
  const c: Clause = {
    ...base,
    id: randomUUID(),
    stamp: randomUUID(),
    revision: 1,
    status: "published",
  };
  const provider: Clause = {
    ...c,
    id: randomUUID(),
    party: "Prestataire",
    position: "provider",
    title: "Avance",
  };
  const older: Clause = { ...c, revision: 2, position: "balanced" };
  const latest: Clause = { ...c, revision: 3 };
  const draft: Clause = { ...c, id: randomUUID(), status: "draft" };
  const other: Clause = { ...c, id: randomUUID(), contract: "Bon de commande" };
  const rows = [provider, draft, older, other, c, latest];
  const slot = assemblySlots(service).find((s) => s.id === "facturation")!;
  const adapt = {
    ...service,
    id: randomUUID() + ".3",
    baseId: service.id,
    title: "Contrat de studio",
  };
  const proposals = suggestClauses(
    adapt,
    slot,
    "clïént",
    "",
    rows,
    emptyGuide(),
  );
  assert.deepEqual(
    proposals.map((p) => p.clause),
    [latest, provider],
  );
  assert.ok(proposals[0].reasons.includes("Partie représentée"));
  assert.deepEqual(
    suggestClauses(
      service,
      slot,
      "Prestataire",
      "provider",
      rows,
      emptyGuide(),
    ).map((p) => p.clause),
    [provider],
  );
  assert.deepEqual(
    suggestClauses(service, slot, "", "balanced", rows, emptyGuide()),
    [],
  );
  assert.deepEqual(
    new Set(
      clauseExamples
        .filter((e) => e.family === "Prix" && e.position)
        .map((e) => e.position),
    ),
    new Set(negotiationPositions),
  );
  const guide = {
    ...emptyGuide(),
    required: [{ slot: slot.id, id: other.id }],
  };
  assert.equal(
    suggestClauses(service, slot, "", "", rows, guide)[0].clause.id,
    other.id,
  );
});

test("Règles et ensembles du cabinet protègent l’assemblage Word et les révisions choisies", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-guide-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  const { db, list } = await import("../server/store");
  const { saveInputDraft, readInputDrafts } =
    await import("../server/input-drafts");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { getClauseGuide, saveClauseGuide } =
    await import("../server/clause-guide");
  const { assembleContract } = await import("../server/contract-assembly");
  const { changeClause } = await import("../server/clauses");
  const { publishTemplate } = await import("../server/team-templates");
  const ws = randomUUID(),
    other = randomUUID();
  for (const id of [ws, other])
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      id,
      "Cabinet",
      "team",
    );
  function act<T>(role: Role, fn: () => T, workspaceId = ws) {
    return runWithAccess(
      {
        workspaceId,
        userId: role,
        sessionId: role,
        role,
        validate: () => true,
      },
      fn,
    );
  }
  function publish(content: ClauseText, previous?: Clause) {
    return act("admin", () => {
      const draft = changeClause(
        {
          id: previous?.id ?? randomUUID(),
          expected: previous?.stamp ?? null,
          content,
        },
        false,
      );
      return changeClause({ id: draft.id, expected: draft.stamp }, true);
    });
  }
  const a = publish(base),
    b = publish({ ...base, title: "Vérification contradictoire" }),
    c = publish({ ...base, title: "Variante incompatible" });
  const newer = publish({ ...base, body: "Révision 2 du paiement." }, a);
  const unpublished = act("editor", () =>
    changeClause({ id: randomUUID(), expected: null, content: base }, false),
  );
  const selection = [
    { slot: "facturation", id: a.id, revision: a.revision },
    { slot: "recette", id: b.id, revision: b.revision },
  ];
  const rules: GuideRules = {
    required: [{ slot: "facturation", id: a.id }],
    incompatible: [{ first: a.id, second: c.id }],
    sets: [
      { id: randomUUID(), name: "Position du client", selections: selection },
    ],
  };
  assert.equal(
    act("reader", () => getClauseGuide(service.id)).canManage,
    false,
  );
  for (const role of ["reader", "editor"] as const)
    assert.throws(
      () =>
        act(role, () => saveClauseGuide(service.id, { expected: 0, rules })),
      { status: 403 },
    );
  const publishRules = (r: GuideRules, expected = 0) =>
    act("admin", () => saveClauseGuide(service.id, { expected, rules: r }));
  for (const invalid of [
    { ...rules, required: [{ slot: "inventee", id: a.id }] },
    { ...rules, required: [{ slot: "recette", id: unpublished.id }] },
    { ...rules, required: [...rules.required, { slot: "recette", id: c.id }] },
    { ...rules, incompatible: [{ first: b.id, second: b.id }] },
    {
      ...rules,
      incompatible: [...rules.incompatible, { first: c.id, second: a.id }],
    },
    {
      ...rules,
      sets: [
        { ...rules.sets[0], selections: [{ ...selection[0], revision: 99 }] },
      ],
    },
    {
      ...rules,
      sets: [{ ...rules.sets[0], selections: [{ ...selection[1], id: c.id }] }],
    },
    {
      ...rules,
      sets: [{ ...rules.sets[0], selections: [selection[0], selection[0]] }],
    },
    {
      ...rules,
      sets: [
        rules.sets[0],
        { ...rules.sets[0], id: randomUUID(), name: "POSITION DU CLIENT" },
      ],
    },
  ])
    assert.throws(() => publishRules(invalid));
  assert.equal(
    act("admin", () => getClauseGuide(service.id)).guide.revision,
    0,
  );
  assert.equal(publishRules(rules).guide.revision, 1);
  assert.equal(publishRules(rules).guide.revision, 1);
  assert.throws(() => publishRules({ ...rules, sets: [] }), { status: 409 });
  assert.equal(
    act("reader", () => getClauseGuide(service.id)).guide.sets[0].selections[0]
      .revision,
    a.revision,
  );
  assert.deepEqual(
    act("admin", () => getClauseGuide(service.id), other).guide,
    emptyGuide(),
  );
  assert.throws(() =>
    act(
      "admin",
      () => saveClauseGuide(service.id, { expected: 0, rules }),
      other,
    ),
  );
  const custom = act("admin", () =>
    publishTemplate({
      family: randomUUID(),
      baseId: service.id,
      title: "Contrat cabinet",
      sections: service.sections,
      fields: service.fields,
    }),
  );
  assert.throws(() => act("admin", () => getClauseGuide(custom.id), other), {
    status: 404,
  });
  assert.equal(act("admin", () => getClauseGuide(custom.id)).guide.revision, 0);
  assert.throws(() => act("admin", () => getClauseGuide("analyse-contrat")), {
    status: 404,
  });
  const request = {
    templateId: service.id,
    matterId: "",
    fields: [],
    selections: selection,
    answers: Object.fromEntries(
      service.fields.map((f) => [f.id, "Valeur de test"]),
    ),
  };
  const assemble = (r: unknown) => act("editor", () => assembleContract(r));
  await assert.rejects(assemble({ ...request, guideRevision: 0 }), {
    status: 409,
  });
  await assert.rejects(
    assemble({ ...request, selections: [selection[1]] }),
    /doit inclure/,
  );
  await assert.rejects(
    assemble({
      ...request,
      selections: [selection[0], { ...selection[1], id: c.id }],
    }),
    /incompatibles/,
  );
  const first = await assemble(request);
  assert.match(first.html, new RegExp("pt-clause:" + a.id + ":1"));
  const next = await assemble({
    ...request,
    selections: [{ ...selection[0], revision: newer.revision }],
  });
  assert.match(next.html, /Révision 2 du paiement/);
  const before = act("reader", () => list("drafts").length);
  const pending = assemble({ ...request, guideRevision: 1 });
  publishRules({ ...rules, sets: [] }, 1);
  await assert.rejects(pending, { status: 409 });
  assert.equal(
    act("reader", () => list("drafts").length),
    before,
  );

  await t.test(
    "Une saisie privée plus récente survit au conflit, à une règle invalide et au rejeu du guide",
    () => {
      const userId = randomUUID();
      db.prepare(
        "INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)",
      ).run(userId, "admin-guide@example.test", "Test", "fiction");
      db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
        userId,
        ws,
        "admin",
      );
      runWithAccess(
        {
          userId,
          workspaceId: ws,
          role: "admin",
          sessionId: "test",
          validate: () => true,
        },
        () => {
          const owner = { userId, workspaceId: ws };
          const current = getClauseGuide(service.id).guide;
          const form = {
            ...owner,
            matterId: "",
            key: "clause-guide:" + service.id,
          };
          const values = { form: { ...rules, revision: current.revision } };
          saveInputDraft({ ...form, revision: 0, values });
          const attempt = {
            rules,
            expected: current.revision,
            inputDraft: { ...owner, revision: 1 },
          };
          saveInputDraft({ ...form, revision: 1, values });
          assert.throws(() => saveClauseGuide(service.id, attempt), {
            status: 409,
          });
          const changed = { ...attempt, inputDraft: { ...owner, revision: 2 } };
          assert.throws(
            () =>
              saveClauseGuide(service.id, {
                ...changed,
                rules: {
                  ...rules,
                  required: [...rules.required, ...rules.required],
                },
              }),
            { status: 400 },
          );
          assert.deepEqual(getClauseGuide(service.id).guide, current);
          assert.deepEqual(readInputDrafts(form), { revision: 2, values });
          const updated = saveClauseGuide(service.id, changed);
          assert.equal(updated.guide.revision, current.revision + 1);
          assert.deepEqual(readInputDrafts(form), {
            revision: 3,
            values: null,
          });
          saveInputDraft({ ...form, revision: 3, values });
          assert.deepEqual(saveClauseGuide(service.id, changed), updated);
          assert.deepEqual(readInputDrafts(form), { revision: 4, values });
        },
      );
    },
  );
});
