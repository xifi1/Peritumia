import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runWithAccess, type Access } from "../server/access";
import {
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import JSZip from "jszip";
import { renderClientLetterhead } from "../server/word-template-file";

test("Le papier à en-tête d’un courrier client conserve les marques du cabinet et exclut le corps, ses images et ses métadonnées", async () => {
  const logo = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAOG9G8sAAAAASUVORK5CYII=",
    "base64",
  );
  const source = await Packer.toBuffer(
    new Document({
      creator: "Identité privée de l’ancien rédacteur",
      sections: [
        {
          headers: {
            default: new Header({
              children: [
                new Paragraph({
                  children: [
                    new ImageRun({
                      data: logo,
                      type: "png",
                      transformation: { width: 24, height: 24 },
                    }),
                    new TextRun("Cabinet {{Sigle}}"),
                  ],
                }),
              ],
            }),
          },
          footers: {
            default: new Footer({
              children: [new Paragraph("Adresse du cabinet")],
            }),
          },
          children: [
            new Paragraph("Secret sur l’ancien dossier {{Partie}}"),
            new Paragraph({
              children: [
                new ImageRun({
                  data: Buffer.from("image-corps-confidentielle"),
                  type: "png",
                  transformation: { width: 24, height: 24 },
                }),
              ],
            }),
          ],
        },
      ],
    }),
  );
  const content = await Packer.toBuffer(
    new Document({ sections: [{ children: [new Paragraph("Point validé")] }] }),
  );
  await assert.rejects(
    renderClientLetterhead(source, new Map(), content),
    /Sigle/,
  );
  const bytes = await renderClientLetterhead(
    source,
    new Map([["Sigle", "Aulnes"]]),
    content,
  );
  const archive = await JSZip.loadAsync(bytes);
  assert.match(
    await archive.file("word/document.xml")!.async("string"),
    /Point validé/,
  );
  assert.match(
    await archive.file(/word\/client-header-\d+\.xml$/)[0].async("string"),
    /Cabinet Aulnes/,
  );
  assert.match(
    await archive.file(/word\/client-footer-\d+\.xml$/)[0].async("string"),
    /Adresse du cabinet/,
  );
  assert.deepEqual(
    await archive.file(/client-logo-.*\.png$/)[0].async("nodebuffer"),
    logo,
  );
  for (const entry of Object.values(archive.files).filter((f) => !f.dir))
    assert.doesNotMatch(
      await entry.async("string"),
      /ancien dossier|ancien rédacteur|image-corps-confidentielle/,
    );
});

test("La dernière section du papier hérite des en-têtes et pieds de page actifs des sections précédentes", async () => {
  const header = (text: string) =>
    new Header({ children: [new Paragraph(text)] });
  const source = await Packer.toBuffer(
    new Document({
      sections: [
        {
          headers: {
            default: header("Ancienne identité {{Obsolète}}"),
            first: header("Ancienne première page"),
          },
          footers: {
            default: new Footer({
              children: [new Paragraph("Adresse héritée")],
            }),
          },
          properties: { titlePage: true },
          children: [new Paragraph("Première section")],
        },
        {
          headers: { default: header("Cabinet {{Sigle}}") },
          children: [new Paragraph("Deuxième section")],
        },
        {
          properties: { page: { margin: { left: 1717 } } },
          children: [new Paragraph("Dernière section")],
        },
      ],
    }),
  );
  const content = await Packer.toBuffer(
    new Document({
      sections: [{ children: [new Paragraph("Courrier au client")] }],
    }),
  );
  const archive = await JSZip.loadAsync(
    await renderClientLetterhead(
      source,
      new Map([["Sigle", "Aulnes"]]),
      content,
    ),
  );
  const doc = await archive.file("word/document.xml")!.async("string");
  assert.match(doc, /w:headerReference/);
  assert.match(doc, /w:footerReference/);
  assert.match(doc, /w:left="1717"/);
  const headers = archive.file(/word\/client-header-\d+\.xml$/);
  const footers = archive.file(/word\/client-footer-\d+\.xml$/);
  assert.equal(headers.length, 1);
  assert.equal(footers.length, 1);
  assert.match(await headers[0].async("string"), /Cabinet Aulnes/);
  assert.match(await footers[0].async("string"), /Adresse héritée/);
  for (const entry of Object.values(archive.files).filter((f) => !f.dir))
    assert.doesNotMatch(
      await entry.async("string"),
      /Ancienne identité|Ancienne première page|Obsolète/,
    );
});

