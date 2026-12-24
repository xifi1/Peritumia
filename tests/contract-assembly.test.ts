import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { Document, Packer, Paragraph } from "docx";
import mammoth from "mammoth";
import { runWithAccess, type Role } from "../server/access";
import { clauseExamples } from "../shared/clause-examples";
import { clauseFields } from "../shared/clauses";
import {
  assemblySlots,
  supportsAssembly,
  type ContractAssemblyRequest,
} from "../shared/contract-assembly";
import { findWorkflow, workflowTemplates } from "../shared/workflows";

test("Chaque rubrique des modèles de rédaction de contrats accepte une publication", () => {
  for (const template of workflowTemplates) {
    const applicable =
      template.category === "Contrats" && template.kind === "draft";
    assert.equal(supportsAssembly(template), applicable);
    const slots = assemblySlots(template);
    assert.equal(new Set(slots.map((s) => s.id)).size, slots.length);
    if (applicable) {
      assert.deepEqual(
        [...new Set(slots.map((s) => s.sectionIndex))],
        template.sections.map((_, i) => i),
      );
    } else assert.deepEqual(slots, []);
  }
});

test("Assemblage du modèle de prestation et des publications du cabinet", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-assembly-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  const { db, put, list, get, draftVersions, getDraftVersion } =
    await import("../server/store");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { changeClause } = await import("../server/clauses");
  const { readInputDrafts, saveInputDraft } =
    await import("../server/input-drafts");
  const { assembleContract } = await import("../server/contract-assembly");
  const { publishTemplate, inspectTemplateUpload } =
    await import("../server/team-templates");
  const workspace = randomUUID(),
    other = randomUUID();
  function act<T>(role: Role, fn: () => T, workspaceId = workspace) {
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
  for (const ws of [workspace, other])
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      ws,
      "Cabinet",
      "team",
    );
  const base = findWorkflow("contrat-prestation")!;
  const receiptId = randomUUID(),
    invoiceId = randomUUID(),
    unpublishedId = randomUUID();
  const matterId = randomUUID();
  act("admin", () => {
    const matter = { id: matterId, title: "Affaire", visibility: "team" };
    put("matters", matter);
  });
  const receipt = {
    ...clauseExamples[2],
    title: 'Recette & "accord"',
    body: "Recette {{Parties et qualité}}\nContact : {{Interlocuteur}}.",
  };
  const publish = (
    id: string,
    content: typeof receipt,
    expected: string | null = null,
  ) =>
    act("admin", () => {
      const draft = changeClause({ id, content, expected }, false);
      return changeClause({ id, expected: draft.stamp }, true);
    });
  const v1 = publish(receiptId, receipt);
  publish(receiptId, { ...receipt, body: "Révision suivante." }, v1.stamp);
  publish(invoiceId, {
    ...clauseExamples[7],
    body: "Facture pour {{Interlocuteur}}.",
  });
  act("editor", () =>
    changeClause(
      { id: unpublishedId, expected: null, content: receipt },
      false,
    ),
  );

  const request: ContractAssemblyRequest = {
    templateId: base.id,
    matterId,
    answers: {
      parties: "Client <A>",
      position: "Client",
      services: "Mission et livrables 📦",
      commercial: "500 €",
    },
    selections: [
      { slot: "facturation", id: invoiceId, revision: 1 },
      { slot: "recette", id: receiptId, revision: 1 },
    ],
    fields: [{ name: "Interlocuteur", value: "A & B" }],
  };

  async function versionXml(draftId: string) {
    const version = act("reader", () =>
      getDraftVersion(draftId, draftVersions(draftId)[0].id),
    )!;
    const zip = await JSZip.loadAsync(Buffer.from(version.base64!, "base64"));
    return zip.file("word/document.xml")!.async("string");
  }

  await t.test(
    "Les deux brouillons sont consommés avec le contrat, jamais au détriment d’une saisie concurrente",
    async () => {
      const owner = { userId: randomUUID(), workspaceId: workspace };
      db.prepare(
        "INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)",
      ).run(owner.userId, "assembleur@example.test", "Test", "fixture");
      db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
        owner.userId,
        workspace,
        "editor",
      );
      await runWithAccess(
        { ...owner, role: "editor", sessionId: "test", validate: () => true },
        async () => {
          const assembly = { ...owner, matterId, key: "assembly:" + base.id };
          const workflow = { ...owner, matterId, key: "workflow:" + base.id };
          const clauses = { selections: request.selections };
          const answers = { answers: request.answers };
          const before = list("drafts").length;
          saveInputDraft({ ...assembly, revision: 0, values: clauses });
          saveInputDraft({ ...workflow, revision: 0, values: answers });
          const data = {
            ...request,
            inputDraft: { ...owner, revision: 1 },
            workflowDraft: { ...owner, revision: 1 },
          };
          const pending = assembleContract(data);
          saveInputDraft({
            ...workflow,
            revision: 1,
            values: { ...answers, guided: false },
          });
          await assert.rejects(pending, { status: 409 });
          assert.deepEqual(readInputDrafts(assembly), {
            revision: 1,
            values: clauses,
          });
          assert.deepEqual(readInputDrafts(workflow), {
            revision: 2,
            values: { ...answers, guided: false },
          });
          const current = { ...data, workflowDraft: { ...owner, revision: 2 } };
          await assert.rejects(
            assembleContract({
              ...current,
              inputDraft: { ...owner, revision: 0 },
            }),
            { status: 409 },
          );
          await assert.rejects(
            assembleContract({
              ...current,
              workflowDraft: { ...current.workflowDraft, userId: randomUUID() },
            }),
            { status: 403 },
          );
          assert.equal(list("drafts").length, before);
          const draft = await assembleContract(current);
          assert.equal(draft.matterId, matterId);
          assert.deepEqual(readInputDrafts(assembly), {
            revision: 2,
            values: null,
          });
          assert.deepEqual(readInputDrafts(workflow), {
            revision: 3,
            values: null,
          });
          await assert.rejects(assembleContract(current), { status: 409 });
          assert.equal(list("drafts").length, before + 1);
        },
      );
    },
  );

  await t.test(
    "Ancre la révision choisie, les paragraphes et les valeurs communes dans la première version Word",
    async () => {
      const draft = await act("editor", () => assembleContract(request));
      const version = act("reader", () =>
        getDraftVersion(draft.id, draftVersions(draft.id)[0].id),
      )!;
      const office = act("reader", () =>
        get<{ base64: string }>("office", "office:" + draft.id),
      );
      assert.equal(version.base64, office!.base64);
      assert.equal(draft.matterId, matterId);
      assert.equal(version.number, 1);
      assert.match(draft.html, /Client &lt;A&gt;/);
      const buffer = Buffer.from(version.base64!, "base64");
      const xml = await (
        await JSZip.loadAsync(buffer)
      )
        .file("word/document.xml")!
        .async("string");
      const blocks = Array.from(
        xml.matchAll(/<w:sdt>(.*?)<\/w:sdt>/gs),
        (m) => m[1],
      );
      assert.equal(blocks.length, 2);
      assert.ok(blocks[0].includes(`w:tag w:val="pt-clause:${receiptId}:1"`));
      assert.match(
        blocks[0],
        /w:alias w:val="Recette &amp; &quot;accord&quot;"/,
      );
      assert.equal(blocks[0].split("<w:p>").length - 1, 2);
      assert.ok(blocks[1].includes(`w:tag w:val="pt-clause:${invoiceId}:1"`));
      assert.ok(xml.indexOf("Exécution et réception") < xml.indexOf(blocks[0]));
      assert.ok(
        xml.indexOf(blocks[0]) < xml.indexOf("Prix, durée et paiement"),
      );
      assert.ok(
        xml.indexOf("Prix, durée et paiement") < xml.indexOf(blocks[1]),
      );
      const text = (await mammoth.extractRawText({ buffer })).value;
      assert.match(text, /Mission et livrables 📦/);
      assert.match(text, /500 €/);
      assert.match(text, /Recette Client <A>/);
      assert.match(text, /Contact : A & B/);
      assert.match(text, /Facture pour A & B/);
      assert.match(text, /Réversibilité\s+\[À COMPLÉTER\]/);
      assert.doesNotMatch(text, /Révision suivante|\{\{/);
    },
  );

  await t.test(
    "Conserve les sections d’une version cabinet et rattache les rubriques dont la section a été renommée",
    async () => {
      const template = act("admin", () =>
        publishTemplate({
          family: randomUUID(),
          baseId: base.id,
          title: "Prestation cabinet",
          fields: base.fields,
          sections: [
            {
              title: "Conditions du cabinet",
              instruction: "Vérifier le périmètre.",
              body: "Pour {{Parties et qualité}}.\nRéférence : <mission>.",
            },
          ],
        }),
      );
      const draft = await act("editor", () =>
        assembleContract({ ...request, templateId: template.id, matterId: "" }),
      );
      assert.match(
        draft.html,
        /Conditions du cabinet.*Vérifier le périmètre.*<p>Pour Client &lt;A&gt;\.<\/p><p>Référence : &lt;mission&gt;\.<\/p>.*Clauses de prestation.*Recette.*Facturation.*Réversibilité/s,
      );
      assert.equal(draft.matterId, "");
      await assert.rejects(
        act(
          "admin",
          () =>
            assembleContract({
              ...request,
              matterId: "",
              templateId: template.id,
            }),
          other,
        ),
        { status: 404 },
      );
    },
  );

  await t.test(
    "Assemble les clauses révisées dans le papier à en-tête du cabinet",
    async () => {
      const source = await Packer.toBuffer(
        new Document({
          sections: [
            {
              children: [
                new Paragraph("Mandat de {{Parties et qualité}}"),
                new Paragraph("Contact : {{Prénom}}"),
                new Paragraph("{{Contenu}}"),
                new Paragraph("Cachet du cabinet"),
              ],
            },
          ],
        }),
      );
      const upload = await act("admin", () =>
        inspectTemplateUpload("Prestation.docx", source),
      );
      const template = act("admin", () =>
        publishTemplate(
          {
            family: randomUUID(),
            baseId: base.id,
            title: "Contrat du cabinet",
            fields: [
              ...base.fields,
              {
                id: "contact",
                label: "Prénom".normalize("NFD"),
                placeholder: "",
              },
            ],
            sections: base.sections,
          },
          upload,
        ),
      );
      const draft = await act("editor", () =>
        assembleContract({
          ...request,
          templateId: template.id,
          answers: { ...request.answers, contact: "André" },
        }),
      );
      const office = act("reader", () =>
        get<{ base64: string }>("office", "office:" + draft.id),
      )!;
      const zip = await JSZip.loadAsync(Buffer.from(office.base64, "base64"));
      const xml = await zip.file("word/document.xml")!.async("string");
      assert.ok(xml.indexOf("Mandat de Client &lt;A&gt;") >= 0);
      assert.match(xml, /Contact : André/);
      const clause = xml.indexOf("pt-clause:" + receiptId + ":1");
      assert.ok(clause > xml.indexOf("Mandat de Client"));
      assert.ok(clause < xml.indexOf("Cachet du cabinet"));
      assert.doesNotMatch(xml, /Fiche de préparation|\{\{Contenu\}\}/);
    },
  );
  await t.test(
    "Place les trois variantes de confidentialité dans le projet d’accord, sans consignes internes",
    async () => {
      const template = findWorkflow("accord-confidentialite")!;
      const answers = Object.fromEntries(
        template.fields.map((field) => [field.id, "Réponse " + field.id]),
      );
      const selections = ["perimetre", "duree", "restitution"].map((slot) => {
        const clause = publish(randomUUID(), {
          ...receipt,
          body: `Variante ${slot} pour {{Parties à l’accord}}.`,
        });
        return { slot, id: clause.id, revision: 1 };
      });
      const data = {
        ...request,
        templateId: template.id,
        answers,
        selections: [...selections].reverse(),
        fields: [],
      };
      const draft = await act("editor", () => assembleContract(data));
      const xml = await versionXml(draft.id);
      const positions = [
        "Échanges couverts",
        `pt-clause:${selections[0].id}:1`,
        "Utilisation et protection",
        "Durée et fin des échanges",
        `pt-clause:${selections[1].id}:1`,
        `pt-clause:${selections[2].id}:1`,
        "Signatures",
      ].map((text) => xml.indexOf(text));
      assert.ok(
        positions.every((p, i) => p >= 0 && (i === 0 || p > positions[i - 1])),
      );
      assert.match(xml, /Variante duree pour Réponse parties/);
      assert.match(xml, /Réponse safeguards/);
      assert.doesNotMatch(
        xml,
        /Fiche de préparation|Vérifier la dénomination|Aucune clause sélectionnée/,
      );
      for (const slot of ["recette", "section-30", "complement"]) {
        await assert.rejects(
          act("editor", () =>
            assembleContract({
              ...data,
              selections: [{ ...selections[0], slot }],
            }),
          ),
          /rubrique/,
        );
      }
    },
  );

  await t.test(
    "La version Word reprend la rubrique effective du contrat sur mesure publié, même après réorganisation",
    async () => {
      const family = randomUUID();
      const first = act("admin", () =>
        publishTemplate({
          family,
          baseId: null,
          category: "Contrats",
          title: "Contrat de studio",
          description: "Préparer le contrat du studio.",
          output: "Contrat",
          fields: base.fields,
          sections: [
            {
              title: "Conditions du studio",
              instruction: "",
              body: "Parties : {{Parties et qualité}}.",
            },
            {
              title: "Calendrier du studio",
              instruction: "",
              body: "Conditions : {{Conditions économiques et calendrier}}.",
            },
          ],
        }),
      );
      const second = act("admin", () =>
        publishTemplate({
          ...first,
          previousId: first.id,
          sections: [
            { ...first.sections[1], title: "Calendrier négocié" },
            first.sections[0],
          ],
        }),
      );
      for (const [template, firstTitle, nextTitle] of [
        [first, "Conditions du studio", "Calendrier du studio"],
        [second, "Calendrier négocié", "Conditions du studio"],
      ] as const) {
        const draft = await act("editor", () =>
          assembleContract({
            ...request,
            templateId: template.id,
            selections: [{ ...request.selections[1], slot: "section-1" }],
          }),
        );
        const xml = await versionXml(draft.id);
        const tag = xml.indexOf(`pt-clause:${receiptId}:1`);
        assert.ok(
          xml.indexOf(firstTitle) >= 0 &&
            xml.indexOf(firstTitle) < tag &&
            tag < xml.indexOf(nextTitle),
        );
        assert.doesNotMatch(xml, /Clauses de prestation/);
        await assert.rejects(
          act("editor", () =>
            assembleContract({ ...request, templateId: template.id }),
          ),
          /rubrique/,
        );
      }
    },
  );

  await t.test(
    "Un modèle Word de contrat sans rubrique reçoit les clauses à l’emplacement Contenu",
    async () => {
      const file = await Packer.toBuffer(
        new Document({
          sections: [
            {
              children: [
                new Paragraph("Ouverture"),
                new Paragraph("{{Contenu}}"),
                new Paragraph("Signature du cabinet"),
              ],
            },
          ],
        }),
      );
      const upload = await act("admin", () =>
        inspectTemplateUpload("Cadre.docx", file),
      );
      const template = act("admin", () =>
        publishTemplate(
          {
            family: randomUUID(),
            baseId: null,
            category: "Contrats",
            title: "Contrat autonome",
            description: "Conditions du cabinet",
            output: "Contrat",
            fields: [],
            sections: [],
          },
          upload,
        ),
      );
      const draft = await act("editor", () =>
        assembleContract({
          ...request,
          templateId: template.id,
          answers: {},
          selections: [{ slot: "complement", id: receiptId, revision: 2 }],
          fields: [],
        }),
      );
      const xml = await versionXml(draft.id);
      const tag = xml.indexOf(`pt-clause:${receiptId}:2`);
      assert.ok(
        xml.includes("Ouverture") &&
          xml.indexOf("Ouverture") < tag &&
          tag < xml.indexOf("Signature du cabinet"),
      );
      assert.match(xml, /Clauses complémentaires/);
    },
  );
  await t.test(
    "Refuse les sélections ou champs invalides et protège les dossiers et publications de chaque espace",
    async () => {
      const before = act("admin", () => list("drafts").length);
      const selection = request.selections[1];
      await assert.rejects(
        act("reader", () => assembleContract(request)),
        { status: 403 },
      );
      await assert.rejects(
        act("admin", () =>
          assembleContract({ ...request, matterId: randomUUID() }),
        ),
        { status: 404 },
      );
      await assert.rejects(
        act(
          "admin",
          () => assembleContract({ ...request, matterId: "" }),
          other,
        ),
        { status: 404 },
      );
      for (const override of [
        { selections: [] },
        { selections: [selection, { ...selection, id: invoiceId }] },
        { selections: [selection, { ...selection, slot: "facturation" }] },
        { selections: [{ ...selection, id: unpublishedId }] },
        { selections: [{ ...selection, revision: 3 }] },
        { selections: [{ ...selection, slot: "inconnue" }] },
        { templateId: "analyse-contrat" },
        { fields: [] },
        { fields: [...request.fields, ...request.fields] },
        {
          fields: [
            ...request.fields,
            { name: "Parties et qualité", value: "Autre" },
          ],
        },
        { fields: [...request.fields, { name: "Autre", value: "Champ" }] },
        { fields: [{ name: "Interlocuteur", value: "x".repeat(401) }] },
        { answers: { ...request.answers, services: "" } },
        { answers: { ...request.answers, services: "x".repeat(10_001) } },
        { answers: { ...request.answers, extra: "champ inconnu" } },
      ]) {
        await assert.rejects(
          act("editor", () => assembleContract({ ...request, ...override })),
        );
      }
      const repeated = publish(randomUUID(), {
        ...receipt,
        body: "{{Parties et qualité}}".repeat(11),
      });
      await assert.rejects(
        act("editor", () =>
          assembleContract({
            ...request,
            selections: [{ ...selection, id: repeated.id }],
            fields: [],
            answers: { ...request.answers, parties: "x".repeat(10_000) },
          }),
        ),
        /taille/,
      );
      for (const control of ["\u0000", "\u000b", "\ud800", "\uffff"]) {
        await assert.rejects(
          act("editor", () =>
            assembleContract({
              ...request,
              fields: [{ name: "Interlocuteur", value: `A${control}B` }],
            }),
          ),
          /caractère incompatible avec Word/,
        );
      }
      const badAlias = publish(randomUUID(), {
        ...receipt,
        title: "Test\u0000alias",
      });
      await assert.rejects(
        act("editor", () =>
          assembleContract({
            ...request,
            selections: [{ ...selection, id: badAlias.id }],
          }),
        ),
        /caractère incompatible avec Word/,
      );
      assert.equal(
        act("admin", () => list("drafts").length),
        before,
      );
    },
  );
  await t.test(
    "Chaque modèle de contrat produit un DOCX avec une variante de son groupe",
    async () => {
      for (const template of workflowTemplates.filter(supportsAssembly)) {
        const contract =
          template.id === base.id ? "Prestation de services" : template.title;
        const example = clauseExamples.find(
          (item) => item.contract === contract,
        );
        assert.ok(example, template.id);
        const clause = publish(randomUUID(), example);
        const slots = assemblySlots(template);
        const slot = slots.find((s) => s.family === clause.family) ?? slots[0];
        const answers = Object.fromEntries(
          template.fields.map((field) => [field.id, "Réponse " + field.id]),
        );
        const fields = clauseFields(clause.body)
          .filter((name) => !template.fields.some((f) => f.label === name))
          .map((name) => ({ name, value: "Complément fictif" }));
        const draft = await act("editor", () =>
          assembleContract({
            matterId,
            templateId: template.id,
            answers,
            fields,
            selections: [
              { slot: slot.id, id: clause.id, revision: clause.revision },
            ],
          }),
        );
        const xml = await versionXml(draft.id);
        assert.ok(xml.includes("pt-clause:" + clause.id + ":1"), template.id);
        assert.doesNotMatch(xml, /\{\{[^}]+\}\}/, template.id);
      }
    },
  );
});
