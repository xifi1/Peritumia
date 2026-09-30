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