test("Collecte et correspondance : reprises idempotentes, exclusion des notes internes, versions et accès", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-client-"));
  process.env.DATA_DIR = dir;
  await import("../server/auth");
  const store = await import("../server/store");
  const {
    clientFollowup,
    saveRequest,
    applyRequestTemplate,
    prepareClientLetter,
  } = await import("../server/client-followup");
  const { saveMatterNote } = await import("../server/matter-notes");
  const { publishTemplate } = await import("../server/team-templates");
  t.after(() => {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const ws = randomUUID(),
    matter = randomUUID(),
    second = randomUUID();
  store.db
    .prepare("INSERT INTO workspaces VALUES(?,?,?)")
    .run(ws, "Cabinet", "team");
  const access: Access = {
    userId: "a",
    workspaceId: ws,
    sessionId: "x",
    validate: () => true,
    role: "admin",
  };
  const run = <T>(access: Access, work: () => T) => runWithAccess(access, work);
  run(access, () => {
    for (const id of [matter, second])
      store.put("matters", {
        id,
        reference: "DOS-42",
        visibility: "team",
      } as any);
    const model = publishTemplate({
      family: randomUUID(),
      baseId: "assignation",
      title: "Correspondance",
      fields: [{ id: "f", label: "Nom", placeholder: "" }],
      sections: [{ title: "Titre", instruction: "Consigne interne" }],
      expectedPieces: ["A", "B", "C", "D", "E"],
    });
    const result = applyRequestTemplate(matter, model.id);
    assert.equal(result.length, 5);
    for (const r of result.slice(0, 3))
      saveRequest(matter, { ...r, expected: r.revision, received: true });
    const list = applyRequestTemplate(matter, model.id);
    assert.equal(list.filter((r) => r.received).length, 3);
    const fact = saveMatterNote(matter, {
      id: randomUUID(),
      expected: 0,
      content: {
        kind: "fact",
        status: "Allégué",
        text: "Action réalisée",
        date: "2026-04-04",
        source: null,
      },
    });
    const internal = saveMatterNote(matter, {
      id: randomUUID(),
      expected: 0,
      content: {
        kind: "check",
        category: "Question ouverte",
        text: "Stratégie confidentielle",
        resolved: false,
        source: null,
      },
    });
    const data = clientFollowup(matter);
    assert.equal(data.facts.length, 1);
    const selection = {
      kind: "update",
      recipient: "Client fictif",
      facts: [{ id: fact.id, revision: 1 }],
      requests: list.filter((r) => !r.received),
      actions: "Démarche",
      next: "Étape confirmée",
      expectedAction: "Signer",
    };
    const letter = prepareClientLetter(matter, selection);
    assert.match(letter, /Fait allégué — Action réalisée/);
    assert.match(letter, /• D\n• E/);
    assert.doesNotMatch(
      letter,
      /• [ABC]\b|Stratégie confidentielle|Consigne interne/,
    );
    assert.throws(
      () => prepareClientLetter(matter, { ...selection, facts: [internal] }),
      { status: 409 },
    );
    assert.throws(() => prepareClientLetter(second, selection), {
      status: 409,
    });
    assert.throws(
      () => saveRequest(matter, { ...result[0], expected: 1, label: "Autre" }),
      { status: 409 },
    );
    saveRequest(matter, { ...list[4], expected: 1, received: true });
    assert.throws(() => prepareClientLetter(matter, selection), {
      status: 409,
    });
    run({ ...access, role: "reader" }, () => {
      assert.equal(clientFollowup(matter).requests.length, 5);
      assert.throws(() => applyRequestTemplate(matter, model.id), {
        status: 403,
      });
      assert.throws(() => prepareClientLetter(matter, selection), {
        status: 403,
      });
    });
    run({ ...access, workspaceId: randomUUID() }, () =>
      assert.throws(() => clientFollowup(matter), { status: 404 }),
    );
    store.deleteMatter(matter);
    assert.equal(
      store.db.prepare("SELECT COUNT(*) AS n FROM client_piece_requests").get()
        ?.n,
      0,
    );
  });
});
