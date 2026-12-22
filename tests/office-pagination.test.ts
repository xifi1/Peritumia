import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import JSZip from "jszip";
import { markdownForWord } from "../src/markdown";

test("Word : chaque libellé reste avec le premier élément, sans enchaîner les puces du dire", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-pagination-"));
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
  const { html } = markdownForWord(
    [
      "Le chiffrage reste à vérifier.",
      "",
      "Pièces citées :",
      "- [Expertise-LIN.pdf, p. 1]",
      "- [Expertise-LIN.pdf, p. 2]",
      "",
      "Annexe effectivement jointe au présent dire :",
      "- Devis-LIN.pdf",
      "",
      "**Copies prévues :**",
      "1. [À COMPLÉTER]",
      "",
      "Observation :",
      "",
      "Le document est un projet.",
    ].join("\n"),
    [{ id: "p1", name: "Expertise-LIN.pdf", pages: [1, 2] }],
    ["p1"],
  );
  const docx = await JSZip.loadAsync(await htmlToWord(html));
  const xml = await docx.file("word/document.xml")!.async("string");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const paragraphs = Array.from(doc.getElementsByTagName("w:p"));
  assert.equal(paragraphs.length, 10);
  const linked = paragraphs.filter(
    (p) => p.getElementsByTagName("w:keepNext").length,
  );
  assert.deepEqual(
    linked.map((p) => p.textContent),
    [
      "Pièces citées :",
      "Annexe effectivement jointe au présent dire :",
      "Copies prévues :",
    ],
  );
  assert.equal(doc.getElementsByTagName("w:numPr").length, 3);
  assert.equal(paragraphs[5].textContent, "Devis-LIN.pdf");
});
