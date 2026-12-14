import assert from "node:assert/strict";
import test from "node:test";
import { balance, statusOf } from "../shared/prebilling";
import {
  brumes,
  decision,
  demoBill,
  findExhibits,
  instruments,
  installment,
  publications,
  quote,
  searches,
  verriere,
} from "../src/demo/journeyData";

test("Démo · les pièces retrouvées restent dans le périmètre du dossier fictif", () => {
  assert.equal(findExhibits(" ", true, "").length, 0);
  assert.equal(findExhibits("commande", true, "dossier-inconnu").length, 0);
  for (const sample of searches) {
    const hits = findExhibits(sample.query, true, sample.id);
    assert.ok(hits.length > 0);
    for (const hit of hits) {
      assert.equal(hit.matter.id, sample.id);
      assert.equal(hit.matter.pieces[hit.index].title, hit.title);
      assert.ok(hit.signals.length > 0);
    }
  }
  assert.ok(
    findExhibits("Lysandre", false, brumes.id).some((hit) =>
      hit.signals.includes("Correspondance textuelle"),
    ),
  );
});

test("Démo · temps réel, provision et règlement suivent la décision du cabinet", () => {
  for (const treatment of ["charge", "gift", "defer"] as const) {
    const gross = treatment === "charge" ? 36000 : 24000;
    const initial = demoBill(treatment, false, false, 0);
    assert.equal(balance(initial), gross);
    assert.equal(statusOf(initial, initial.date), "À facturer");
    const partial = demoBill(treatment, true, true, installment);
    const letter = partial.lines.find((line) => line.id === "letter")!;
    assert.equal(letter.minutes, 30);
    assert.equal(letter.amount, treatment === "charge" ? 12000 : 0);
    assert.equal(Boolean(letter.reason), treatment !== "charge");
    assert.equal(partial.advances, 10000);
    assert.equal(balance(partial), gross - 10000 - installment);
    assert.equal(statusOf(partial, partial.date), "Règlement partiel");
    const full = demoBill(treatment, true, true, "full");
    assert.equal(balance(full), 0);
    assert.equal(statusOf(full, full.date), "Soldé");
    assert.equal(balance(initial), gross);
  }
});

test("Démo · les notices des régulateurs restent distinctes des extraits de textes", () => {
  assert.deepEqual(publications.map((p) => p.fund).sort(), [
    "AMF",
    "BOFiP",
    "CNIL",
    "EUR-Lex",
  ]);
  for (const item of publications) {
    assert.ok(item.reference && item.search && item.question);
    assert.equal(new URL(item.url).protocol, "https:");
    assert.equal(Boolean(item.text), ["EUR-Lex", "BOFiP"].includes(item.fund));
  }
  const bulletin = publications.find((p) => p.fund === "BOFiP")!;
  assert.ok(bulletin.url.endsWith(bulletin.search + "-20131018"));
});

test("Démo · la demande de pièces reste distincte de l’accord sur les charges", () => {
  assert.ok(decision.url.endsWith("/juri/id/JURITEXT000053430199"));
  assert.match(decision.label, /29 janv\. 2026, n° 24-14\.982/);
  assert.match(quote, /au locataire qui lui en fait la demande/);
  assert.match(
    verriere.works[0].body,
    /nous vous prions de nous adresser les factures de chauffage/,
  );
  assert.match(verriere.works[0].body, /conteste la clé de 15 %/);
  assert.match(verriere.pieces[1].body, /1 200 €/);
});

test("Démo · le préavis dépend de la date de notification prévue dans l’avenant", () => {
  const [contract, amendment] = instruments;
  assert.equal(contract.period, "30 jours");
  assert.equal(amendment.period, "45 jours");
  assert.match(amendment.effect, /1er juin 2027/);
  assert.match(
    amendment.context,
    /notifications à compter du 1er juillet 2027/,
  );
  assert.match(contract.reason, /antérieures au 1er juillet 2027/);
  assert.match(amendment.reason, /à compter du 1er juillet 2027/);
});

test("Démo · une provision non imputée ne réduit pas le solde de la facture rattachée", () => {
  const bill = demoBill("charge", false, true, installment);
  assert.equal(bill.advances, 0);
  assert.ok(!bill.lines.some((line) => line.kind === "advance"));
  assert.equal(balance(bill), 36000 - installment);
  const deducted = demoBill("charge", true, true, installment);
  assert.equal(balance(bill) - balance(deducted), 10000);
  assert.equal(deducted.payments.length, 1);
});
