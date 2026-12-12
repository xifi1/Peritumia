import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { matters, type DemoMatter } from "../src/demo/data";

function piece(matter: DemoMatter, number: number) {
  assert.ok(
    Number.isInteger(number) && number >= 1 && number <= matter.pieces.length,
    `${matter.reference} · pièce n° ${number}`,
  );
  return matter.pieces[number - 1];
}

test("Démo · les extraits, travaux et réponses renvoient aux pièces du dossier", () => {
  for (const matter of matters) {
    assert.ok(
      matter.issues.length && matter.questions.length && matter.works.length,
      matter.title,
    );
    for (const { left, right, title } of matter.issues) {
      assert.notEqual(left.piece, right.piece, title);
      for (const excerpt of [left, right]) {
        const source = piece(matter, excerpt.piece);
        assert.ok(
          excerpt.quote.trim() && source.body.includes(excerpt.quote),
          `${title} · ${source.title}`,
        );
      }
    }
    for (const entry of [...matter.works, ...matter.questions]) {
      assert.ok(entry.refs.length, matter.title);
      assert.equal(new Set(entry.refs).size, entry.refs.length, matter.title);
      for (const number of entry.refs) {
        const source = piece(matter, number);
        if ("date" in entry) assert.ok(source.date <= entry.date, entry.title);
      }
    }
  }
});

test("Démo · chaque analyse relie le droit à des passages exacts et à une suite concrète", () => {
  for (const matter of matters) {
    assert.ok(matter.questions.length >= 2, matter.title);
    for (const {
      question,
      answer,
      refs,
      reasoning,
      action,
      work,
    } of matter.questions) {
      assert.ok(
        answer.trim() && action.trim() && matter.works[work - 1],
        question,
      );
      assert.ok(reasoning.length >= 2, question);
      assert.ok(
        reasoning.some((step) => step.evidence),
        question,
      );
      assert.ok(
        reasoning.some((step) => step.source),
        question,
      );
      for (const { evidence, source, title, text } of reasoning) {
        assert.ok(title.trim() && text.trim(), question);
        if (evidence) {
          assert.ok(refs.includes(evidence.piece), question);
          assert.ok(
            evidence.quote.trim() &&
              piece(matter, evidence.piece).body.includes(evidence.quote),
            title,
          );
        }
        if (source) {
          assert.ok(source.label.trim() && source.rule.trim(), question);
          assert.match(
            source.url,
            /^https:\/\/(?:www\.legifrance\.gouv\.fr\/(?:juri\/id\/JURITEXT|codes\/article_lc\/LEGIARTI)\d+|eur-lex\.europa\.eu\/legal-content\/FR\/TXT\/\?uri=CELEX:32016R0679#art_\d+)$/,
          );
        }
      }
    }
  }
});

test("Démo · les deux projets Rivage reprennent les versions du contrat de qualification", () => {
  const matter = matters.find((m) => m.id === "rivage");
  assert.ok(matter);
  for (const [index, version] of ["a", "b"].entries()) {
    const text = readFileSync(
      `tests/fixtures/qualification/03-comparaison/version-${version}.md`,
      "utf8",
    )
      .replaceAll("\r\n", "\n")
      .replace(/^# [^\n]+\n\n/, "")
      .replace(/^## /gm, "")
      .trim();
    assert.equal(piece(matter, index + 1).body, text);
  }
  assert.equal(matter.issues.length, 6);
});

test("Démo · les dossiers actifs et clos sont cohérents au 12 décembre 2026", () => {
  const snapshot = "2026-12-12";
  const checkDate = (date: string) =>
    assert.equal(new Date(date).toISOString().slice(0, 10), date);
  assert.equal(new Set(matters.map((m) => m.id)).size, matters.length);
  assert.equal(new Set(matters.map((m) => m.reference)).size, matters.length);
  assert.ok(
    matters.some((m) => m.closedAt) && matters.some((m) => !m.closedAt),
  );
  for (const matter of matters) {
    checkDate(matter.updatedAt);
    assert.ok(matter.updatedAt <= snapshot, matter.title);
    for (const file of [...matter.pieces, ...matter.works]) {
      checkDate(file.date);
      assert.ok(file.date <= matter.updatedAt, file.title);
    }
    for (const deadline of matter.deadlines) {
      checkDate(deadline.date);
      assert.ok(deadline.date > snapshot, deadline.title);
    }
    if (matter.closedAt) {
      checkDate(matter.closedAt);
      assert.ok(
        matter.updatedAt <= matter.closedAt && matter.closedAt <= snapshot,
        matter.title,
      );
      assert.equal(matter.deadlines.length, 0);
      assert.ok(
        matter.requests.every((r) => r.received),
        matter.title,
      );
    }
  }
});
