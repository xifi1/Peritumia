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
import type { ContractAssemblyRequest } from "../shared/contract-assembly";
import { findWorkflow } from "../shared/workflows";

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
            fields: base.fields,
            sections: base.sections,
          },
          upload,
        ),
      );
      const draft = await act("editor", () =>
        assembleContract({ ...request, templateId: template.id }),
      );
      const office = act("reader", () =>
        get<{ base64: string }>("office", "office:" + draft.id),
      )!;
      const zip = await JSZip.loadAsync(Buffer.from(office.base64, "base64"));
      const xml = await zip.file("word/document.xml")!.async("string");
      assert.ok(xml.indexOf("Mandat de Client &lt;A&gt;") >= 0);
      const clause = xml.indexOf("pt-clause:" + receiptId + ":1");
      assert.ok(clause > xml.indexOf("Mandat de Client"));
      assert.ok(clause < xml.indexOf("Cachet du cabinet"));
      assert.doesNotMatch(xml, /Fiche de préparation|\{\{Contenu\}\}/);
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
});
