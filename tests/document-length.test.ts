import assert from "node:assert/strict";
import { test } from "node:test";
import { documentWordCount } from "../server/document-length";
import { documentWordLimit } from "../shared/response-review";
import { answerText } from "../server/response-review";

test("Plan guidé trop long : reprise facultative, sans coupe ni effet sur le plafond du dire", () => {
  const prompt =
    "Propose un plan bref. Après validation, rédige en moins de 350 mots.";
  const plan = (text: string, n = 124, truncated = false) => {
    const body = "mot ".repeat(n - 3) + "[Expertise-LIN.pdf, p. 1–2]";
    const result = answerText(body, {
      editor: false,
      truncated,
      reviewed: [
        {
          id: "piece-0",
          role: "context",
          text: "Plan détaillé en 250 mots.",
          label: "Pièce",
        },
        { id: "message-0", role: "user", text, label: "Question" },
      ],
      document: { stage: "plan", references: [] },
    });
    assert.equal(result.content, body);
    assert.equal(result.documentStage, "plan");
    return result;
  };
  const long = plan(prompt);
  assert.match(long.notices!, /124 mots.*120/);
  assert.match(long.documentRetry!, /Limite le plan à 120 mots/);
  assert.equal(
    documentWordLimit([prompt, long.documentRetry!, "Je valide le plan."]),
    349,
  );
  assert.equal(plan(prompt, 120).notices, undefined);
  assert.equal(plan(prompt, 121).documentRetry, long.documentRetry);
  assert.equal(plan(prompt, 124, true).documentRetry, undefined);
  assert.match(plan("Limite le plan à 90 mots.", 93).documentRetry!, /90 mots/);
  assert.match(
    plan("Plan en moins de 100 mots.", 100).documentRetry!,
    /99 mots/,
  );
  for (const request of [
    "Propose un plan détaillé.",
    "Fais un plan de 200 mots.",
    "Propose un plan sans limite de longueur.",
    "200 mots maximum pour le plan. Le projet en 350 mots maximum.",
  ])
    assert.equal(plan(request).documentRetry, undefined, request);
});

test("La longueur du plan de travail ne modifie pas celle du projet", () => {
  for (const [request, expected] of [
    ["Propose un plan de travail en 200 mots maximum.", 200],
    ["Pour le plan, 90 mots maximum.", 90],
    ["Un plan plus détaillé en moins de 180 mots.", 179],
    ["Plan de travail détaillé.", undefined],
    ["Une version de 160 mots maximum pour le plan.", 160],
    ["Plan de 80 à 120 mots.", 120],
    ["Plan en 160 mots minimum.", undefined],
    ["Un plan de travail. « Limite le plan à 45 mots. »", 120],
  ] as const) {
    const prompts = ["Après validation, rédige en moins de 350 mots.", request];
    assert.equal(documentWordLimit(prompts, "plan"), expected, request);
    assert.equal(
      documentWordLimit([...prompts, "Je valide le plan."]),
      349,
      request,
    );
  }
});

test("Le contrat autorise 350 mots, le dire exige strictement moins de 350 mots", () => {
  const contract =
    "Prépare un projet de contrat de prestation PIN-641 de 350 mots maximum à partir de la fiche et des deux pièces.";
  const request =
    "Propose un plan bref du premier dire technique LIN-824, sans encore rédiger. Après validation, rédige en moins de 350 mots.";
  const approval =
    "Je valide le plan proposé. Produis maintenant le livrable complet en signalant les informations restant à compléter.";
  assert.equal(documentWordLimit([contract]), 350);
  assert.equal(documentWordLimit([request, approval]), 349);
  assert.equal(
    documentWordLimit([request, approval, "Finalement, au plus 400 mots."]),
    400,
  );
  assert.equal(
    documentWordLimit([contract, "Sans limite de mots cette fois."]),
    undefined,
  );
  assert.equal(
    documentWordLimit([contract, "Supprime la limite de 350 mots."]),
    undefined,
  );
  assert.equal(
    documentWordLimit(["300 mots maximum. Correction, moins de 200 mots."]),
    199,
  );
});

