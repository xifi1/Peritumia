import test from "node:test";
import assert from "node:assert/strict";
import { workflowTemplates } from "../shared/workflows";
import { fillClause } from "../shared/clauses";
import { featureCatalog, type Feature } from "../src/featureCatalog";
import { examples } from "../src/demo/examples";
import { matters } from "../src/demo/data";

const features = featureCatalog.flatMap<Feature>((group) => group.features);
const officialSources = [
  /^https:\/\/www\.legifrance\.gouv\.fr\/(?:(?:codes|loda)\/article_lc\/LEGIARTI\d+|codes\/id\/LEGISCTA\d+\/?|juri\/id\/JURITEXT\d+)$/,
  /^https:\/\/eur-lex\.europa\.eu\/legal-content\/FR\/TXT\/\?uri=CELEX:32016R0679#art_\d+$/,
  /^https:\/\/www\.cnil\.fr\/fr\/[a-z0-9/-]+$/,
  /^https:\/\/cnb\.avocat\.fr\/medias\/rinconsolide-[a-z0-9.-]+\.pdf#page=\d+$/,
  /^https:\/\/data\.inpi\.fr\/faq$/,
];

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
      if (panel.source) {
        const { label, url } = panel.source;
        assert.ok(
          label.trim() && officialSources.some((pattern) => pattern.test(url)),
          id + " · " + url,
        );
      }
    }
  }
});

test("Catalogue · les projets, les pièces et les calculs concordent avec le cabinet fictif", () => {
  const rivage = matters.find((m) => m.id === "rivage")!;
  const brumes = matters.find((m) => m.id === "brumes")!;
  const amount = (text: string) =>
    Number(text.match(/(\d[\d ]*) euros/)![1].replaceAll(" ", ""));
  const { left, right, title } = rivage.issues[3];
  const drop =
    Math.round(
      (100 * (amount(left.quote) - amount(right.quote))) / amount(left.quote),
    ) + " %";
  assert.ok(title.includes(drop));
  assert.ok(examples.contrats.panels[1].note.includes(drop));

  const visa = examples.visa.panels[1];
  assert.equal(visa.kind, "document");
  const demand = visa.paragraphs[0].replaceAll("*", "");
  assert.ok(brumes.works[2].body.includes(demand));
  assert.doesNotMatch(demand, /du 16 au 20 novembre/);
  assert.ok(brumes.works[2].body.includes("conclusions du 8 décembre"));

  const clause = examples.clausier.panels[1];
  const assembly = examples.assemblage.panels[2];
  assert.equal(clause.kind, "clause");
  assert.equal(assembly.kind, "document");
  assert.ok(
    assembly.paragraphs.some((p) =>
      p.includes(fillClause(clause.template, new Map(clause.fields))),
    ),
  );
});

test("Catalogue · la demande de pièces, la restitution et le référé probatoire renvoient à leurs propres sources", () => {
  const [, communication, restitution] = examples.jurisprudence.panels;
  assert.ok(communication.source?.url.endsWith("JURITEXT000053430199"));
  assert.ok(restitution.source?.url.endsWith("JURITEXT000053430203"));
  assert.equal(
    examples.relecture.panels[1].source?.url,
    communication.source?.url,
  );
  assert.equal(
    examples.references.panels[1].source?.url,
    restitution.source?.url,
  );
  assert.match(examples.references.panels[0].title, /erronée/);
  assert.ok(
    examples.judilibre.panels[1].source?.url.endsWith("JURITEXT000048283868"),
  );
  assert.ok(
    examples.openlegi.panels[1].source?.url.endsWith("LEGIARTI000051869339"),
  );
  assert.ok(
    examples.openlegi.panels[2].source?.url.endsWith("LEGIARTI000006410261"),
  );
  assert.ok(
    examples.synthese.panels[1].source?.url.endsWith("LEGIARTI000006443552"),
  );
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
