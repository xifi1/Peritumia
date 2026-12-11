import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import mammoth from "mammoth";
import { markdownHtml } from "../src/markdown";
import {
  findWorkflow,
  missingFields,
  workflowOutline,
  workflowSectionError,
  workflowTemplates,
} from "../shared/workflows";

const occurrences = (text: string, value: string) =>
  text.split(value).length - 1;

test("Les modèles de documents produisent un Word rempli sans consignes internes", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-document-templates-"));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  const { db } = await import("../server/store");
  t.after(() => {
    db.close();
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    rmSync(dir, { recursive: true, force: true });
  });
  const { htmlToWord } = await import("../server/office");

  async function wordText(templateId: string, answers: Record<string, string>) {
    const outline = workflowOutline({
      templateId,
      answers,
      documentIds: [],
      planApproved: false,
    });
    const buffer = await htmlToWord(markdownHtml(outline));
    return (await mammoth.extractRawText({ buffer })).value;
  }
  const documents = workflowTemplates.filter(
    (m) => m.wordLayout === "document",
  );
  assert.ok(documents.length > 0);
  for (const model of documents) {
    const id = model.id;
    await t.test(id, async () => {
      assert.equal(workflowTemplates.filter((m) => m.id === id).length, 1);
      assert.equal(model.kind, "draft");
      assert.equal(model.minDocuments, 0);
      assert.ok(model.fields.length > 0 && model.fields.length <= 15);
      const body = model.sections.map((s) => s.body).join("\n");
      const entries = model.fields.map((field, i) => [
        field.id,
        `RÉPONSE(${i}) $& · <Atelier> &copy; · **littéral**`,
      ]);
      const full = Object.fromEntries(entries);
      assert.deepEqual(missingFields(model, full), []);
      const completeWord = await wordText(id, full);
      assert.ok(completeWord.includes(model.title));
      assert.doesNotMatch(
        completeWord,
        /Fiche de préparation|Trame de travail à compléter|\[À COMPLÉTER\]|\{\{/u,
      );
      for (const section of model.sections) {
        assert.ok(section.body?.trim());
        assert.equal(workflowSectionError(section, model.fields), undefined);
        assert.ok(completeWord.includes(section.title), section.title);
        assert.ok(section.instruction.trim());
        assert.equal(
          completeWord.includes(section.instruction),
          false,
          section.instruction,
        );
      }
      for (const field of model.fields) {
        const expected = occurrences(body, "{{" + field.label + "}}");
        assert.ok(expected > 0, field.label + " doit être utilisé dans l’acte");
        assert.equal(
          occurrences(completeWord, full[field.id]),
          expected,
          field.label + " dans le DOCX",
        );
      }
      const required = model.fields.filter((f) => f.required);
      // When all fields are required the form blocks an incomplete run, but the preview
      // can still render the unanswered field for a cabinet adapting the template.
      const kept =
        required.length === model.fields.length
          ? required.slice(0, -1)
          : required;
      const partial = Object.fromEntries(kept.map((f) => [f.id, full[f.id]]));
      const omitted = model.fields.filter((f) => !Object.hasOwn(partial, f.id));
      assert.deepEqual(
        missingFields(model, partial),
        omitted.filter((f) => f.required).map((f) => f.label),
      );
      const partialWord = await wordText(id, partial);
      for (const f of kept) assert.ok(partialWord.includes(partial[f.id]));
      const blanks = omitted.reduce(
        (n, f) => n + occurrences(body, "{{" + f.label + "}}"),
        0,
      );
      assert.ok(blanks > 0);
      assert.equal(occurrences(partialWord, "[À COMPLÉTER]"), blanks);
      assert.doesNotMatch(partialWord, /Fiche de préparation|\{\{/u);
    });
  }
  await t.test(
    "L’ancienne trame d’assignation conserve sa fiche et ses consignes",
    async () => {
      const existing = findWorkflow("assignation")!;
      const sample = "Cabinet Martin pour le client fictif";
      const text = await wordText(existing.id, { parties: sample });
      assert.match(text, /Fiche de préparation/);
      assert.ok(text.includes(sample));
      assert.ok(text.includes(existing.sections[0].instruction));
      assert.ok(text.includes("[À COMPLÉTER]"));
    },
  );
});
