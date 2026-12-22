import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answerText,
  documentAnswer,
  reviewNotices,
} from "../server/response-review";
import { aliasError, nameSubstitution } from "../shared/chat-review";
import { parseSuggestions, type Passage } from "../shared/passage-revision";

const passage: Passage = {
  index: 13,
  key: "aurore-14",
  text: "Référence à vérifier.",
  offset: 0,
  before: "Référence à vérifier.",
};

test("Modèle IA : le corps Word garde les réserves du projet et les véritables renvois", () => {
  const body =
    "La négociation est exclue. [Bon.pdf, p. 2]\n\nDate de tri à confirmer.";
  const answer = documentAnswer(
    "Avant\r\n<<<DOCUMENT>>>\r\n" +
      body +
      "\r\n<<<FIN_DOCUMENT>>>\r\nRelire le devis.",
    [{ id: "preuve", name: "Bon.pdf", pages: [2] }],
    false,
  );
  assert.equal(answer.documentStage, "draft");
  assert.equal(answer.content, body);
  assert.match(answer.notices!, /Avant[\s\S]*Relire le devis/);
});

test("Modèle IA : une délimitation ambiguë, une réponse coupée ou des renvois fictifs restent à relire", () => {
  const start = "<<<DOCUMENT>>>";
  const end = "<<<FIN_DOCUMENT>>>";
  const valid = [start, "Lettre", end].join("\n");
  for (const raw of [
    "Lettre sans délimitation",
    [start, "  ", end].join("\n"),
    [end, "Lettre", start].join("\n"),
    [start, valid, end].join("\n"),
    [valid, valid].join("\n"),
    [start + " Lettre", end].join("\n"),
    [start, "[Fiche du modèle et ordre des pièces, bloc 1]", end].join("\n"),
    [start, "Projet [contexte, bloc 1]", end].join("\n"),
    valid,
  ]) {
    const result = documentAnswer(raw, [], raw === valid);
    assert.equal(result.documentStage, "invalid");
    assert.equal(result.content, raw);
    assert.ok(result.notices);
  }
});
const reference = "Dans cet exercice, vérifier l’article 1353 du Code civil.";
const batch = (text: string) => JSON.stringify([{ id: 14, text }]);
const flags = {
  legal: false,
  research: false,
  attempted: false,
  failed: false,
};

test("En rédaction, la réserve juridique reste visible hors du texte proposé et du lot JSON", () => {
  for (const content of [reference, batch(reference)]) {
    const review = reviewNotices(content, [], [], [], flags);
    const message = answerText(content, { editor: true, review });
    assert.match(message.notices!, /Recherche complémentaire désactivée/);
    assert.equal(message.content, content);
    if (content !== reference)
      assert.equal(
        parseSuggestions(message.content, [passage])?.get(13),
        reference,
      );
    assert.deepEqual(answerText(content, { editor: false, review }), message);
  }
});

test("Les indications de couverture, limite et disponibilité restent hors de la proposition", () => {
  const content = "**Dans cet exercice**, vérifier la référence.";
  assert.deepEqual(answerText(content, { editor: true }), { content });
  const options = {
    truncated: true,
    onlineUnavailable: true,
    partial: true,
    unreadImage: true,
    localWarning: "Édition locale à vérifier.",
  };
  const message = answerText(content, { editor: true, ...options });
  assert.equal(message.content, content);
  for (const warning of [
    "Réponse interrompue",
    "Openlegi était indisponible",
    "images non lues",
    "Édition locale à vérifier.",
  ])
    assert.ok(message.notices?.includes(warning));
  const chat = answerText(content, { editor: false, ...options });
  assert.deepEqual(chat, message);
});

test("Courriel libre : seules les notes de Peritumia sortent du texte copiable", () => {
  const content = [
    "Madame, Monsieur,",
    "Pourriez-vous nous adresser le justificatif du virement annoncé ?",
    "> Vérifiez les références juridiques.",
    "Sous réserve du rapprochement bancaire.",
  ].join("\n\n");
  const review = reviewNotices(content, [], [], [], { ...flags, legal: true });
  const reply = answerText(content, { editor: false, review });
  assert.equal(reply.content, content);
  assert.equal(reply.notices, review.trim());
  assert.match(reply.notices!, /Recherche complémentaire désactivée/);
  assert.deepEqual(answerText(content, { editor: false }), { content });
});

test("La restauration des noms intervient uniquement dans les valeurs validées du lot", () => {
  const masked = "⟦CLIENT_07⟧ réceptionne le lot B.";
  for (const original of [
    "Atelier de l’Ouest",
    'Atelier "du Sud"',
    'Atelier \\ "Sud" \\n',
    'Atelier "},{"id":1,"text":"hors sélection',
  ]) {
    const aliases = [{ original, alias: "CLIENT_07" }];
    assert.equal(aliasError(aliases), "");
    const answer = batch(masked);
    assert.equal(
      nameSubstitution(aliases)(batch(original + " réceptionne le lot B.")),
      answer,
    );
    assert.equal(parseSuggestions(answer, [passage])?.get(13), masked);
    const restored = parseSuggestions(answer, [passage], aliases);
    assert.deepEqual(
      [...restored!],
      [[13, original + " réceptionne le lot B."]],
    );
  }
});

test("Des alias ne permettent ni de réparer un lot invalide ni de dépasser les limites du champ Après", () => {
  const aliases = [{ original: 'Atelier "du Sud"', alias: "A" }];
  for (const invalid of [
    batch("⟦A⟧") + "\n> Texte libre du modèle",
    '[{"id":8,"text":"⟦A⟧"}]',
    '[{"id":14,"text":"⟦A⟧"},{"id":14,"text":"x"}]',
    batch("⟦A⟧".repeat(1000)),
  ])
    assert.equal(parseSuggestions(invalid, [passage], aliases), undefined);
  assert.match(
    aliasError([{ original: "Nom\nSuite", alias: "A" }]),
    /une seule ligne/,
  );
});
