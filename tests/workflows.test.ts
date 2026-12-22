import { after, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mammoth from "mammoth";

import { workflowOutline, type WorkflowRun } from "../shared/workflows";

// Neither the document renderer nor its imports should ever touch a developer's database.
const dir = mkdtempSync(join(tmpdir(), "peritumia-workflows-"));
process.env.DATA_DIR = dir;
after(() => rmSync(dir, { recursive: true, force: true }));
const { prepareWorkflow, workflowSchema, selectWorkflowContext } =
  await import("../server/workflows");
const { htmlToWord } = await import("../server/office");

const a = {
  id: randomUUID(),
  name: "reference.txt",
  pages: [{ number: 1, text: "Prix : 100 euros." }],
};
const b = {
  id: randomUUID(),
  name: "nouveau.txt",
  pages: [{ number: 1, text: "Prix : 200 euros." }],
};
const other = {
  id: randomUUID(),
  name: "autre-dossier.txt",
  pages: [{ number: 1, text: "Hors périmètre" }],
};
const comparison: WorkflowRun = {
  templateId: "comparaison-contrats",
  answers: { position: "Client", focus: "Prix" },
  documentIds: [a.id, b.id],
  planApproved: false,
};
test("Comparaison : ordre A/B explicite et exclusion des pièces hors sélection", () => {
  const prepared = prepareWorkflow(comparison, [b, other, a], [], false);
  assert.deepEqual(
    prepared.documents.map((d) => d.id),
    [a.id, b.id],
  );
  assert.match(prepared.documents[0].name, /Version A \(référence\)/);
  assert.match(prepared.documents[1].name, /Version B \(à comparer\)/);
  assert.ok(!prepared.instructions.includes(other.name));
  assert.match(prepared.instructions, /diff exhaustif/);
});
test("Préparation : refus des documents identiques, manquants, en surnombre et des fiches invalides", () => {
  for (const documentIds of [
    [a.id, a.id],
    [a.id],
    [a.id, b.id, other.id],
    [a.id, randomUUID()],
  ]) {
    assert.throws(() =>
      prepareWorkflow({ ...comparison, documentIds }, [a, b, other], [], false),
    );
  }
  assert.throws(
    () =>
      prepareWorkflow(
        { ...comparison, templateId: "inconnu" },
        [a, b],
        [],
        false,
      ),
    /introuvable/,
  );
  assert.throws(
    () =>
      prepareWorkflow(
        { ...comparison, answers: { position: "  ", focus: "Prix" } },
        [a, b],
        [],
        false,
      ),
    /Complétez/,
  );
  assert.throws(
    () =>
      prepareWorkflow(
        {
          ...comparison,
          answers: { ...comparison.answers, instruction: "inconnue" },
        },
        [a, b],
        [],
        false,
      ),
    /champ inconnu/,
  );
  assert.equal(
    workflowSchema.safeParse({
      ...comparison,
      answers: { position: "x".repeat(10001) },
    }).success,
    false,
  );
});
test("Guidage : validation impossible avant une réponse, puis passage en production", () => {
  assert.match(
    prepareWorkflow(comparison, [a, b], [], true).instructions,
    /ÉTAPE PRÉPARATION/,
  );
  const approved = { ...comparison, planApproved: true };
  assert.throws(
    () => prepareWorkflow(approved, [a, b], [{ role: "user" }], true),
    /proposé avant/,
  );
  assert.match(
    prepareWorkflow(approved, [a, b], [{ role: "assistant" }], true)
      .instructions,
    /ÉTAPE PRODUCTION/,
  );
});
test("Trame Word sans IA : faits littéraux, mentions à compléter et tableaux conservés", async () => {
  const outline = workflowOutline({
    templateId: "note-juridique",
    answers: { question: "<script>texte</script>", facts: "**faits**" },
    documentIds: [],
    planApproved: false,
  });
  assert.match(
    outline,
    /aucune recherche juridique ni génération IA effectuée/,
  );
  assert.ok(!outline.includes("<script>"));
  assert.match(outline, /\[À COMPLÉTER\]/);
  const buffer = await htmlToWord(
    "<h1>Risques contractuels</h1><table><thead><tr><th>Clause</th><th>Priorité</th></tr></thead><tbody><tr><td>Prix <strong>variable</strong></td><td>Haute<br>À vérifier</td></tr></tbody></table>",
  );
  const { value } = await mammoth.convertToHtml({ buffer });
  assert.match(value, /<table>/);
  assert.match(value, /<th><p><strong>Clause<\/strong><\/p><\/th>/);
  assert.match(value, /<td><p>Prix/);
  assert.match(value, /Prix <strong>variable<\/strong>/);
  assert.match(value, /Haute<br\s*\/>À vérifier/);
});

test("Comparaison longue : extraits des deux versions et signalement partiel", () => {
  const prepared = prepareWorkflow(
    comparison,
    [
      { ...a, pages: [{ number: 1, text: "REFERENCE ".repeat(10000) }] },
      { ...b, pages: [{ number: 1, text: "NOUVEAU ".repeat(10000) }] },
    ],
    [],
    false,
  );
  const context = selectWorkflowContext(prepared, "REFERENCE", 4000);
  assert.equal(context.partial, true);
  assert.equal(context.pagesIncluded, 2);
  assert.match(context.text, /Version A/);
  assert.match(context.text, /Version B/);
  assert.match(context.text, /REFERENCE/);
  assert.match(context.text, /NOUVEAU/);
});

test("Fiche partielle : les extraits retenus gardent leur ordre sans révéler la pièce hors budget", () => {
  const prepared = prepareWorkflow(
    {
      templateId: "note-juridique",
      answers: { question: "Prix", facts: "Chronologie" },
      documentIds: [a.id, other.id, b.id],
      planApproved: false,
    },
    [
      { ...other, pages: [{ number: 1, text: "Hors périmètre ".repeat(100) }] },
      { ...b, pages: [{ number: 1, text: "Prix promotionnel." }] },
      a,
    ],
    [],
    false,
  );
  const context = selectWorkflowContext(prepared, "Prix promotionnel", 300);
  assert.ok(context.partial);
  assert.deepEqual(context.excerpts.map((e) => e.id), [a.id, b.id]);
  assert.ok(context.text.indexOf(a.name) < context.text.indexOf(b.name));
  assert.ok(!context.text.includes(other.name));
  assert.ok(!prepared.instructions.includes(other.name));
});
