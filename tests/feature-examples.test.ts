import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { workflowTemplates } from "../shared/workflows";
import { fillClause } from "../shared/clauses";
import { featureCatalog, type Feature } from "../src/featureCatalog";
import { examples } from "../src/demo/examples";
import { matters } from "../src/demo/data";
import { journeys } from "../src/demo/journeys";
import {
  rivage,
  findExhibits,
  instruments,
  publications,
  quote,
  verriere,
} from "../src/demo/journeyData";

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

test("Catalogue · les références de la revue correspondent à chaque fiche et publication", () => {
  const review = readFileSync(
    new URL("../docs/legal/revue-exemples.md", import.meta.url),
    "utf8",
  );
  const rows = review.split("\n").filter((line) => line.includes("<br>`"));
  assert.equal(rows.length, features.length);
  const all = new Set<string>();
  let views = 0;
  for (const { id } of features) {
    const { panels } = examples[id];
    views += panels.length;
    const row = rows.find((line) => line.includes("<br>`" + id + "` | "));
    assert.ok(row, id);
    assert.equal(Number(row.split(" | ")[1]), panels.length, id);
    const expected = new Set(
      panels.flatMap(({ source }) => (source ? [source.url] : [])),
    );
    for (const url of expected) all.add(url);
    const documented = new Set(
      [...row.matchAll(/\]\((https:\/\/[^)]+)\)/g)].map((match) => match[1]),
    );
    assert.deepEqual(documented, expected, id);
  }
  assert.ok(
    review.includes(
      `${features.length} fonctionnalités · ${views} vues · ${all.size} références officielles distinctes`,
    ),
  );
  for (const { url, reference } of publications) {
    assert.ok(review.includes(reference + "](" + url + ")"), reference);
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

test("Catalogue · chacun des onze parcours propose un choix et un résultat distinct", () => {
  const slugs = journeys.map(({ slug }) => slug);
  assert.equal(new Set(slugs).size, 11);
  for (const { slug, matter } of journeys) {
    const example = examples[slug];
    const choice = example.panels.find((panel) => panel.kind === "choice");
    assert.ok(choice, slug);
    assert.ok(choice.question.trim() && choice.options.length >= 2, slug);
    for (const column of [0, 1]) {
      const values: string[] = choice.options.map((option) =>
        option[column].trim(),
      );
      assert.ok(values.every(Boolean), slug);
      assert.equal(new Set(values).size, values.length, slug);
    }
    if (example.link)
      assert.ok(example.link.href.startsWith("/demo#" + matter + "/"), slug);
  }
});

test("Catalogue · la recherche locale, les sources et les règlements concordent avec le cabinet", () => {
  const [query, excerpts] = examples["recherche-locale"].panels;
  assert.equal(excerpts.kind, "compare");
  const phrase = query.title.slice(2, -2);
  assert.equal(findExhibits(phrase, false, rivage.id).length, 0);
  const hits = findExhibits(phrase, true, rivage.id);
  for (const [label, text] of [excerpts.left, excerpts.right]) {
    const number = Number(label.match(/n° (\d+)/)![1]);
    assert.ok(hits.some(({ index }) => index + 1 === number));
    assert.ok(
      rivage.pieces[number - 1].body.includes(text.replaceAll("*", "")),
    );
  }
  const [billing] = examples.prefacturation.panels;
  assert.equal(billing.kind, "choice");
  assert.match(billing.options[0][1], /210 € à régler/);
  assert.match(billing.options[1][1], /90 € à régler/);
  assert.match(billing.options[2][1], /90 € à régler/);
  assert.equal(
    examples["jurisprudence-word"].panels[1].source?.url,
    examples.jurisprudence.panels[1].source?.url,
  );
  assert.match(
    examples.publications.panels[1].source!.url,
    /32016R0679#art_28$/,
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

test("Catalogue · les deux extraits cités conservent leur portée et leurs limites", () => {
  const [selection, scope] = examples["jurisprudence-word"].panels;
  assert.equal(selection.kind, "compare");
  assert.ok(
    verriere.works[0].body.includes(
      selection.left[1].replaceAll("*", "").replace(" […]", ""),
    ),
  );
  assert.equal(scope.kind, "choice");
  assert.match(scope.title, /24-14\.982 · § 9/);
  assert.ok(scope.note.includes(quote));
  assert.match(scope.options[0][1], /5 novembre 2014/);
  assert.match(scope.options[1][1], /ne tranche pas/);

  const [, citation] = examples.publications.panels;
  assert.equal(citation.kind, "fields");
  const [rgpd] = publications;
  assert.equal(citation.source?.url, rgpd.url);
  assert.match(citation.rows[0][1], /Article 28, § 3, g\)/);
  assert.equal(citation.rows[1][1], "« " + rgpd.text + " […] »");
  assert.match(citation.note, /destruction des copies/);
  assert.match(citation.note, /conservation imposée/);
});

test("Catalogue · une simulation ne confère ni pouvoir ni valeur probante automatique", () => {
  const [mandate, proof] = examples["signature-simple"].panels;
  assert.equal(mandate.kind, "document");
  assert.match(
    mandate.paragraphs[1],
    /ni à reconnaître une dette ni à transiger/,
  );
  assert.ok(mandate.source?.url.endsWith("LEGIARTI000047776446"));
  const proposal = examples.negociation.panels[2]!;
  assert.equal(proposal.source?.url, mandate.source?.url);
  assert.match(proposal.note, /autorisation spéciale écrite/);
  assert.ok(proof.source?.url.endsWith("LEGIARTI000035678046"));
  assert.match(proof.note, /ne bénéficie pas de la présomption/);
  assert.match(
    proof.note,
    /ne suffit pas à écarter une signature comme preuve/,
  );
  assert.match(proof.note, /aucune signature/);
});

test("Catalogue · l’avenant fictif dépend de la date de notification et la préfacturation reste interne", () => {
  const [, comparison] = examples.comparaison.panels;
  assert.equal(comparison.kind, "choice");
  assert.ok(comparison.source?.url.endsWith("LEGIARTI000032041314"));
  for (const [i, date] of ["15 juin 2027", "15 juillet 2027"].entries()) {
    const [label, result]: [string, string] = comparison.options[i];
    assert.ok(label.includes(date));
    assert.ok(result.includes(instruments[i].reason));
    assert.ok(result.includes(instruments[i].period));
  }
  const [preview, reconciliation] = examples.prefacturation.panels;
  assert.ok(preview.source?.url.endsWith("LEGIARTI000047776360"));
  assert.match(preview.note, /relevé interne/);
  assert.ok(reconciliation.source?.url.endsWith("LEGIARTI000047776364"));
  assert.match(reconciliation.note, /compte détaillé/);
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
