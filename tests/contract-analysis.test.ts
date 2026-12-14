import { test } from "node:test";
import assert from "node:assert/strict";
import { findTerms, compareTerms, proposal } from "../shared/contract-analysis";
import { exampleRule } from "../shared/document-review";

const rule = { ...exampleRule, id: "notice" };
const scan = (text: string) => findTerms(rule, "signed", [{ number: 1, text }]);
const doc = (id: string, text: string) => ({
  document: {
    id,
    name: id,
    pages: 1,
    date: id === "signed" ? null : "2025-02-01",
  },
  pages: [{ number: 1, text }],
});
test("Les règles Word conservent le contexte et distinguent jours, mois et ambiguïtés", () => {
  const text =
    "Autre clause.  Préavis de trois mois. Préavis de 6 mois.\r\nPréavis de 90 jours.";
  const { hits } = scan(text);
  assert.deepEqual(
    hits.map((h) => h.position),
    ["preferred", "fallback", "exception"],
  );
  for (const { source: s } of hits)
    assert.equal(text.slice(s.offset, s.offset + s.quote.length), s.quote);
  assert.equal(proposal(hits[2], "3 mois"), "Préavis de 3 mois.");
  for (const sentence of [
    "Préavis de trois mois ou de six mois.",
    "Préavis de 3 mois minimum.",
    "Préavis de 3 mois sauf exception.",
    "Le délai de prévenance est adapté.",
  ]) {
    const [hit] = scan(sentence).hits;
    assert.equal(hit.position, "unknown");
    assert.equal(proposal(hit, "6 mois"), undefined);
  }
  assert.equal(scan("Sans autre contrepréavis.").hits.length, 0);
  assert.equal(scan("Le préavis est de trente et un jours.").hits[0].value, "");
  assert.equal(
    proposal(scan("Le client résilie sans préavis.").hits[0], "3 mois"),
    undefined,
  );
  assert.equal(scan("Préavis de 3 mois. ".repeat(35)).truncated, true);
  const c = { ...rule, preferred: "30 jours" };
  assert.equal(
    findTerms(c, "signed", [
      { number: 1, text: "Préavis de trente jours ouvrés." },
    ]).hits[0].position,
    "exception",
  );
  assert.equal(
    findTerms(c, "signed", [{ number: 1, text: "Préavis de trente jours." }])
      .hits[0].position,
    "preferred",
  );
});
test("Aucun remplacement partiel des durées fractionnaires ou composées", () => {
  for (const quantity of [
    "trois mois et demi",
    "trois mois et quinze",
    "trois mois et 5 jours",
    "trois mois et un quart",
    "3 mois ½",
    "3 mois 1/2",
    "3,5 mois",
    "trois virgule trois mois",
    "un an et six mois",
    "3 (trois) mois",
    "3 mois + 2",
  ]) {
    const text = "Le préavis est de " + quantity + ".";
    const [hit] = scan(text).hits;
    assert.equal(hit.value, "", text);
    assert.equal(hit.position, "unknown", text);
    assert.equal(proposal(hit, "30 jours"), undefined, text);
    assert.equal(
      compareTerms(rule, [doc("signed", text)], []).uncertain,
      true,
      text,
    );
  }
});
test("Aucune préséance déduite des dates des avenants et aucune conclusion sur une lecture partielle", () => {
  const original = doc("signed", "Le préavis est de trois mois.");
  const later = doc("annexe", "Le préavis est de 90 jours.");
  assert.equal(compareTerms(rule, [original], []).summary, "trois mois");
  const compared = compareTerms(rule, [original, later], []);
  assert.equal(compared.summary, "");
  assert.equal(compared.differs, true);
  assert.equal(compared.outside, true);
  const partial = compareTerms(rule, [original, doc("annexe", "")], []);
  assert.equal(partial.incomplete, true);
  assert.equal(partial.summary, "");
});
test("Montant en contexte et variantes décimales intégrales", () => {
  const price = {
    ...rule,
    mode: "money" as const,
    terms: "prix",
    preferred: "1200 EUR",
  };
  const [hit] = findTerms(price, "signed", [
    { number: 3, text: "Le prix est de 1 200 euros." },
  ]).hits;
  assert.equal(hit.position, "preferred");
  assert.equal(proposal(hit, "500 €"), "Le prix est de 500 €.");
});
test("Fiscalité et périodicité nécessitent une lecture complète du prix", () => {
  const price = {
    ...rule,
    mode: "money" as const,
    terms: "prix",
    preferred: "500 €",
  };
  const original = doc("signed", "Prix de 500 € HT par mois.");
  const later = doc("annexe", "Prix de 500 € TTC par an.");
  const compared = compareTerms(price, [original, later], []);
  assert.equal(compared.summary, "");
  assert.equal(compared.uncertain, true);
  assert.deepEqual(
    compared.hits.map((h) => h.source.quote),
    [original, later].map((d) => d.pages[0].text),
  );
  for (const text of [
    "Prix de 500 € HT.",
    "Prix de 500 € TTC.",
    "Prix mensuel de 500 €.",
    "Prix de 500 €/an.",
    "Prix de 500 € par trimestre.",
    "Prix de 500 € toutes taxes comprises.",
    "Prix de 500 € hors TVA.",
    "Prix de 500 € HT par mois.",
    "Prix de 500 € TTC par an.",
  ]) {
    const [hit] = findTerms(price, "signed", [{ number: 1, text }]).hits;
    assert.equal(hit.value, "", text);
    assert.equal(hit.position, "unknown", text);
    assert.equal(proposal(hit, "600 €"), undefined, text);
  }
});
