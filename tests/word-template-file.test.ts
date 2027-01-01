import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  PageNumber,
} from "docx";
import JSZip from "jszip";
import { DOMParser, type Document as XmlDocument } from "@xmldom/xmldom";
import {
  inspectWordTemplate,
  renderWordTemplate,
} from "../server/word-template-file";

const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const logo = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAOG9G8sAAAAASUVORK5CYII=",
  "base64",
);
const text = (value: string) => new Paragraph(value);
const table = (value: string) =>
  new Table({
    rows: [
      new TableRow({ children: [new TableCell({ children: [text(value)] })] }),
    ],
  });
async function stationery(marker = true) {
  return Packer.toBuffer(
    new Document({
      sections: [
        {
          headers: {
            default: new Header({
              children: [
                new Paragraph({
                  children: [
                    new ImageRun({
                      type: "png",
                      data: logo,
                      transformation: { width: 50, height: 25 },
                    }),
                    new TextRun("Cabinet {{Sigle}} — 15 rue Test"),
                  ],
                }),
              ],
            }),
          },
          footers: {
            default: new Footer({
              children: [
                new Paragraph({
                  children: [
                    new TextRun("Cabinet {{Sigle}} · "),
                    new TextRun({ children: [PageNumber.CURRENT] }),
                  ],
                }),
              ],
            }),
          },
          properties: { page: { margin: { left: 1250, right: 1380 } } },
          children: [
            text("Frais et mentions"),
            new Paragraph({
              children: [
                new TextRun({ text: "À {{Des", bold: true }),
                new TextRun({
                  text: "tinataire}} · Réf. {{Référence}}.",
                  italics: true,
                }),
              ],
            }),
            table("Conseil de {{Destinataire}}"),
            ...(marker ? [text("{{Contenu}}")] : []),
            text("Pour le cabinet"),
          ],
        },
      ],
    }),
  );
}
async function readPart(zip: JSZip, name: string) {
  const data = await zip.file(name)!.async("string");
  return new DOMParser().parseFromString(data, "application/xml");
}
function wordText(doc: XmlDocument) {
  return Array.from(
    doc.getElementsByTagNameNS(ns, "t"),
    (el) => el.textContent,
  ).join("");
}

test("Import et rendu d’un papier à en-tête Word du cabinet", async () => {
  const source = await stationery();
  const original = await JSZip.loadAsync(source);
  const { fields, contentMarker } = await inspectWordTemplate(source);
  assert.deepEqual(
    new Set(fields),
    new Set(["Sigle", "Destinataire", "Référence"]),
  );
  assert.equal(contentMarker, true);
  const addition = await Packer.toBuffer(
    new Document({
      sections: [
        { children: [text("Mission du dossier"), table("Prix convenu")] },
      ],
    }),
  );
  const output = await renderWordTemplate(
    source,
    new Map([
      ["Destinataire", "A & <B>"],
      ["Sigle", "ETC"],
      ["Référence", "A\nB\tC"],
    ]),
    addition,
  );
  const result = await JSZip.loadAsync(output);
  assert.deepEqual(
    Object.keys(result.files).sort(),
    Object.keys(original.files).sort(),
  );
  for (const filename of Object.keys(original.files).filter((name) =>
    /(?:\.rels|word\/styles\.xml|word\/media\/.+)$/.test(name),
  )) {
    assert.deepEqual(
      await result.file(filename)!.async("nodebuffer"),
      await original.file(filename)!.async("nodebuffer"),
      filename,
    );
  }
  const doc = await readPart(result, "word/document.xml");
  assert.equal(
    wordText(doc),
    "Frais et mentionsÀ A & <B> · Réf. ABC.Conseil de A & <B>Mission du dossierPrix convenuPour le cabinet",
  );
  assert.equal(doc.getElementsByTagNameNS(ns, "br").length, 1);
  assert.equal(doc.getElementsByTagNameNS(ns, "tab").length, 1);
  assert.equal(doc.getElementsByTagNameNS(ns, "tbl").length, 2);
  assert.equal(doc.getElementsByTagNameNS(ns, "sectPr").length, 1);
  assert.equal(
    doc.getElementsByTagNameNS(ns, "pgMar")[0].getAttributeNS(ns, "left"),
    "1250",
  );
  const header = await readPart(result, "word/header1.xml"),
    footer = await readPart(result, "word/footer1.xml");
  assert.equal(wordText(header), "Cabinet ETC — 15 rue Test");
  assert.equal(header.getElementsByTagNameNS(ns, "drawing").length, 1);
  assert.equal(wordText(footer), "Cabinet ETC · ");
  assert.match(
    footer.getElementsByTagNameNS(ns, "instrText")[0].textContent!,
    /PAGE/,
  );
});

