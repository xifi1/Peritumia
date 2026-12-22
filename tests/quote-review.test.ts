import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteIssues, reviewNotices } from "../server/response-review";

const refs = [
  { id: "a", name: "Jugement.pdf", pages: [1, 2] },
  { id: "b", name: "Projet.docx", pages: [2] },
];
const pages = [
  {
    id: "a",
    page: 1,
    text: "Évaluation communiquée par la société Craie. Le retard n’est pas établi. Il rejette la demande de la société Orme.",
  },
  { id: "a", page: 2, text: "Il condamne la société Orme aux dépens." },
  {
    id: "b",
    page: 2,
    text: "La société réclame 2 400 euros. Une opération non autorisée.",
  },
];
const p1 = "[Jugement.pdf, p. 1]";
const p2 = "[Jugement.pdf, p. 2]";
const block = "[Projet.docx, bloc 2]";
const notice = (text: string) =>
  reviewNotices(text, refs, pages, [], {
    research: false,
    failed: false,
    attempted: false,
    legal: false,
  });

test("La mise en forme et la seule initiale peuvent différer de la pièce", () => {
  for (const quote of [
    "évaluation communiquée par la société Craie",
    "**Le retard n'est pas établi**",
    "_le retard_ n’est **pas** établi",
    "Il rejette la __demande__ de la société Orme",
  ]) {
    const text = "« " + quote + " » " + p1;
    assert.deepEqual(quoteIssues(text, refs, pages), [], quote);
    assert.equal(notice(text), "");
  }
});

test("Un changement de mot, de chiffre, de casse interne ou de négation reste signalé", () => {
  for (const quote of [
    "**Le retard est établi**",
    "le retard n’est établi",
    "Le retard n’est pas établi**",
    "Évaluation communiquée par la société craie",
    "Évaluation communiquée par la société Crai",
    "rejette la demande de la société Ormes",
    "demande de la société **Érable**",
  ]) {
    assert.deepEqual(
      quoteIssues("« " + quote + " » " + p1, refs, pages),
      [p1],
      quote,
    );
  }
  for (const quote of ["**2 401 euros**", "400 euros", "réclame 2"])
    assert.deepEqual(quoteIssues("« " + quote + " » " + block, refs, pages), [
      block,
    ]);
  assert.deepEqual(
    quoteIssues("« **2 400 euros** » " + block, refs, pages),
    [],
  );
});

test("Une coupure explicite retrouvée sur la même page appelle une relecture distincte", () => {
  for (const marker of ["[…]", "[...]"]) {
    const text = "« **condamne " + marker + " aux dépens** » " + p2;
    assert.deepEqual(quoteIssues(text, refs, pages), []);
    const warning = notice(text);
    assert.match(warning, /Citation abrégée/);
    assert.ok(warning.includes(p2));
    assert.doesNotMatch(warning, /non retrouvée/);
  }
});

test("Une coupure ne permet ni d’inverser les extraits, ni de changer de pièce ou de page, ni de supprimer une négation", () => {
  for (const [quote, ref] of [
    ["aux dépens […] condamne", p2],
    ["condamne […] aux dépens", p1],
    ["condamne […] aux dépens", block],
    ["condamne […] le demandeur", p2],
    ["condamne … aux dépens", p2],
    ["condamne […] […] aux dépens", p2],
    ["Le retard […] établi", p1],
    ["Une opération […] autorisée", block],
    ["Il rejette […] aux dépens", "[Jugement.pdf, p. 1 ; Jugement.pdf, p. 2]"],
  ]) {
    const text = "« " + quote + " » " + ref;
    assert.deepEqual(quoteIssues(text, refs, pages), [ref], text);
    assert.doesNotMatch(notice(text), /Citation abrégée/);
  }
});

test("Les citations abrégées et absentes font l’objet de deux alertes distinctes", () => {
  const text =
    "« **Le retard est établi** » " + p1 + ". « Il […] Orme […] dépens » " + p2;
  assert.deepEqual(quoteIssues(text, refs, pages), [p1]);
  const warning = notice(text);
  assert.match(warning, /non retrouvée.*Jugement.pdf, p\. 1/);
  assert.match(warning, /Citation abrégée.*Jugement.pdf, p\. 2/);
});

test("Une citation portant sur plusieurs pages doit tenir sur une seule page de la plage", () => {
  const sources = [{ ...refs[0], pages: [1, 2, 3] }];
  const passages = [
    ...pages,
    { id: "a", page: 3, text: "La décision est exécutoire." },
  ];
  const range = "[Jugement.pdf, p. 1–3]";
  const quote = "« Il condamne la société Orme aux dépens » ";
  assert.deepEqual(quoteIssues(quote + range, sources, passages), []);
  const narrow = "[Jugement.pdf, p. 1–2]";
  for (const text of [
    "« La décision est exécutoire » ",
    "« La société réclame 2 400 euros » ",
    "« Il rejette […] aux dépens » ",
  ])
    assert.deepEqual(quoteIssues(text + narrow, sources, passages), [narrow]);
  assert.deepEqual(
    quoteIssues(quote + range, [{ ...refs[0], pages: [1, 3] }], passages),
    [range],
  );
});
