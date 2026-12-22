import { createElement } from "react";
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown } from "../src/components";
import { splitPieceCitations } from "../shared/citations";
const ref = { id: "piece-1", name: "Contrat, annexe.pdf", pages: [1, 2, 3] };
test("Citations : fichier avec virgule, page existante, noms ambigus et pages inventées", () => {
  const parsed = splitPieceCitations("Voir [Contrat, annexe.pdf, p. 2].", [
    ref,
  ]);
  assert.equal(parsed[1].citation?.reference?.id, ref.id);
  assert.equal(parsed[1].citation?.page, 2);
  assert.equal(parsed[1].citation?.reason, undefined);
  assert.match(
    splitPieceCitations("[Contrat, annexe.pdf, p. 9]", [ref])[0].citation!
      .reason!,
    /page/,
  );
  assert.match(
    splitPieceCitations("[Contrat, annexe.pdf, p. 2]", [
      ref,
      { ...ref, id: "piece-2" },
    ])[0].citation!.reason!,
    /Plusieurs/,
  );
  assert.match(
    splitPieceCitations("[inconnu.pdf, p. 2]", [ref])[0].citation!.reason!,
    /ne figure pas/,
  );
});
test("Citations Markdown : boutons dans les tableaux, liens juridiques intacts, code non transformé", () => {
  const html = renderToStaticMarkup(
    createElement(Markdown, {
      text: "| Pièce |\n| --- |\n| [Contrat, annexe.pdf, p. 2] |\n\n`[Contrat, annexe.pdf, p. 1]`\n\n[Légifrance](https://www.legifrance.gouv.fr)",
      pieceReferences: [ref],
      availablePieceIds: [ref.id],
      onCitation: () => {},
    }),
  );
  assert.equal((html.match(/class="piece-citation /g) || []).length, 1);
  assert.match(html, /aria-disabled="false"/);
  assert.match(html, /<code>\[Contrat, annexe.pdf, p. 1\]<\/code>/);
  assert.match(html, /href="https:\/\/www.legifrance.gouv.fr"/);
  const missing = renderToStaticMarkup(
    createElement(Markdown, {
      text: "[Contrat, annexe.pdf, p. 2]",
      pieceReferences: [ref],
      onCitation: () => {},
    }),
  );
  assert.match(missing, /aria-disabled="true"/);
});

test("Citations de comparaison : libellé A/B et nom d’origine renvoient à la même pièce", () => {
  const labeled = {
    ...ref,
    name: `Version A (référence) — ${ref.name}`,
    originalName: ref.name,
  };
  for (const name of [ref.name, labeled.name])
    assert.equal(
      splitPieceCitations(`[${name}, p. 2]`, [labeled])[0].citation?.reference
        ?.id,
      ref.id,
    );
});

test("Renvois groupés, nom mis en forme et bloc de texte", () => {
  const sources = [
    { id: "p1", number: 2, name: "Planning.txt", pages: [1] },
    { id: "p2", number: 3, name: "Consigne.txt", pages: [2] },
  ];
  const render = (text: string) =>
    renderToStaticMarkup(
      createElement(Markdown, {
        text,
        pieceReferences: sources,
        availablePieceIds: ["p1", "p2"],
        onCitation() {},
      }),
    );
  for (const style of ["*", "**", "`"]) {
    const group =
      "[" + style + "Planning.txt" + style + ", p. 1 ; Consigne.txt, bloc 2]";
    const citations = splitPieceCitations(group, sources);
    assert.equal(citations.map(({ text }) => text).join(""), group);
    assert.deepEqual(
      citations.flatMap(({ citation }) =>
        citation ? [citation.reference?.id] : [],
      ),
      ["p1", "p2"],
    );
    const html = render(group);
    assert.equal(html.match(/aria-disabled="false"/g)?.length, 2);
    assert.match(html, /page \/ bloc 2/);
  }
  const mixed = render("[**Planning.txt**, p. 1 ; *Consigne.txt*, p. 9]");
  assert.equal(mixed.match(/aria-disabled="false"/g)?.length, 1);
  assert.equal(mixed.match(/référence indisponible/g)?.length, 1);
  assert.match(
    render("[Pièce 2 — Planning.txt, p. 1]"),
    /aria-disabled="false"/,
  );
  assert.match(
    render("[Pièce 3 — Planning.txt, p. 1]"),
    /aria-disabled="true"/,
  );
  assert.match(render("[Pièce 3 — Planning.txt, p. 1]"), /numéro de pièce/);
  assert.doesNotMatch(render("`[Planning.txt, p. 1]`"), /<button/);
  assert.doesNotMatch(
    render("[Planning.txt, p. 1](https://exemple.test/)"),
    /<button/,
  );
  assert.match(
    render("[Lien](#peritumia-citation-0) [Planning.txt, p. 1]"),
    /href="#peritumia-citation-0"/,
  );
});

test("Une plage ouvre la première page et conserve son libellé complet", () => {
  for (const range of [
    "p. 1–2",
    "p. 1 – 2 ",
    "pp. 1-2",
    "pages 1 à 2",
    "p. 1 — 2",
    "blocs 1‑2",
  ]) {
    const text = `[Contrat, annexe.pdf, ${range}]`;
    const parts = splitPieceCitations(text, [ref]);
    assert.equal(parts.length, 1);
    assert.equal(parts[0].text, text);
    assert.equal(parts[0].citation?.page, 1);
    assert.equal(parts[0].citation?.endPage, 2);
    assert.equal(parts[0].citation?.reason, undefined);
  }
  const text = "[Pièce 2 — Contrat, annexe.pdf, p. 1–3 ; Bon.txt, bloc 2]";
  const parts = splitPieceCitations(text, [
    { ...ref, number: 2, pages: [3, 1, 2] },
    { id: "piece-2", name: "Bon.txt", pages: [2] },
  ]);
  assert.equal(parts.map((part) => part.text).join(""), text);
  assert.deepEqual(
    parts.flatMap(({ citation: c }) =>
      c && !c.reason ? [[c.page, c.endPage]] : [],
    ),
    [
      [1, 3],
      [2, undefined],
    ],
  );
});

test("Aucune plage partielle, inversée, démesurée ou ambiguë n’est active", () => {
  const label = (range: string) => `[Contrat, annexe.pdf, p. ${range}]`;
  for (const range of [
    "0–1",
    "3–1",
    "1–4",
    "1–3",
    "1–9007199254740991",
    "1–99999999999999999999",
  ]) {
    const [part] = splitPieceCitations(label(range), [
      { ...ref, pages: [1, 3, 3] },
    ]);
    assert.match(part.citation?.reason ?? "", /page/i, range);
  }
  const [ambiguous] = splitPieceCitations(label("1–2"), [
    ref,
    { ...ref, id: "other" },
  ]);
  assert.match(ambiguous.citation?.reason ?? "", /Plusieurs/);
  const render = (text: string) =>
    renderToStaticMarkup(
      createElement(Markdown, {
        text,
        pieceReferences: [ref],
        availablePieceIds: [ref.id],
        onCitation() {},
      }),
    );
  const html = render("[**Contrat, annexe.pdf**, p. 1–3]");
  assert.equal(html.match(/aria-disabled="false"/g)?.length, 1);
  assert.match(html, /début de la plage 1 à 3/);
  assert.match(render(label("1–4")), /aria-disabled="true"/);
  assert.doesNotMatch(render("`" + label("1–2") + "`"), /<button/);
  assert.doesNotMatch(
    render(label("1–2") + "(https://exemple.test/)"),
    /<button/,
  );
});

test("Un nom mis en forme reste ambigu en cas d’homonymie", () => {
  const html = renderToStaticMarkup(
    createElement(Markdown, {
      text: "[**Contrat, annexe.pdf**, p. 2]",
      pieceReferences: [ref, { ...ref, id: "piece-2" }],
      availablePieceIds: [ref.id, "piece-2"],
      onCitation() {},
    }),
  );
  assert.match(html, /aria-disabled="true"/);
  assert.match(html, /Plusieurs pièces/);
});
