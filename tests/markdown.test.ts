import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { markdownForWord, markdownHtml } from "../src/markdown";

test("L’insertion Markdown dans Word conserve la légende et omet la référence à l’image distante", () => {
  const html = markdownHtml(
    "![Plan de la salle](https://illustration.example.test/plan.png)",
  );
  assert.match(html, /Plan de la salle/);
  assert.doesNotMatch(html, /<img|https:/);
});

test("Le transfert vers Word signale les renvois indisponibles et garde les exemples inertes", () => {
  const text =
    "Voir [**Bon.md**, bloc 1 ; Note.txt, p. 5], puis [Retirée.pdf, p. 1].\n\n`[Exemple.txt, p. 1]`";
  const { html, unavailable } = markdownForWord(
    text,
    [
      { id: "p1", name: "Bon.md", pages: [1] },
      { id: "p2", name: "Note.txt", pages: [1] },
      { id: "p3", name: "Retirée.pdf", pages: [1] },
    ],
    ["p1", "p2"],
  );
  assert.deepEqual(unavailable, ["Note.txt, p. 5", "[Retirée.pdf, p. 1]"]);
  assert.match(
    html,
    /Bon.md, bloc 1 ; Note.txt, p\. 5 \(référence indisponible\)/,
  );
  assert.match(html, /<code>\[Exemple.txt, p. 1\]<\/code>/);
  assert.doesNotMatch(html, /<a |<button/);
});

test("Word conserve une plage complète et signale une page intermédiaire manquante", () => {
  const text = "[État.pdf, p. 1–3]";
  const refs = [{ id: "p", name: "État.pdf", pages: [1, 2, 3] }];
  const result = markdownForWord(text, refs, ["p"]);
  assert.deepEqual(result.unavailable, []);
  assert.equal(result.html, "<p>" + text + "</p>");
  for (const result of [
    markdownForWord(text, refs, []),
    markdownForWord(text, [{ ...refs[0], pages: [1, 3] }], ["p"]),
  ]) {
    assert.deepEqual(result.unavailable, [text]);
    assert.equal(result.html, "<p>" + text + " (référence indisponible)</p>");
  }
});

test("Le DOCX de la chronologie contient sept lignes, trois colonnes et les réserves du rédacteur", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-markdown-"));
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
  const text = [
    "| Date | Événement | Source |",
    "|---|---|---|",
    ...Array.from(
      { length: 6 },
      (_, index) => "| 0" + (index + 1) + "/12 | Départ | [Bon.md, bloc 1] |",
    ),
    "",
    "- Extrait très incomplet",
    "- [Bon.md, bloc 9]",
    "",
    "![Légende](https://illustration.example.test/plan.png)",
  ].join("\n");
  const { html, unavailable } = markdownForWord(
    text,
    [{ id: "p1", name: "Bon.md", pages: [1] }],
    ["p1"],
  );
  assert.deepEqual(unavailable, ["[Bon.md, bloc 9]"]);
  assert.match(html, /<table>/);
  assert.match(html, /<ul>/);
  assert.doesNotMatch(html, /<img|https:/);
  const docx = await JSZip.loadAsync(await htmlToWord(html));
  const xml = await docx.file("word/document.xml")!.async("string");
  assert.equal(xml.match(/<w:tbl>/g)?.length, 1);
  assert.equal(xml.match(/<w:tr>/g)?.length, 7);
  assert.equal(xml.match(/<w:tc>/g)?.length, 21);
  assert.match(xml, /<w:tblHeader/);
  assert.match(xml, /Événement/);
  assert.match(xml, /Extrait très incomplet/);
  assert.match(xml, /référence indisponible/);
  assert.equal(xml.match(/Bon.md, bloc 1/g)?.length, 6);
  assert.doesNotMatch(xml, /\||https:\/\/illustration/);
});