test("Une limite réservée au plan ne réduit pas le projet après validation", () => {
  const approval = "Je valide le plan. Rédige le dire.";
  for (const plan of [
    "Propose un plan bref en moins de 100 mots.",
    "Limite le plan à 80 mots.",
    "Plan en 120 mots maximum.",
    "100 mots maximum pour le plan.",
    "Aucune limite de mots pour le plan.",
    "Propose un plan sans limite de longueur.",
  ]) {
    assert.equal(documentWordLimit([plan, approval]), undefined, plan);
    assert.equal(
      documentWordLimit([
        "Le dire doit faire moins de 350 mots. " + plan,
        approval,
      ]),
      349,
      plan,
    );
  }
  assert.equal(
    documentWordLimit(["Je valide le plan. Rédige en moins de 300 mots."]),
    299,
  );
  assert.equal(
    documentWordLimit(["Respecte le plan et limite le projet à 220 mots."]),
    220,
  );
  assert.equal(
    documentWordLimit([
      "Plan en 90 mots maximum. Le dire en moins de 300 mots.",
    ]),
    299,
  );
  assert.equal(
    documentWordLimit(["Plan de sauvegarde en 220 mots maximum."]),
    220,
  );
});

test("Plafonds explicites en français et espaces typographiques", () => {
  for (const prompt of [
    "Ne dépassez pas 300 mots.",
    "Sans excéder 300 mots",
    "Un contrat ne dépassant pas 300 mots",
    "Une note n’excédant pas 300 mots",
    "Pas plus de 300 mots",
    "300 mots au plus",
    "300 mots maxi",
    "300 mots ou moins",
    "MAX. : 300 MOTS",
    "Limite le projet à 300 mots.",
    "Un texte limité à 300 mots.",
    "Un maximum de 300 mots.",
    "Longueur ≤ 300 mots",
    "Rédige en **300 mots maximum**.",
  ])
    assert.equal(documentWordLimit([prompt]), 300, prompt);
  assert.equal(documentWordLimit(["Moins de 1 200 mots."]), 1199);
  assert.equal(documentWordLimit(["2 000 mots max."]), 2000);
  assert.equal(documentWordLimit(["Longueur < 50 mots"]), 49);
});

test("Les citations, chiffres, minimums et objectifs vagues ne plafonnent pas le projet", () => {
  for (const prompt of [
    "Projet de 350 mots environ avec l’article 123.",
    "Rédige au moins 350 mots.",
    "Pas moins de 300 mots.",
    "200 mots minimum",
    "La lettre n’est pas limitée à 300 mots.",
    "Un document de plus de 500 mots",
    "10 500 € HT maximum. 900 mots sur le devis.",
    "« 300 mots maximum » est à citer.",
    "Texte\n> moins de 40 mots\nRédigez le projet.",
    "Extrait : `au plus 300 mots`",
    "Mandat de ⟦300 mots maximum⟧.",
    "Ne pas rédiger moins de 100 mots.",
    "350 mots maximum par chapitre.",
    "300 mots max. par section.",
    "Moins de 150 mots par paragraphe.",
    "350 mots-clés maximum",
    "Version 3.2 mots max",
  ])
    assert.equal(documentWordLimit([prompt]), undefined, prompt);
});

test("Les mots du projet incluent titres, montants, renvois et légendes visibles dans Word", () => {
  const body = [
    "# Contrat PIN-641",
    "",
    "## 1. Prix",
    "",
    "Le **forfait** est de 6 400 € HT [Offre-PIN.pdf, p. 2].",
    "",
    '- [Pièce A](https://exemple.test/abc "titre interne")',
    "- ![Plan du site](https://exemple.test/abc)",
    "",
    "|Total|Option|",
    "|---|---|",
    "|850,00 €|non retenue|",
  ].join("\n");
  assert.equal(documentWordCount(body), 2 + 2 + 10 + 2 + 3 + 2 + 3);
  assert.equal(documentWordCount("1. Clause A\n2. Clause B"), 6);
  assert.equal(documentWordCount("L’**avance** &amp; le solde"), 3);
  assert.equal(documentWordCount("… — × !\n\n---"), 0);
  assert.equal(documentWordCount(""), 0);
});
