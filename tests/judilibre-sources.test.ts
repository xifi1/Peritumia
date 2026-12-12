import { test } from "node:test";
import assert from "node:assert/strict";
import { runWithAccess, type Access } from "../server/access";
import {
  judilibreSelections,
  rememberJudilibreDecision,
  resolveJudilibreSelections,
} from "../server/judilibre-sources";
import { reviewedBlocks, judilibreExcerptLimit } from "../shared/chat-review";
import type { JudilibreDecision } from "../shared/judilibre";

const access: Access = {
  userId: "a",
  workspaceId: "firm",
  sessionId: "session",
  role: "editor",
  validate: () => true,
};
const decision: JudilibreDecision = {
  id: "a".repeat(24),
  number: "20-00.001",
  date: "2020-01-03",
  environment: "production",
  title: "Cour de cassation, n° 20-00.001",
  url: "https://www.courdecassation.fr/decision/" + "a".repeat(24),
  ecli: "ECLI:FR:CCASS:2020:ZZ00001",
  text: "Une phrase.\nUn passage exact.\nFin de la décision.",
};
test("Sélection Judilibre · provenance, durée de vie et isolation du contenu", (t) => {
  const revision = "active";
  const sourceToken = runWithAccess(access, () =>
    rememberJudilibreDecision(decision, revision),
  );
  const selection = { id: decision.id, sourceToken, text: "Un passage exact." };
  const get = (change: Partial<Access> = {}, item = selection) =>
    runWithAccess({ ...access, ...change }, () =>
      resolveJudilibreSelections([item], revision),
    );
  const [source] = get();
  assert.equal(source.source.origin, "judilibre");
  assert.equal(source.source.url, decision.url);
  assert.match(source.label, /extrait/);
  assert.equal(
    source.content,
    [decision.title, decision.ecli, decision.url, "", selection.text].join(
      "\n",
    ),
  );
  assert.doesNotMatch(source.content, /Une phrase|Fin de/);
  assert.ok(!JSON.stringify(source).includes(sourceToken));
  for (const changed of [
    { workspaceId: "other" },
    { userId: "b" },
    { sessionId: "new" },
  ])
    assert.throws(() => get(changed), { status: 409 });
  assert.throws(() => get({ role: "reader" }), { status: 403 });
  assert.throws(() => get({ validate: () => false }), { status: 401 });
  assert.throws(() => get({}, { ...selection, id: "b".repeat(24) }), {
    status: 409,
  });
  assert.throws(() => get({}, { ...selection, text: "Un autre passage." }), {
    status: 409,
  });
  const [integral] = get({}, { ...selection, text: decision.text });
  assert.match(integral.label, /texte intégral/);
  const [edited] = reviewedBlocks(
    [
      {
        id: integral.id,
        label: integral.label,
        text: integral.content,
        role: "context",
      },
    ],
    { edits: { [integral.id]: "Relecture" }, aliases: [] },
  );
  assert.match(edited.label, /passage modifié/);
  assert.equal(edited.text, "Relecture");
  const future = Date.now() + 60 * 60_000 + 1;
  t.mock.method(Date, "now", () => future);
  assert.throws(() => get(), { status: 409 });
});
test("Sélection Judilibre · limites, doublons et métadonnées imposées par le serveur", () => {
  const selection = {
    id: decision.id,
    sourceToken: crypto.randomUUID(),
    text: "a".repeat(judilibreExcerptLimit),
  };
  assert.ok(judilibreSelections.safeParse([selection]).success);
  for (const invalid of [
    [selection, selection],
    [{ ...selection, url: "https://example.test/" }],
    [{ ...selection, text: selection.text + "b" }],
    [{ ...selection, text: "  " }],
    ["a", "b", "c", "d"].map((i) => ({ ...selection, id: i.repeat(24) })),
  ])
    assert.equal(judilibreSelections.safeParse(invalid).success, false);
});
