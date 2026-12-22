import { test } from "node:test";
import assert from "node:assert/strict";
import { checkedAnswer, fileCheckSchema } from "../server/assistant-checks";
import { quoteIssues, reviewNotices } from "../server/response-review";
import { classifySources } from "../shared/response-review";
import {
  providerContent,
  reviewedBlocks,
  type ChatBlock,
} from "../shared/chat-review";
import { sensitiveValues } from "../shared/sensitive";

const doc = (text: string, fileName = "Devis.md") => ({
  text,
  fileName,
  block: true,
  page: 1,
  number: 8,
});
const row = (
  cle: string,
  valeur: string | null,
  citation: string,
  extrait = 1,
) => ({ cle, valeur, citation, extrait });
const raw = (...lignes: ReturnType<typeof row>[]) =>
  JSON.stringify({ manque: false, lignes });
const normalize = (s: string) => s.replace(/\s+/g, " ");
const invoice = { kind: "invoice" } as const;
test("Une facture seule ou un virement simplement annoncé ne prouvent pas le solde", () => {
  const total = row("facture", "360.01", "Facture 360,01 €.");
  const credit = row("credit", "352", "Virement annoncé de 352 €.");
  const bank = doc(total.citation + " " + credit.citation);
  for (const payload of [raw(total), raw(total, credit)])
    assert.match(checkedAnswer(invoice, payload, [bank]), /suspendu/);
});

test("Une synthèse libre sur le retard doit rappeler l’objet exact de la négation sans réintroduire un passage retiré", () => {
  const motif = "Le préjudice invoqué pour le retard n’est pas démontré.";
  const page = {
    id: "decision",
    page: 1,
    block: true,
    text: "Motifs. " + motif,
  };
  const notice = (message: string, text = page.text) =>
    reviewNotices(
      message,
      [{ name: "Motifs.md", pages: [1], id: "decision" }],
      [{ ...page, text }],
      [],
      { legal: false, attempted: false, failed: false, research: false },
    );
  const wrong = "Le retard n’est pas démontré [Motifs.md, bloc 1].";
  assert.ok(notice(wrong).includes(motif));
  assert.ok(notice(wrong).includes("[Motifs.md, bloc 1]"));
  assert.equal(notice(wrong, ""), "");
  assert.equal(notice("« " + motif + " » [Motifs.md, bloc 1]"), "");
});
test("Un en-tête technique recopié est retiré et ne peut pas justifier le montant", () => {
  const file = doc("Facture 50 €. Aucun paiement.", "Achat 400 €.txt");
  const label = "[Pièce : Achat 400 €.txt — bloc 1]";
  const check = (v: string, q: string) =>
    checkedAnswer(invoice, raw(row("facture", v, q)), [file]);
  const answer = check("50", label + " " + file.text);
  assert.match(answer, /Solde sur ces éléments/);
  assert.ok(!answer.includes(label));
  assert.match(check("400", label + " " + file.text), /suspendu/);
  assert.match(
    check("50", "[Pièce : Autre.txt — bloc 1] " + file.text),
    /suspendu/,
  );
});
const source =
  "Facture TTC 2 000,10 €. Avoir 100,02 €. Le 7, crédit de 200 € et le 9, crédit de 50,03 €.";
const bill = row("facture", "2000.10", "Facture TTC 2 000,10 €.");
const credit = row(
  "credit",
  "200.00",
  "Le 7, crédit de 200 € et le 9, crédit de 50,03 €.",
);

test("Facture en centimes, deux paiements distincts dans une même phrase et crédit cité deux fois", () => {
  const data = raw(bill, row("avoir", "100.02", "Avoir 100,02 €."), credit, {
    ...credit,
    valeur: "50.03",
  });
  const answer = normalize(checkedAnswer(invoice, data, [doc(source)]));
  assert.match(answer, /1 650,05 €/);
  assert.match(answer, /Pièce n° 8/);
  assert.match(answer, /\[Devis.md, bloc 1\]/);
  for (const other of [
    credit,
    { ...credit, citation: "crédit de 200 €" },
    { ...credit, cle: "avoir" },
  ])
    assert.match(
      checkedAnswer(invoice, raw(bill, credit, other), [doc(source)]),
      /suspendu/,
    );
});

