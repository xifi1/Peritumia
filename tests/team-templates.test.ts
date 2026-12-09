import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import mammoth from "mammoth";
import { runWithAccess } from "../server/access";
import { findWorkflow, workflowOutline } from "../shared/workflows";
import { markdownHtml } from "../src/markdown";

test("Créateur de modèles du cabinet", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-templates-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  const { db } = await import("../server/store");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { publishTemplate, teamTemplates } =
    await import("../server/team-templates");
  const { prepareWorkflow } = await import("../server/workflows");
  const { htmlToWord } = await import("../server/office");
  const workspaceId = randomUUID();
  db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
    workspaceId,
    "Cabinet",
    "team",
  );
  const access = {
    workspaceId,
    userId: "admin",
    sessionId: "test",
    role: "admin" as const,
    validate: () => true,
  };
  const publish = (input: unknown) =>
    runWithAccess(access, () => publishTemplate(input));
  const model = {
    family: randomUUID(),
    baseId: null,
    title: "Lettre de mission",
    category: "Contrats",
    description: "Préparer une lettre.",
    output: "Lettre au client",
    fields: [
      { id: "client", label: "Bénéficiaire", placeholder: "", required: true },
      { id: "contact", label: "Contact", placeholder: "" },
    ],
    sections: [
      {
        title: "Destinataire",
        instruction: "",
        body: "1. Pour {{ Bénéficiaire }}.\nContact : {{Contact}}.",
      },
      { title: "Suite", instruction: "Vérifier la suite de la mission." },
    ],
  };
  const original = publish(model);
  const run = {
    templateId: original.id,
    answers: { client: "**A** <B> &copy; {{Contact}}" },
    documentIds: [],
    planApproved: false,
  };
  await t.test(
    "Publie une famille originale et reproduit son texte rempli dans le Word et l’assistant",
    async () => {
      assert.equal(original.baseId, null);
      assert.equal(original.taskId, "contract");
      assert.equal(original.kind, "draft");
      assert.equal(original.minDocuments, 0);
      assert.deepEqual(publish(model), original);
      const outline = workflowOutline(run, [original]);
      const html = markdownHtml(outline);
      assert.doesNotMatch(html, /<ol>|<strong>A<\/strong>/);
      const word = await htmlToWord(html);
      const expected = "1. Pour **A** <B> &copy; {{Contact}}.";
      const { value } = await mammoth.extractRawText({ buffer: word });
      assert.ok(value.includes(expected + "\n\nContact : [À COMPLÉTER]."));
      const { instructions } = prepareWorkflow(run, [], [], true, [original]);
      assert.ok(instructions.includes(expected));
    },
  );

  await t.test(
    "Conserve les fiches liées à leur version pendant les révisions et les tentatives concurrentes",
    () => {
      const edit = {
        ...model,
        category: "Contentieux",
        previousId: original.id,
        sections: [{ title: "Mandat", instruction: "Préciser le mandat." }],
      };
      const next = publish(edit);
      assert.equal(next.revision, 2);
      assert.equal(next.taskId, "procedure");
      assert.deepEqual(publish(edit), next);
      assert.throws(() => publish({ ...edit, title: "Conflit" }), {
        status: 409,
      });
      assert.throws(() => publish({ ...edit, baseId: "assignation" }), {
        status: 404,
      });
      const catalog = runWithAccess(access, teamTemplates);
      assert.deepEqual(findWorkflow(original.id, catalog), original);
      assert.ok(workflowOutline(run, catalog).includes("Destinataire"));
      assert.ok(
        workflowOutline({ ...run, templateId: next.id }, catalog).includes(
          "Mandat",
        ),
      );
    },
  );

  await t.test(
    "Les adaptations existantes héritent de la trame et conservent leurs métadonnées personnalisées",
    () => {
      const base = findWorkflow("contrat-prestation")!;
      const legacy = {
        family: randomUUID(),
        baseId: base.id,
        title: "Devis",
        fields: base.fields,
        sections: base.sections,
      };
      const adapted = publish(legacy);
      assert.equal(adapted.output, base.output);
      const v2 = publish({
        ...legacy,
        previousId: adapted.id,
        description: "Contrats de l’équipe",
      });
      assert.equal(
        publish({ ...legacy, previousId: v2.id }).description,
        v2.description,
      );
    },
  );

  await t.test(
    "Refuse les variables inconnues ou incomplètes, les rubriques vides et les textes remplis trop longs",
    () => {
      const section = model.sections[0];
      for (const body of ["{{Client}}", "{{Contact}", "{{ }}", ""]) {
        assert.throws(
          () =>
            publish({
              ...model,
              family: randomUUID(),
              sections: [{ ...section, body }],
            }),
          /Rubrique 1/,
        );
      }
      assert.throws(
        () =>
          publish({ ...model, family: randomUUID(), description: undefined }),
        /description/,
      );
      const large = publish({
        ...model,
        family: randomUUID(),
        sections: [{ ...section, body: "{{Bénéficiaire}}".repeat(11) }],
      });
      const oversized = {
        ...run,
        templateId: large.id,
        answers: { client: "x".repeat(10_000) },
      };
      assert.throws(() => workflowOutline(oversized, [large]), /100 000/);
      assert.throws(
        () => prepareWorkflow(oversized, [], [], false, [large]),
        /100 000/,
      );
      assert.throws(
        () =>
          workflowOutline({ ...run, answers: { client: "\u0001" } }, [
            original,
          ]),
        /incompatible avec Word/,
      );
    },
  );
});
