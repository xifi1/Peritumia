import { test } from "node:test";
import assert from "node:assert/strict";
import { markdownHtml } from "../src/markdown";

test("L’insertion Markdown dans Word conserve la légende et omet la référence à l’image distante", () => {
  const html = markdownHtml(
    "![Plan de la salle](https://illustration.example.test/plan.png)",
  );
  assert.match(html, /Plan de la salle/);
  assert.doesNotMatch(html, /<img|https:/);
});
