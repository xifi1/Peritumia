import { test } from "node:test";
import assert from "node:assert/strict";
import { contextualRanker, suggestedTerms } from "../shared/context-search";
import { caseCitation } from "../shared/case-citation";
import { officialCitation, officialLink } from "../shared/official-sources";
import { markdownHtml } from "../src/markdown";
import { searchOfficial } from "../server/official-sources";

test("Le repérage se fait par situation et conserve la fenêtre source, même entre deux blocs", () => {
  const rank = contextualRanker("Il refuse de me payer malgré les relances");
  const body =
    "Texte sans rapport. ".repeat(120) +
    "Une mise en demeure à propos des factures échues.";
  const match = rank(body);
  assert.deepEqual(match?.signals, [
    "Recouvrement de créance",
    "Mise en demeure",
  ]);
  assert.match(match!.excerpt, /factures échues/);
  assert.equal(rank("Le règlement a été reçu dans les délais."), undefined);
  assert.equal(
    contextualRanker("Le propriétaire ne répare pas la fuite")(
      "Obligation de délivrer un logement décent.",
    )?.signals[0],
    "Décence du logement",
  );
  assert.ok(
    contextualRanker("Mon employeur refuse de payer les heures en plus")(
      "Calcul des heures supplémentaires.",
    ),
  );
  assert.ok(
    contextualRanker("Le client a un problème après l’achat")(
      "La garantie des vices cachés est invoquée.",
    ),
  );
  assert.equal(
    suggestedTerms("Client Boréal · RG 26/82491 · impayé de 200 €"),
    "Recouvrement de créance",
  );
  assert.equal(
    suggestedTerms("Client Boréal · mail@client.example · 06 00 00 00 00"),
    "",
  );
});

test("Le passage retenu est lié à une décision de production et à sa portée relue", () => {
  const id = "0123456789abcdef01234567";
  const decision = {
    environment: "production" as const,
    id,
    title: "Décision fictive",
    url: "https://www.courdecassation.fr/decision/" + id,
    number: "00-00.000",
    date: "2026-02-01",
    solution: "Rejet",
    text: "Motif fictif de la juridiction.",
  };
  const form = {
    source: id,
    excerpt: "Motif fictif",
    position: "Nuance le passage",
    note: "Faits différents.",
  };
  assert.match(
    caseCitation(decision, form)!,
    /Motif fictif[\s\S]*Nuance le passage[\s\S]*courdecassation.fr/,
  );
  assert.equal(
    caseCitation({ ...decision, environment: "sandbox" }, form),
    undefined,
  );
  assert.equal(
    caseCitation({ ...decision, url: "https://autre.example" }, form),
    undefined,
  );
  for (const item of [
    { source: "autre" },
    { excerpt: "Motif erroné" },
    { note: " " },
    { position: "" },
  ])
    assert.equal(caseCitation(decision, { ...form, ...item }), undefined);
});

const html = (text: string) =>
  new Response(text, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
const redirect = (location: string) =>
  new Response(null, { status: 303, headers: { location } });
const bulletin =
  "https://bofip.impots.gouv.fr/bofip/99999-PGP.html/identifiant=BOI-EXEMPLE-10-20260101";

test("BOFiP · version datée, contenu inerte et citation liée au bulletin demandé", async () => {
  const query = {
    collection: "bofip",
    query: "boi-exemple-10",
    reviewed: true,
  };
  const article =
    '<div id="dateDebutPub">01/01/2026</div><article data-legalid="BOI-EXEMPLE-10"><h1>Notice fictive</h1><input id="zonePermalien" value="' +
    bulletin +
    '"><div class="field--name-body"><p>Texte public **en exemple**. &lt;img src=x&gt;</p></div></article>';
  const requests: string[] = [];
  const result = await searchOfficial(query, async (url, init) => {
    requests.push(String(url));
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "manual");
    return requests.length === 1 ? redirect(bulletin) : html(article);
  });
  assert.deepEqual(requests, [
    "https://bofip.impots.gouv.fr/doctrine/BOI-EXEMPLE-10",
    bulletin,
  ]);
  const source = result.records[0];
  assert.equal(source.url, bulletin);
  assert.equal(source.date, "01/01/2026");
  assert.equal(officialCitation(result, source, "Texte absent"), undefined);
  const output = markdownHtml(officialCitation(result, source, source.text!)!);
  assert.ok(output.includes(bulletin));
  assert.ok(output.includes("**en exemple**"));
  assert.doesNotMatch(output, /<img|<strong>/);
  await assert.rejects(
    searchOfficial({ ...query, query: "BOI-AUTRE" }, async () => html(article)),
  );
});