test("Modèle DOTX, remplissage seul et insertion sans repère", async () => {
  const file = await stationery(false);
  const zip = await JSZip.loadAsync(file);
  const types = await zip.file("[Content_Types].xml")!.async("string");
  zip.file(
    "[Content_Types].xml",
    types.replace(
      "wordprocessingml.document.main",
      "wordprocessingml.template.main",
    ),
  );
  const dotx = await zip.generateAsync({ type: "nodebuffer" });
  assert.equal((await inspectWordTemplate(dotx)).contentMarker, false);
  const plain = await renderWordTemplate(
    dotx,
    new Map([["Destinataire", "{{Sigle}}"]]),
    null,
  );
  const result = await JSZip.loadAsync(plain);
  assert.ok(
    (await result.file("[Content_Types].xml")!.async("string")).includes(
      "wordprocessingml.document.main",
    ),
  );
  assert.match(
    wordText(await readPart(result, "word/document.xml")),
    /À \{\{Sigle\}\} · Réf. \[À COMPLÉTER\]/,
  );
  const more = await Packer.toBuffer(
    new Document({ sections: [{ children: [text("Ajout à la fin")] }] }),
  );
  const appended = await JSZip.loadAsync(
    await renderWordTemplate(file, new Map(), more),
  );
  const body = (
    await readPart(appended, "word/document.xml")
  ).getElementsByTagNameNS(ns, "body")[0];
  assert.equal(body.lastChild!.nodeName, "w:sectPr");
  assert.equal(body.lastChild!.previousSibling!.textContent, "Ajout à la fin");
  assert.equal(
    (
      await inspectWordTemplate(
        await renderWordTemplate(await stationery(), new Map(), null),
      )
    ).contentMarker,
    false,
  );
});

test("Validation du format, du repère de contenu et des ressources du document", async () => {
  const source = await stationery();
  await assert.rejects(inspectWordTemplate(Buffer.from("texte")), /DOCX/);
  for (const [file, replace, reason] of [
    ["word/document.xml", () => '<?xml version="1.0"?>', /DOCX/],
    [
      "word/document.xml",
      (s: string) => s.replace("</w:document>", "</w:document extra>"),
      /DOCX/,
    ],
    [
      "word/document.xml",
      (s: string) => s.replace("{{Contenu}}", "Avant {{Contenu}}"),
      /paragraphe/,
    ],
    [
      "word/document.xml",
      (s: string) => s.replace("{{Contenu}}", "{{Nom"),
      /Libellé/,
    ],
    [
      "[Content_Types].xml",
      (s: string) =>
        s.replace(
          "wordprocessingml.document.main",
          "ms-word.document.macroEnabled.main",
        ),
      /macros/,
    ],
    [
      "word/_rels/document.xml.rels",
      (s: string) =>
        s.replace(
          "</Relationships>",
          '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Id="external-logo" Target="https://cabinet.example/logo.png" TargetMode="External"/></Relationships>',
        ),
      /externes/,
    ],
  ] as const) {
    const zip = await JSZip.loadAsync(source);
    zip.file(file, replace(await zip.file(file)!.async("string")));
    await assert.rejects(
      inspectWordTemplate(await zip.generateAsync({ type: "nodebuffer" })),
      reason,
    );
  }
});