test("Contrôle bloqué sans justificatif intégral, sur montant négatif, hors périmètre et sur JSON invalide", () => {
  const files = [doc(source + " Code 937. Total −42 €. Facture 1 800 €. ")];
  for (const invalid of [
    "n/a",
    "{}",
    '{"manque":true,"lignes":[]}',
    raw({ ...bill, extrait: 2 }),
    raw({ ...bill, valeur: "0.1" }),
    raw({ ...bill, citation: "Total 2 000,10 €" }),
    raw({ ...bill, cle: "somme" }),
    raw(row("facture", "937", "Code 937.")),
    raw(row("facture", "800", "800 €.")),
    raw(row("facture", "42", "42 €.")),
    raw({ ...bill, valeur: "2.00001" }),
    raw(bill, bill),
  ]) {
    assert.match(checkedAnswer(invoice, invalid, files), /suspendu/, invalid);
  }
  assert.match(checkedAnswer(invoice, raw(bill), files, true), /suspendu/);
  assert.match(
    checkedAnswer(invoice, raw(bill), [
      doc(source, "[site](https://exemple.test)"),
    ]),
    /suspendu/,
  );
});

test("Forfaits sur une période inclusive qui traverse décembre, refus d’un effet en cours de mois", () => {
  const c = fileCheckSchema.parse({
    kind: "contract",
    start: "2025-11",
    end: "2026-02",
  });
  const filed = [
    "Forfait initial signé 300 € HT.",
    "À compter du 1er janvier 2026, 410 € HT signés. Signé le 6 décembre 2025.",
  ];
  const run = (date: string) =>
    checkedAnswer(
      c,
      raw(
        row("initial", "300", filed[0]),
        row("nouveau", "410", filed[1], 2),
        row("effet", date, filed[1], 2),
      ),
      filed.map((s) => doc(s)),
    );
  assert.match(normalize(run("2026-01-01")), /1 420,00 €/);
  assert.match(run("2025-12-06"), /suspendu/);
  assert.match(run("2025-01-01"), /suspendu/);
  assert.equal(
    fileCheckSchema.safeParse({ ...c, end: "2025-10" }).success,
    false,
  );
  assert.equal(
    fileCheckSchema.safeParse({ ...c, kind: "invoice" }).success,
    false,
  );
});

test("Devis homonymes, coûts de livraison inclus, en sus ou absents", () => {
  const a = "Lot X, prix 501,50 € HT, transport 21,30 € HT.",
    b = "Lot Y, 500 € HT transport compris.";
  const run = (freight: boolean) =>
    checkedAnswer(
      { kind: "offers" },
      raw(
        row("prixA", "501.50", a),
        ...(freight ? [row("transportA", "21.30", a)] : []),
        row("prixB", "500", b, 2),
      ),
      [doc(a), doc(b)],
    );
  assert.match(normalize(run(true)), /Devis B moins cher de 22,80 € HT/);
  assert.match(run(false), /suspendu/);
});

test("Décompte interne avec date abrégée, fermeture et fin de semaine. Sans règle, année ou fermeture certaine, aucun calcul", () => {
  const rule =
    "Consigne interne du lundi au vendredi. Ne pas compter la réception. Fin du troisième jour d’ouverture.";
  const start = "Dossier complet reçu le 4 juin 2026.",
    end = "Remis le 12 juin.";
  const closed = "Le lundi 8 est fermé.";
  const run = (planning: string, days = "3", date = "2026-06-08") =>
    checkedAnswer(
      { kind: "calendar" },
      raw(
        row("delai", days, rule),
        row("complet", "2026-06-04", start, 2),
        row("fermeture", date, closed, 3),
        row("remise", "2026-06-12", end, 2),
      ),
      [doc(rule), doc(start + " " + end), doc(planning + " " + closed)],
    );
  const text = normalize(run("Planning juin 2026."));
  assert.match(text, /05\/06\/2026, 09\/06\/2026, 10\/06\/2026/);
  assert.match(text, /retard de 2 jours/);
  for (const invalid of [
    run("Planning"),
    run("Planning juin 2026 et 2027."),
    run("Planning juin 2026.", "4"),
    run("Planning juin 2026.", "3", "2026-06-09"),
  ])
    assert.match(invalid, /suspendu/);
});

