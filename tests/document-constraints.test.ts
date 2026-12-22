import { test } from "node:test";
import assert from "node:assert/strict";
import { answerText, documentAnswer } from "../server/response-review";
import {
  providerContent,
  reviewedBlocks,
  type ChatBlock,
} from "../shared/chat-review";

const refs = [{ id: "p", name: "Conditions.docx", pages: [1, 2] }];
const citation = "[Conditions.docx, bloc 1]";
const confidential =
  "Les parties conviennent d’une obligation générale de confidentialité portant sur les informations échangées dans le cadre de la mission.";
const extra =
  "Toute demande excédant ce cadre ou portant sur une prestation exclue fera, le cas échéant, l’objet d’un accord écrit distinct.";
const separate =
  "Toute prestation non comprise au présent périmètre fera l’objet d’un accord écrit séparé.";
const conditional =
  "Le prestataire remet les livrables à la date convenue, sous réserve de la validation des plans.";
const expiry =
  "Le présent contrat prend fin après exécution des prestations, réception écrite et règlement des sommes dues.";
const penalty = "Le prestataire devra une pénalité de 50 € par jour de retard.";
const envelope = (text: string) =>
  "<<<DOCUMENT>>>\n" + text + "\n<<<FIN_DOCUMENT>>>";
const sheet = (facts: string) =>
  "4. Responsabilité, confidentialité et droits\nFiche (JSON) : " +
  JSON.stringify({ Contraintes: facts });
function contract(text: string, facts = "", evidence = "") {
  return documentAnswer(envelope(text), refs, false, {
    serviceContract: {
      sheet: sheet(facts),
      pages: [{ id: "p", page: 1, text: evidence }],
    },
  });
}

test("Prestation : deux engagements absents restent hors de Word malgré les renvois voisins", () => {
  const body = [
    "Le forfait comprend un aller-retour de corrections " +
      citation +
      ". " +
      extra,
    "## Responsabilité, confidentialité et droits",
    confidential + " Le plafond reste à négocier " + citation + ".",
    "Règlement des différends [À COMPLÉTER].",
  ].join("\n\n");
  const result = contract(
    body,
    "Reprendre les seules modalités convenues.",
    "Réception écrite. Le plafond reste à négocier.",
  );
  assert.equal(result.documentStage, "invalid");
  assert.equal(result.content, body);
  assert.match(result.notices!, /confidentialité/iu);
  assert.match(result.notices!, /accord écrit/iu);
  assert.ok(result.documentRetry);
  assert.equal(
    contract(confidential + " " + citation, "", "Le plafond reste à négocier.")
      .documentStage,
    "invalid",
  );
});

test("Prestation : seules les valeurs relues ou la bonne page peuvent étayer une obligation", () => {
  for (const sentence of [
    confidential,
    extra,
    separate,
    conditional,
    expiry,
    penalty,
  ]) {
    const body = sentence.slice(0, -1) + " " + citation + ".";
    assert.equal(contract(body, "", sentence).documentStage, "draft");
    assert.equal(
      contract(sentence + " " + citation, "", sentence).documentStage,
      "draft",
    );
    assert.equal(contract(sentence, sentence).documentStage, "draft");
    assert.equal(contract(body, "", "").documentStage, "invalid");
    assert.equal(contract(sentence, "", sentence).documentStage, "invalid");
    assert.equal(
      contract(body.replace("bloc 1", "bloc 2"), "", sentence).documentStage,
      "invalid",
    );
    assert.equal(
      contract(sentence, "Proposition refusée : " + sentence).documentStage,
      "invalid",
    );
    assert.equal(
      contract(sentence, "À vérifier", "Négociation en cours").documentStage,
      "invalid",
    );
  }
});

test("Prestation : le renvoi final étaye seulement la phrase qui le précède", () => {
  const grouped = "[Conditions.docx, bloc 2 ; Conditions.docx, bloc 1]";
  const source = expiry + " " + conditional;
  assert.equal(
    contract(conditional + " " + grouped, "", source).documentStage,
    "draft",
  );
  const result = contract(source + " " + grouped, "", source);
  assert.equal(result.documentStage, "invalid");
  assert.match(result.notices!, /fin du contrat/iu);
  assert.doesNotMatch(result.notices!, /date de remise/iu);
});

