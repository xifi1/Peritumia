import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Document, Footer, Header, Packer, Paragraph } from "docx";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { runWithAccess, type Role } from "../server/access";

test("Fichiers Word privés et versionnés de chaque espace", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-word-files-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  const { db, get, list, draftVersions, getDraftVersion } =
    await import("../server/store");
  const {
    inspectTemplateUpload,
    publishTemplate,
    getTemplateWordFile,
    teamTemplates,
  } = await import("../server/team-templates");
  const { createTemplateWordDraft } =
    await import("../server/team-template-render");
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const team = randomUUID(),
    other = randomUUID();
  for (const id of [team, other])
    db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
      id,
      "Cabinet",
      "team",
    );
  const act = <T>(role: Role, fn: () => T, workspaceId: string = team) =>
    runWithAccess(
      {
        workspaceId,
        userId: role,
        sessionId: workspaceId,
        role,
        validate: () => true,
      },
      fn,
    );
  const upload = async (label: string, paragraphs: string[] = []) => {
    const file = await Packer.toBuffer(
      new Document({
        sections: [
          {
            headers: {
              default: new Header({ children: [new Paragraph(label)] }),
            },
            footers: {
              default: new Footer({
                children: [new Paragraph("Adresse du cabinet")],
              }),
            },
            children: paragraphs.map((s) => new Paragraph(s)),
          },
        ],
      }),
    );
    return act("admin", () =>
      inspectTemplateUpload("Papier à en-tête.docx", file),
    );
  };
  const model = {
    family: randomUUID(),
    baseId: null,
    title: "Correspondance",
    category: "Conseil",
    description: "Lettres du cabinet",
    output: "Lettre",
    fields: [],
    sections: [],
  };
  const a = await upload("Premier cabinet", ["Mentions du cabinet."]);
  const b = await upload("Nouveau logo", ["Mentions du cabinet."]);
  const v1 = act("admin", () => publishTemplate(model, a));
  assert.deepEqual(v1.wordFile, {
    name: "Papier à en-tête.docx",
    fields: [],
    contentMarker: false,
  });
  assert.deepEqual(
    act("admin", () => publishTemplate(model, a)),
    v1,
  );
  assert.throws(() => act("admin", () => publishTemplate(model, b)), {
    status: 409,
  });
  const revision = { ...model, previousId: v1.id };
  const v2 = act("admin", () => publishTemplate(revision));
  assert.equal(v2.revision, 2);
  const v3 = act("admin", () =>
    publishTemplate({ ...revision, previousId: v2.id }, b),
  );
  for (const [template, file] of [
    [v1, a],
    [v2, a],
    [v3, b],
  ] as const) {
    assert.deepEqual(
      act("reader", () => getTemplateWordFile(template.id)),
      file.buffer,
    );
    assert.equal(
      act("reader", () => getTemplateWordFile(template.id), other),
      undefined,
    );
  }
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM team_word_files").get()!.n,
    2,
  );
  assert.equal(
    JSON.stringify(act("reader", teamTemplates)).includes(a.digest),
    false,
  );
  assert.equal(
    JSON.stringify(act("reader", teamTemplates)).includes("base64"),
    false,
  );
  assert.throws(() => act("editor", () => publishTemplate(model, a)), {
    status: 403,
  });
  await assert.rejects(
    act("reader", () => inspectTemplateUpload("Test.docx", a.buffer)),
    { status: 403 },
  );
  await assert.rejects(
    act("admin", () => inspectTemplateUpload("Texte.txt", a.buffer)),
    /Word/,
  );
  const withFields = await upload("Cabinet", [
    "Madame {{Client}}",
    "{{Contenu}}",
    "Signature du cabinet",
  ]);
  assert.throws(
    () =>
      act("admin", () =>
        publishTemplate({ ...model, family: randomUUID() }, withFields),
      ),
    /Client/,
  );
  assert.throws(
    () =>
      act("admin", () =>
        publishTemplate({
          ...revision,
          previousId: v3.id,
          removeWordFile: true,
        }),
      ),
    /champ/,
  );
  const fields = [
    { id: "client", label: "Client", required: true, placeholder: "" },
  ];
  const sections = [
    { title: "Mandat", instruction: "", body: "Mission pour {{Client}}." },
  ];
  const v4 = act("admin", () =>
    publishTemplate(
      { ...model, previousId: v3.id, fields, sections },
      withFields,
    ),
  );
  assert.deepEqual(v4.wordFile?.fields, ["Client"]);
  const req = { answers: { client: "Atelier & Associés" }, matterId: "" };
  await assert.rejects(
    act("reader", () => createTemplateWordDraft(v4.id, req)),
    { status: 403 },
  );
  await assert.rejects(
    act("admin", () => createTemplateWordDraft(v4.id, req), other),
    { status: 404 },
  );
  await assert.rejects(
    act("editor", () =>
      createTemplateWordDraft(v4.id, { ...req, matterId: randomUUID() }),
    ),
    { status: 404 },
  );
  await assert.rejects(
    act("editor", () =>
      createTemplateWordDraft(v4.id, { ...req, answers: {} }),
    ),
    /Client/,
  );
  const temp = await act("editor", () =>
    createTemplateWordDraft(v4.id, { ...req, temporary: true }),
  );
  assert.ok("base64" in temp && temp.base64);
  assert.match(temp.html, /Madame Atelier &amp; Associés/);
  assert.match(temp.html, /Mission pour Atelier &amp; Associés/);
  assert.doesNotMatch(temp.html, /Fiche de préparation|\{\{/);
  assert.equal(
    act("editor", () => list("drafts").length),
    0,
  );
  const { saveInputDraft, readInputDrafts } =
    await import("../server/input-drafts");
  const owner = { userId: randomUUID(), workspaceId: team };
  db.prepare("INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)").run(
    owner.userId,
    "modele@example.test",
    "Rédaction",
    "fiction",
  );
  db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
    owner.userId,
    team,
    "editor",
  );
  const author = <T>(fn: () => T) =>
    runWithAccess(
      { ...owner, role: "editor", sessionId: team, validate: () => true },
      fn,
    );
  const scope = { ...owner, matterId: "", key: "workflow:" + v4.id };
  const values = { answers: req.answers, documentIds: [], guided: true };
  author(() => saveInputDraft({ ...scope, values, revision: 0 }));
  const render = (revision: number) =>
    author(() =>
      createTemplateWordDraft(v4.id, {
        ...req,
        inputDraft: { ...owner, revision },
      }),
    );
  await assert.rejects(render(0), { status: 409 });
  assert.equal(
    author(() => list("drafts").length),
    0,
  );
  assert.deepEqual(
    author(() => readInputDrafts(scope)),
    { values, revision: 1 },
  );
  const saved = await render(1);
  assert.deepEqual(
    author(() => readInputDrafts(scope)),
    { values: null, revision: 2 },
  );
  assert.ok("id" in saved && saved.id);
  assert.equal(
    act("editor", () => draftVersions(saved.id).length),
    0,
  );
  const version = author(() =>
    getDraftVersion(saved.id, draftVersions(saved.id)[0].id),
  );
  assert.ok(version?.base64);
  const contentHtml =
    "<h2>Courrier final</h2><p>Nous répondons au client.</p><ul><li>Rendez-vous</li></ul>";
  const letter = await act("editor", () =>
    createTemplateWordDraft(v4.id, { ...req, contentHtml }),
  );
  assert.ok("id" in letter && letter.id);
  assert.equal(letter.title, model.title);
  assert.match(
    letter.html,
    /Madame Atelier &amp; Associés.*Courrier final.*Nous répondons au client\..*Rendez-vous.*Signature du cabinet/s,
  );
  assert.doesNotMatch(letter.html, /Mission pour|\{\{Contenu\}\}/);
  const storedLetter = act("editor", () =>
    getDraftVersion(letter.id, draftVersions(letter.id)[0].id),
  );
  assert.ok(storedLetter?.base64);
  const pkg = await JSZip.loadAsync(Buffer.from(storedLetter.base64, "base64"));
  const [header] = pkg.file(/^word\/header\d+\.xml$/);
  assert.equal(pkg.file(/^word\/header\d+\.xml$/).length, 1);
  assert.equal((await header.async("string")).match(/>Cabinet</g)?.length, 1);
  const body = await pkg.file("word/document.xml")!.async("string");
  assert.equal(body.match(/Signature du cabinet/g)?.length, 1);
  assert.equal(body.match(/Nous répondons au client/g)?.length, 1);
  const document = new DOMParser().parseFromString(body, "text/xml");
  const bullet = Array.from(document.getElementsByTagName("w:p")).find(
    (paragraph) => paragraph.textContent === "Rendez-vous",
  );
  const listId = bullet
    ?.getElementsByTagName("w:numId")[0]
    ?.getAttribute("w:val");
  assert.ok(listId, "Le paragraphe à puce doit appartenir à une liste Word.");
  const numbering = new DOMParser().parseFromString(
    await pkg.file("word/numbering.xml")!.async("string"),
    "text/xml",
  );
  assert.ok(
    Array.from(numbering.getElementsByTagName("w:num")).some(
      (entry) => entry.getAttribute("w:numId") === listId,
    ),
  );
  const temporaryLetter = await act("editor", () =>
    createTemplateWordDraft(v4.id, { ...req, contentHtml, temporary: true }),
  );
  assert.ok("base64" in temporaryLetter && temporaryLetter.base64);
  assert.equal(temporaryLetter.html, letter.html);
  for (const bad of ["<p> </p>", "<p>A\u0001B</p>", "x".repeat(1_000_001)]) {
    await assert.rejects(
      act("editor", () =>
        createTemplateWordDraft(v4.id, { ...req, contentHtml: bad }),
      ),
    );
  }
  const v5 = act("admin", () =>
    publishTemplate({
      ...model,
      previousId: v4.id,
      fields,
      sections,
      removeWordFile: true,
    }),
  );
  assert.equal(v5.wordFile, undefined);
  assert.equal(
    act("reader", () => getTemplateWordFile(v5.id)),
    undefined,
  );
  assert.deepEqual(
    act("reader", () => getTemplateWordFile(v4.id)),
    withFields.buffer,
  );

  await t.test(
    "L’indépendant importe, révise et utilise son propre modèle Word",
    async () => {
      const workspaceId = randomUUID();
      db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
        workspaceId,
        "Espace personnel",
        "individual",
      );
      const personal = <T>(fn: () => T) => act("admin", fn, workspaceId);
      assert.deepEqual(personal(teamTemplates), []);
      assert.equal(
        personal(() => getTemplateWordFile(v1.id)),
        undefined,
      );
      assert.throws(() => personal(() => publishTemplate(revision)), {
        status: 404,
      });

      const upload = await personal(() =>
        inspectTemplateUpload("Ma correspondance.docx", withFields.buffer),
      );
      const input = { ...model, title: "Ma correspondance", fields, sections };
      const first = personal(() => publishTemplate(input, upload));
      const second = personal(() =>
        publishTemplate({ ...input, previousId: first.id }),
      );
      assert.equal(first.id, v1.id);
      assert.equal(second.revision, 2);
      assert.deepEqual(personal(teamTemplates), [second, first]);
      assert.deepEqual(
        personal(() => getTemplateWordFile(second.id)),
        upload.buffer,
      );
      assert.deepEqual(
        act("admin", () => getTemplateWordFile(second.id)),
        a.buffer,
      );
      const draft = await personal(() =>
        createTemplateWordDraft(second.id, req),
      );
      assert.ok("id" in draft && draft.id);
      assert.match(draft.html, /Mission pour Atelier &amp; Associés/);
      assert.equal(personal(() => list("drafts")).length, 1);
      assert.equal(
        act("admin", () => get("drafts", draft.id)),
        undefined,
      );
    },
  );
});