test("EUR-Lex · requête française CELLAR, redirection vérifiée et lien CELEX", async () => {
  const requests: string[] = [];
  const request = { collection: "eurlex", query: "32026R9999", reviewed: true };
  const result = await searchOfficial(request, async (url, init) => {
    requests.push(String(url));
    assert.equal(new Headers(init?.headers).get("accept-language"), "fra");
    if (requests.length === 1)
      return redirect(
        "http://publications.europa.eu/resource/cellar/00000000-0000-0000-0000-000000000000.0002.03/DOC_1",
      );
    return html(
      '<div class="eli-container"><div class="eli-main-title"><p>Règlement fictif</p></div><p>Article témoin.</p></div>',
    );
  });
  assert.ok(
    requests.every((url) => url.startsWith("https://publications.europa.eu/")),
  );
  assert.equal(
    result.records[0].url,
    "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32026R9999",
  );
  assert.ok(result.records[0].text?.includes("Article témoin."));
  for (const target of [
    "https://example.test/",
    "https://publications.europa.eu/autre",
    "http://127.0.0.1/",
  ])
    await assert.rejects(
      searchOfficial(request, async () => redirect(target)),
      /portail officiel/,
    );
});

test("AMF · distinguer un portail indisponible ou saturé d’une page non reconnue", async () => {
  for (const [status, code, message] of [
    [503, 503, /AMF.*temporairement indisponible/],
    [500, 503, /AMF.*temporairement indisponible/],
    [429, 429, /AMF.*limite/],
    [200, 502, /format inattendu/],
  ] as const) {
    const body = "Diagnostic interne du portail";
    await assert.rejects(
      searchOfficial(
        { collection: "amf", query: "Placements collectifs", reviewed: true },
        async () =>
          new Response(body, {
            status,
            headers: { "Content-Type": "text/html" },
          }),
      ),
      (error: Error & { status: number }) => {
        assert.equal(error.status, code);
        assert.match(error.message, message);
        assert.ok(!error.message.includes(body));
        return true;
      },
    );
  }
});

test("CNIL et AMF · seules les notices de l’autorité demandée sont reprises", async () => {
  const cnil = await searchOfficial(
    { collection: "cnil", query: "données & exemple", reviewed: true },
    async (url) => {
      assert.equal(
        new URL(String(url)).searchParams.get("search"),
        "données & exemple",
      );
      return html(
        '<div class="views-row"><h3><a href="/fr/publication-fictive">Titre fictif</a></h3><p class="date">2 janvier 2026</p><p class="introduction">Notice.</p></div><div class="views-row"><h3><a href="https://tiers.example/">Autre</a></h3></div>',
      );
    },
  );
  assert.equal(cnil.records.length, 1);
  assert.equal(cnil.records[0].snippet, "Notice.");
  assert.equal(
    cnil.records[0].url,
    "https://www.cnil.fr/fr/publication-fictive",
  );
  assert.equal(
    officialLink("cnil", "https://user@www.cnil.fr/fr/a"),
    undefined,
  );
  const amf = await searchOfficial(
    { collection: "amf", query: "produits", reviewed: true },
    async (url) => {
      assert.equal(new URL(String(url)).searchParams.get("key"), "produits");
      return html(
        '<table><tr role="listitem"><td><div class="date">01/01/2026</div></td><td><a href="/fr/exemple" class="event-click-search-result-atinternet test" title="Notice de test"><strong>Exemple</strong></a></td></tr></table>',
      );
    },
  );
  assert.equal(amf.records[0].snippet, "Notice de test");
  assert.equal(amf.records[0].url, "https://www.amf-france.org/fr/exemple");
  assert.equal(amf.records[0].text, undefined);
});

test("Sans relecture ou référence recevable, aucune requête publique", async () => {
  let calls = 0;
  for (const body of [
    { collection: "cnil", query: "données" },
    { collection: "amf", query: "données", reviewed: false },
    { collection: "amf", query: "données", reviewed: true, matterId: "fictif" },
    { collection: "eurlex", query: "https://example.test", reviewed: true },
    { collection: "bofip", query: "BOI-EXEMPLE/..", reviewed: true },
  ])
    await assert.rejects(
      searchOfficial(body, async () => {
        calls++;
        return html("");
      }),
    );
  assert.equal(calls, 0);
  await assert.rejects(
    searchOfficial(
      { collection: "cnil", query: "données", reviewed: true },
      async () => html("Page indisponible"),
    ),
    /portail officiel/,
  );
});