test("Prestation : une page de la plage doit contenir l’engagement complet", () => {
  const body = envelope(penalty + " [Conditions.pdf, p. 1–3]");
  const review = (second: string, available = [1, 2, 3, 4]) =>
    documentAnswer(
      body,
      [{ id: "p", name: "Conditions.pdf", pages: available }],
      false,
      {
        serviceContract: {
          sheet: sheet(""),
          pages: [
            { id: "p", page: 1, text: "Le prestataire devra une pénalité" },
            { id: "p", page: 2, text: second },
            { id: "p", page: 3, text: "Tarifs" },
            { id: "p", page: 4, text: penalty },
          ],
        },
      },
    );
  assert.equal(review(penalty).documentStage, "draft");
  assert.match(review("de 50 € par jour de retard.").notices!, /pénalité/u);
  assert.equal(review(penalty, [1, 3, 4]).documentStage, "invalid");
});

test("Prestation : les compléments à renseigner ne neutralisent pas une condition déjà imposée", () => {
  const body = [
    "La livraison est prévue le 12 février " + citation + ".",
    "Le prestataire remet les livrables à la date convenue, sous réserve de [À COMPLÉTER].",
    "Toute prestation non comprise au présent périmètre fera l’objet d’un **accord écrit séparé** [À COMPLÉTER].",
    "Le présent contrat prend fin après exécution des prestations, réception écrite et règlement des sommes dues, sous réserve des stipulations restant applicables [À COMPLÉTER].",
  ].join("\n\n");
  const result = contract(
    body,
    "La réception doit être écrite.",
    "La livraison est prévue le 12 février.",
  );
  assert.equal(result.documentStage, "invalid");
  assert.equal(result.content, body);
  for (const term of [
    /accord écrit/iu,
    /date de remise/iu,
    /fin du contrat/iu,
  ]) {
    assert.match(result.notices!, term);
    assert.match(result.documentRetry!, term);
  }
});

test("Prestation : les engagements supplémentaires sont contrôlés même sans renvoi", () => {
  for (const [sentence, issue] of [
    [
      "Les prestations non incluses dans l’offre nécessitent un avenant écrit.",
      /accord écrit/iu,
    ],
    [
      "Toute demande hors du forfait doit être acceptée par écrit.",
      /accord écrit/iu,
    ],
    [
      "Elle n’est pas incluse au présent contrat sauf accord ultérieur exprès.",
      /accord/iu,
    ],
    [
      "La visite n’est pas comprise au forfait et fera l’objet d’un accord écrit distinct.",
      /accord écrit/iu,
    ],
    [
      "Aucune prestation supplémentaire ne sera réalisée sans accord écrit.",
      /accord écrit/iu,
    ],
    [
      "La date de livraison est subordonnée à l’acceptation du devis.",
      /date de remise/iu,
    ],
    ["Le contrat prendra fin dès la remise des livrables.", /fin du contrat/iu],
    [
      "Le contrat sera résilié de plein droit en cas de retard.",
      /fin du contrat/iu,
    ],
    ["Les pénalités de retard s’appliquent après 24 heures.", /pénalité/iu],
    ["Pénalités de retard : 3 % du montant HT.", /pénalité/iu],
    ["Pénalités de retard : 0.5 % par jour.", /pénalité/iu],
  ] as const) {
    const result = contract(sentence);
    assert.equal(result.documentStage, "invalid", sentence);
    assert.match(result.notices!, issue);
  }
});

