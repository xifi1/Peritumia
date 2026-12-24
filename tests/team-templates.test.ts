import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import mammoth from "mammoth";
import { Document, Header, Packer, Paragraph } from "docx";
import JSZip from "jszip";
import { runWithAccess } from "../server/access";
import {
  findWorkflow,
  workflowOutline,
  workflowTemplates,
} from "../shared/workflows";
import { workflowForWord } from "../src/markdown";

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
  await t.test(
    "La publication protège le brouillon privé et distingue création, révision et nouvelle tentative",
    async () => {
      const { saveInputDraft, readInputDrafts } =
        await import("../server/input-drafts");
      const userId = randomUUID();
      db.prepare(
        "INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)",
      ).run(userId, "modeles@exemple.test", "Cabinet", "fictif");
      db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
        userId,
        workspaceId,
        "admin",
      );
      runWithAccess({ ...access, userId }, () => {
        const owner = { userId, workspaceId };
        const creation = {
          ...owner,
          matterId: "",
          key: "template-editor:create",
        };
        const revision = { ...creation, key: "template-editor:manage" };
        const values = { draft: { title: "Brouillon plus récent" } };
        saveInputDraft({ ...creation, revision: 0, values });
        saveInputDraft({ ...revision, revision: 0, values });
        const count = teamTemplates().length;
        const create = {
          ...model,
          family: randomUUID(),
          inputDraft: { ...owner, revision: 1 },
        };
        assert.throws(
          () =>
            publishTemplate({
              ...create,
              inputDraft: { ...owner, revision: 0 },
            }),
          { status: 409 },
        );
        assert.throws(
          () =>
            publishTemplate({
              ...create,
              inputDraft: { ...owner, userId: randomUUID(), revision: 1 },
            }),
          { status: 403 },
        );
        assert.equal(teamTemplates().length, count);
        assert.deepEqual(readInputDrafts(creation), { revision: 1, values });
        const first = publishTemplate(create);
        assert.equal("inputDraft" in first, false);
        assert.deepEqual(readInputDrafts(creation), {
          revision: 2,
          values: null,
        });
        assert.deepEqual(readInputDrafts(revision), { revision: 1, values });
        saveInputDraft({ ...creation, revision: 2, values });
        assert.deepEqual(publishTemplate(create), first);
        assert.deepEqual(readInputDrafts(creation), { revision: 3, values });
        const edit = {
          ...create,
          previousId: first.id,
          title: "Deuxième version",
        };
        assert.equal(publishTemplate(edit).revision, 2);
        assert.deepEqual(readInputDrafts(revision), {
          revision: 2,
          values: null,
        });
        saveInputDraft({ ...revision, revision: 2, values });
        assert.throws(
          () =>
            publishTemplate({
              ...edit,
              title: "Version obsolète",
              inputDraft: { ...owner, revision: 3 },
            }),
          { status: 409 },
        );
        assert.deepEqual(readInputDrafts(revision), { revision: 3, values });
      });
    },
  );
  const run = {
    templateId: original.id,
    answers: { client: "**A** <B> &copy; {{Contact}}" },
    documentIds: [],
    planApproved: false,
  };
  await t.test(
    "Chaque trame Word intégrée peut être adaptée et remplir le plan du cabinet",
    () => {
      for (const base of workflowTemplates.filter(
        (t) => t.wordLayout === "document",
      )) {
        const adapted = publish({
          ...base,
          family: randomUUID(),
          baseId: base.id,
          title: base.title + " du cabinet",
        });
        assert.equal(adapted.wordLayout, "document");
        assert.deepEqual(adapted.fields, base.fields);
        assert.deepEqual(adapted.sections, base.sections);
        const answers = Object.fromEntries(
          base.fields.map((f) => [f.id, "Saisie du cabinet pour " + f.label]),
        );
        const { instructions } = prepareWorkflow(
          { ...run, templateId: adapted.id, answers },
          [],
          [],
          false,
          [adapted],
        );
        assert.ok(instructions.includes(adapted.title));
        for (const value of Object.values(answers))
          assert.ok(instructions.includes(value), value);
      }
    },
  );
  await t.test(
    "Publie une famille originale et reproduit son texte rempli dans le Word et l’assistant",
    async () => {
      assert.equal(original.baseId, null);
      assert.equal(original.taskId, "contract");
      assert.equal(original.kind, "draft");
      assert.equal(original.minDocuments, 0);
      assert.deepEqual(publish(model), original);
      const outline = workflowOutline(run, [original]);
      const { html } = workflowForWord(outline);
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
    "Une adaptation de compte rendu conserve son rendu client et le papier à en-tête lors d’une nouvelle publication",
    async () => {
      const { inspectTemplateUpload, getTeamTemplate } =
        await import("../server/team-templates");
      const { renderTemplateWordBuffer } =
        await import("../server/team-template-render");
      const base = findWorkflow("compte-rendu-rendez-vous")!;
      const family = randomUUID();
      const header = "Cabinet des Amandiers";
      const letterhead = await Packer.toBuffer(
        new Document({
          sections: [
            {
              headers: {
                default: new Header({ children: [new Paragraph(header)] }),
              },
              children: [new Paragraph("{{Contenu}}")],
            },
          ],
        }),
      );
      const upload = await runWithAccess(access, () =>
        inspectTemplateUpload("Correspondance du cabinet.docx", letterhead),
      );
      const adaptation = {
        family,
        baseId: base.id,
        title: "Synthèse du rendez-vous",
        fields: base.fields,
        sections: base.sections,
      };
      const first = runWithAccess(access, () =>
        publishTemplate(adaptation, upload),
      );
      const internal = "Consigne interne de relecture du cabinet.";
      const latest = publish({
        ...adaptation,
        previousId: first.id,
        sections: [
          ...base.sections,
          {
            title: "Votre interlocuteur",
            instruction: internal,
            body: "Pour toute précision, vous pouvez vous adresser à {{Signataire du compte rendu}}.",
          },
        ],
      });
      const answers = Object.fromEntries(
        base.fields.map((f) => [f.id, "Valeur fictive pour " + f.id]),
      );
      answers.recipient = "Madame Rivière";
      answers.signatory = "Me Morel";
      for (const [index, published] of [first, latest].entries()) {
        const persisted = runWithAccess(access, () =>
          getTeamTemplate(published.id),
        )!;
        assert.equal(persisted.revision, index + 1);
        assert.equal(persisted.wordLayout, "document");
        assert.equal(
          persisted.wordFile?.name,
          "Correspondance du cabinet.docx",
        );
        const bytes = await runWithAccess(access, () =>
          renderTemplateWordBuffer(persisted.id, answers),
        );
        const { value } = await mammoth.extractRawText({ buffer: bytes });
        assert.match(value, /Destinataire — Madame Rivière/);
        assert.ok(
          value.includes(
            "Pour toute précision, vous pouvez vous adresser à Me Morel.",
          ) ===
            (index === 1),
        );
        assert.doesNotMatch(
          value,
          /Fiche de préparation|Trame de travail|À COMPLÉTER|\{\{/,
        );
        for (const section of persisted.sections)
          assert.ok(!value.includes(section.instruction));
        const zip = await JSZip.loadAsync(bytes);
        const headerParts = await Promise.all(
          zip
            .file(/^word\/header\d+\.xml$/)
            .map((part) => part.async("string")),
        );
        assert.ok(headerParts.some((part) => part.includes(header)));
      }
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