test("Une liste et un contrôle insérés gardent leurs propres identifiants Word", async () => {
  const listDoc = async (label: string, marker: boolean) => {
    const buffer = await Packer.toBuffer(
      new Document({
        sections: [
          {
            children: [
              new Paragraph({ text: label, bullet: { level: 0 } }),
              new Paragraph({ text: label + " suivant", bullet: { level: 0 } }),
              ...(marker ? [text("{{Contenu}}")] : []),
            ],
          },
        ],
      }),
    );
    const zip = await JSZip.loadAsync(buffer);
    const document = await zip.file("word/document.xml")!.async("string");
    zip.file(
      "word/document.xml",
      document.replace(
        "<w:body>",
        '<w:body><w:sdt><w:sdtPr><w:id w:val="1"/></w:sdtPr><w:sdtContent><w:p/></w:sdtContent></w:sdt>',
      ),
    );
    return zip;
  };
  const base = await listDoc("Cabinet", true);
  const originalNumbering = (
    await base.file("word/numbering.xml")!.async("string")
  ).replaceAll("●", "◆");
  base.remove("word/numbering.xml");
  base.file("word/listes-cabinet.xml", originalNumbering);
  for (const filename of [
    "word/_rels/document.xml.rels",
    "[Content_Types].xml",
  ])
    base.file(
      filename,
      (await base.file(filename)!.async("string")).replace(
        "numbering.xml",
        "listes-cabinet.xml",
      ),
    );
  const extra = await listDoc("Inséré", false);
  // An unrelated unused definition in the incoming document must stay behind.
  const extras = await extra.file("word/numbering.xml")!.async("string");
  extra.file(
    "word/numbering.xml",
    extras.replace(
      "</w:numbering>",
      '<w:num w:numId="42"><w:abstractNumId w:val="1"/></w:num></w:numbering>',
    ),
  );
  const result = await JSZip.loadAsync(
    await renderWordTemplate(
      await base.generateAsync({ type: "nodebuffer" }),
      new Map(),
      await extra.generateAsync({ type: "nodebuffer" }),
    ),
  );
  const doc = await readPart(result, "word/document.xml");
  const numbering = await readPart(result, "word/listes-cabinet.xml");
  const ids = Array.from(doc.getElementsByTagNameNS(ns, "numId"), (r) =>
    r.getAttributeNS(ns, "val"),
  );
  assert.equal(ids.length, 4);
  assert.equal(ids[0], "1");
  assert.equal(ids[0], ids[1]);
  assert.notEqual(ids[0], ids[2]);
  assert.equal(ids[2], ids[3]);
  const nums = Array.from(numbering.getElementsByTagNameNS(ns, "num"));
  const abstracts = Array.from(
    numbering.getElementsByTagNameNS(ns, "abstractNum"),
  );
  assert.equal(nums.length, 2);
  assert.equal(abstracts.length, 2);
  const bullets = nums.map((num) => {
    const key = num
      .getElementsByTagNameNS(ns, "abstractNumId")[0]
      .getAttributeNS(ns, "val");
    const abstract = abstracts.find(
      (el) => el.getAttributeNS(ns, "abstractNumId") === key,
    )!;
    return abstract
      .getElementsByTagNameNS(ns, "lvlText")[0]
      .getAttributeNS(ns, "val");
  });
  assert.deepEqual(bullets, ["◆", "●"]);
  assert.equal(result.file("word/numbering.xml"), null);
  const controls = Array.from(doc.getElementsByTagNameNS(ns, "sdtPr"), (el) =>
    el.getElementsByTagNameNS(ns, "id")[0].getAttributeNS(ns, "val"),
  );
  assert.deepEqual(controls, ["1", "2"]);
});

test("Un papier à en-tête sans listes reçoit la partie de numérotation nécessaire", async () => {
  const base = await JSZip.loadAsync(await stationery(false));
  base.remove("word/numbering.xml");
  for (const [filename, re] of [
    [
      "word/_rels/document.xml.rels",
      /<Relationship\s[^>]*\bTarget="numbering\.xml"[^>]*\/>/,
    ],
    [
      "[Content_Types].xml",
      /<Override\s[^>]*\bPartName="\/word\/numbering\.xml"[^>]*\/>/,
    ],
  ] as const) {
    base.file(
      filename,
      (await base.file(filename)!.async("string")).replace(re, ""),
    );
  }
  const content = await Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: "Documents attendus", bullet: { level: 0 } }),
          ],
        },
      ],
    }),
  );
  const result = await JSZip.loadAsync(
    await renderWordTemplate(
      await base.generateAsync({ type: "nodebuffer" }),
      new Map(),
      content,
    ),
  );
  assert.ok(result.file("word/numbering.xml"));
  const relationships = (await readPart(result, "word/_rels/document.xml.rels"))
    .documentElement;
  assert.ok(relationships);
  const links = Array.from(relationships.getElementsByTagName("Relationship"));
  assert.equal(
    links.filter((rel) => rel.getAttribute("Type")?.endsWith("/numbering"))
      .length,
    1,
  );
  assert.equal(
    new Set(links.map((rel) => rel.getAttribute("Id"))).size,
    links.length,
  );
  const types = (await readPart(result, "[Content_Types].xml")).documentElement;
  assert.ok(types);
  assert.equal(
    Array.from(types.getElementsByTagName("Override")).filter(
      (o) => o.getAttribute("PartName") === "/word/numbering.xml",
    ).length,
    1,
  );
});