test("Prestation : rubriques, réserves, réception et observations hors projet restent utilisables", () => {
  const body = [
    "### Responsabilité, confidentialité et droits",
    "Confidentialité [À COMPLÉTER].",
    "L’obligation de confidentialité reste à négocier.",
    "L’accord écrit pour les prestations supplémentaires reste à confirmer.",
    "Un accord écrit pour les prestations supplémentaires n’est pas requis.",
    "Aucun accord écrit n’est exigé pour les prestations hors forfait.",
    "Aucune obligation de confidentialité n’est convenue.",
    "Le silence ne vaut pas réception. Une réception écrite est requise.",
    "Modalités des prestations supplémentaires à négocier.",
    "Accord écrit pour les prestations hors forfait : [À COMPLÉTER].",
    "Accord écrit pour les prestations hors forfait [À COMPLÉTER].",
    "Date de remise : [À COMPLÉTER].",
    "Le prestataire remet les quatre plans PDF au plus tard le 12 février.",
    "Aucune date de remise n’est subordonnée à une condition.",
    "La réception des livrables est soumise à une validation écrite.",
    "Le règlement est conditionné à la remise des livrables.",
    "Le solde est dû à la remise des plans sous réserve de réception écrite.",
    "Le silence ne vaut pas réception. Le solde est dû à la réception écrite.",
    "Le plafond de responsabilité reste à négocier.",
    "Fin du contrat et pénalités de retard : [À COMPLÉTER].",
    "Le contrat prend fin le [À COMPLÉTER].",
    "Pénalités, confidentialité et droits sur les livrables : [À COMPLÉTER].",
    "Aucune pénalité de retard n’a été convenue.",
    "Les pénalités de retard sont inapplicables.",
  ].join("\n\n");
  const result = documentAnswer(
    envelope(body) + "\n" + confidential,
    refs,
    false,
    {
      serviceContract: { sheet: "", pages: [] },
    },
  );
  assert.equal(result.documentStage, "draft");
  assert.equal(result.content, body);
  assert.equal(result.notices, confidential);
  assert.equal(
    documentAnswer(envelope(confidential), [], false).documentStage,
    "draft",
  );
});

test("Projet guidé : le plafond suit la demande relue et ne se propage ni depuis les pièces ni depuis le plan", () => {
  const blocks: ChatBlock[] = [
    {
      id: "instructions",
      role: "system",
      label: "Consignes",
      fixed: true,
      drafting: true,
      text: "Rédige.",
    },
    { id: "piece-0", role: "context", label: "Pièce", text: "20 mots maximum" },
    {
      id: "message-0",
      role: "user",
      label: "Demande",
      text: "Après validation, rédige en moins de 350 mots.",
    },
    {
      id: "message-1",
      role: "assistant",
      label: "Plan",
      text: "Plan en 50 mots maximum.",
    },
    {
      id: "message-2",
      role: "user",
      label: "Validation",
      text: "Je valide le plan.",
    },
  ];
  const review = (edits: Record<string, string>) =>
    reviewedBlocks(blocks, { edits, aliases: [] });
  assert.equal(review({})[0].wordLimit, 349);
  const changed = review({ "message-0": "Rédige en 200 mots maximum." });
  assert.equal(changed[0].wordLimit, 200);
  assert.match(providerContent(changed, false).system, /200 mots maximum/);
  assert.equal(review({ "message-0": "" })[0].wordLimit, undefined);
  assert.equal(blocks[0].text, "Rédige.");
});

test("Un projet ne peut pas renvoyer à une plage dont un bloc a été retiré", () => {
  const raw = envelope("Conditions de remise [Conditions.docx, blocs 1–3].");
  const draft = (pages: number[]) =>
    documentAnswer(raw, [{ ...refs[0], pages }], false);
  assert.equal(draft([1, 2, 3]).documentStage, "draft");
  assert.equal(draft([1, 3]).documentStage, "invalid");
  assert.match(draft([1, 3]).notices!, /passage introuvable/);
});

test("Les observations et le plan sont hors décompte, aucune coupe silencieuse en cas de dépassement", () => {
  const body = "# Objet\n\n" + "mot ".repeat(411) + citation;
  const raw = envelope(body) + "\nObservation hors document.";
  const result = answerText(raw, {
    editor: false,
    document: { stage: "draft", references: refs, wordLimit: 349 },
  });
  assert.equal(result.content, body);
  assert.equal(result.documentStage, "invalid");
  assert.match(result.notices!, /415 mots.*349/);
  assert.match(result.notices!, /Observation hors document/);
  assert.match(result.documentRetry!, /349 mots/);
  assert.equal(
    documentAnswer(raw, refs, false, { wordLimit: 415 }).documentStage,
    "draft",
  );
  assert.equal(
    answerText(body, {
      editor: false,
      document: { stage: "plan", references: refs, wordLimit: 12 },
    }).documentStage,
    "plan",
  );
});