test("Motif littéral préservé, changement d’objet de la négation refusé", () => {
  const req = "La société demande 100 €.",
    reason = "Le préjudice invoqué pour le retard n’est pas démontré.",
    ruling = "Rejette cette demande.";
  const run = (text: string) =>
    checkedAnswer(
      { kind: "judgment" },
      raw(
        row("demande", null, req),
        row("motif", null, text),
        row("dispositif", null, ruling),
      ),
      [doc([req, reason, ruling].join(" "))],
    );
  assert.ok(run(reason).includes(reason));
  assert.match(run("Le retard n’est pas démontré."), /suspendu/);
  assert.doesNotMatch(run("Le retard n’est pas démontré."), /100 €/);
});

test("Une citation directe exige la même source et la même page dans les passages transmis", () => {
  const refs = [{ id: "a", name: "Avis.pdf", pages: [1, 2] }];
  const pages = [{ id: "a", page: 1, text: "Le retard n’est pas démontré." }];
  assert.deepEqual(
    quoteIssues(
      "« Le retard n'est pas démontré. » [Avis.pdf, p. 1]",
      refs,
      pages,
    ),
    [],
  );
  assert.deepEqual(
    quoteIssues("« Le retard est démontré. » [Avis.pdf, p. 1]", refs, pages),
    ["[Avis.pdf, p. 1]"],
  );
  assert.deepEqual(
    quoteIssues(
      "« Le retard n’est pas démontré. » [Avis.pdf, p. 2]",
      refs,
      pages,
    ),
    ["[Avis.pdf, p. 2]"],
  );
});

test("Sources citées par identifiant ou URL, liens étrangers et avertissement conditionnel", () => {
  const id = "LEGIARTI000032042341",
    a = {
      title: "A",
      url: "https://www.legifrance.gouv.fr/codes/article_lc/" + id,
    },
    b = { title: "B", url: "https://www.courdecassation.fr/decision/01" };
  const files = [a, b];
  assert.deepEqual(classifySources("[" + b.title + "](" + b.url + ")", files), {
    cited: [b],
    other: [a],
    unseen: [],
  });
  assert.deepEqual(classifySources(id, files).cited, [a]);
  assert.deepEqual(
    classifySources("https://example.test/" + id + " " + b.url + "2", files),
    { cited: [], other: files, unseen: [b.url + "2"] },
  );
  const flags = {
    research: false,
    attempted: false,
    failed: false,
    legal: false,
  };
  assert.equal(reviewNotices("Bordereau", [], [], [], flags), "");
  assert.match(
    reviewNotices("article 123 du code", [], [], [], flags),
    /désactivée/,
  );
  assert.equal(reviewNotices("article 3 du contrat", [], [], [], flags), "");
  const amounts = reviewNotices(
    "Solde de 200 €",
    [],
    [{ id: "p", page: 1, text: "Facture" }],
    [],
    { ...flags, question: "Calcule le solde de cette facture." },
  );
  assert.match(amounts, /Contrôle sur pièces/);
  assert.match(
    reviewNotices("Bordereau", [], [], files, { ...flags, failed: true }),
    /échoué/,
  );
});

test("Un nom sensible dans le libellé est détecté puis masqué même s’il est absent du texte", () => {
  const fileName = "client@exemple.test.pdf";
  const block: ChatBlock = {
    id: "piece-0",
    fileName,
    label: "Pièce n° 7 · " + fileName,
    role: "context",
    text: "Passage",
  };
  assert.equal(sensitiveValues([block]).length, 1);
  for (const review of [
    {
      aliases: [{ original: fileName, alias: "Document 1" }],
      edits: {} as Record<string, string>,
    },
    { aliases: [], edits: { "piece-0": "Texte corrigé" } },
  ]) {
    const blocks = reviewedBlocks([block], review);
    assert.deepEqual(sensitiveValues(blocks), []);
    const sent = JSON.stringify(providerContent(blocks, false));
    assert.ok(!sent.includes(fileName));
    assert.ok(
      sent.includes(review.aliases.length ? "⟦Document 1⟧" : "extrait modifié"),
    );
  }
});
