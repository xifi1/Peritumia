import test from "node:test";
import assert from "node:assert/strict";
import { workflowTemplates } from "../shared/workflows";
import { featureCatalog, type Feature } from "../src/featureCatalog";
import { examples } from "../src/demo/examples";
import { matters } from "../src/demo/data";

const features = featureCatalog.flatMap<Feature>((group) => group.features);

test("Catalogue · une démo distincte et plusieurs vues pour chaque fonctionnalité", () => {
  const ids = features.map((f) => f.id);
  assert.deepEqual(Object.keys(examples).sort(), ids.sort());
  assert.equal(new Set(features.map((f) => f.preview)).size, features.length);
  for (const { id, preview } of features) {
    assert.match(id, /^[a-z0-9-]+$/);
    assert.ok(preview.trim(), id);
    const { context, panels } = examples[id];
    assert.ok(context.trim() && panels.length >= 2, id);
    assert.equal(new Set(panels.map((p) => p.label)).size, panels.length, id);
    for (const panel of panels) {
      assert.ok(
        panel.title.trim() && panel.label.trim() && panel.note.trim(),
        id,
      );
      if (panel.kind === "table") {
        assert.ok(panel.rows.length, id);
        for (const row of panel.rows)
          assert.equal(row.length, panel.columns.length, id);
      }
      if (panel.kind === "relations") {
        const file = matters.find((m) => m.id === "brumes")!;
        for (const node of panel.nodes)
          assert.ok(file.pieces[node.proof - 1].body.includes(node.quote), id);
      }
      if (panel.source)
        assert.match(
          panel.source.url,
          /^https:\/\/www\.legifrance\.gouv\.fr\/(codes|juri)\//,
        );
    }
  }
});

test("Catalogue · les liens ouvrent une rubrique, une pièce, un travail ou un modèle existant", () => {
  for (const [key, { link }] of Object.entries(examples)) {
    if (!link) continue;
    const { href } = link;
    if (["/#installation", "/demo#echeancier", "/demo#dossiers"].includes(href))
      continue;
    assert.ok(href.startsWith("/demo#"), key);
    const [id, section, n, extra] = href.slice(6).split("/");
    assert.equal(extra, undefined, href);
    if (id === "modeles") {
      assert.ok(
        workflowTemplates.some((t) => t.id === section),
        href,
      );
      continue;
    }
    const m = matters.find((m) => m.id === id);
    assert.ok(m, href);
    if (!section || section === "chronologie") continue;
    const rows = new Map<string, unknown[]>([
      ["pieces", m.pieces],
      ["travaux", m.works],
      ["echeances", m.deadlines],
      ["client", m.requests],
      ["assistant", m.questions],
      ["analyse", m.issues],
    ]).get(section);
    assert.ok(rows, href);
    if (n) assert.ok(rows[Number(n) - 1], href);
  }
});
