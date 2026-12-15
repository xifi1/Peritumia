import type { Piece } from "../src/types";
import type { Fact, PiecePassage } from "./matter-notes";
import type { PleadingSet } from "./litigation";

export function plain(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const months =
  "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre".split(
    " ",
  );
export function datesOf(text: string) {
  const found = new Set<string>();
  for (const match of plain(text).matchAll(
    /\b(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})(?:er)?[ ./\-](\d{1,2}|[a-z]{3,9})[ ./\-](\d{4}))\b/g,
  )) {
    const year = match[1] || match[6];
    const month = Number(match[2] || match[5]) || months.indexOf(match[5]) + 1;
    const day = Number(match[3] || match[4]);
    const date =
      year +
      "-" +
      String(month).padStart(2, "0") +
      "-" +
      String(day).padStart(2, "0");
    if (
      month &&
      day &&
      Number(year) >= 1000 &&
      new Date(Date.UTC(+year, month - 1, day)).toISOString().startsWith(date)
    )
      found.add(date);
  }
  return [...found];
}
// Keep the sign and separators until the caller has decided whether the
// notation is safe to reuse. Never parse a suffix of a malformed amount.
export function euroTokens(text: string) {
  const clean = plain(text);
  // A breakdown can omit the currency on each term of an addition.
  const withUnits = /€|\beuros?\b|\beur\b/.test(clean)
    ? clean.replace(
        /\b\d+(?:[ .]\d{3})*(?:,\d{1,2})?(?:\s*\+\s*\d+(?:[ .]\d{3})*(?:,\d{1,2})?)+/g,
        (sum, offset) =>
          sum.split(/\s*\+\s*/).join(" € et ") +
          (/^\s*(?:€|eur)/.test(clean.slice(offset + sum.length)) ? "" : " €"),
      )
    : clean;
  return [
    ...withUnits.matchAll(
      /(?:^|[^\d.,'’\s+\-–—−(]|[.,] ) *([+\-–—−(]?) *(\d{1,3}(?: \d{3})+|\d{1,3}(?:\.\d{3})+|\d+)(?:([,.])(\d{1,2}))? *(?:€|euros?\b|eur\b)/g,
    ),
  ].map((m) => ({
    sign: m[1],
    whole: m[2].replace(/[ .]/g, ""),
    separator: m[3],
    decimal: m[4],
  }));
}
export function amounts(text: string) {
  return euroTokens(text).map(
    ({ sign, whole, decimal }) =>
      (sign && sign !== "+" ? "-" : "") +
      whole +
      "." +
      (decimal ?? "").padEnd(2, "0"),
  );
}
function different(a: string[], b: string[]) {
  if (!a.length || !b.length) return false;
  const left = new Set(a),
    right = new Set(b);
  return left.size !== right.size || [...left].some((x) => !right.has(x));
}
export function differences(a: string, b: string) {
  const out: string[] = [];
  if (different(datesOf(a), datesOf(b))) out.push("Dates différentes");
  if (different(amounts(a), amounts(b))) out.push("Montants différents");
  return out;
}
export function factWarnings(fact: Fact) {
  const alerts = new Set<string>();
  const quotes = [
    fact.text,
    ...(fact.source ? [fact.source.quote] : []),
    ...(fact.evidence ?? []).map((e) => e.source.quote),
  ];
  if (fact.evidence?.some((e) => e.role === "Contredit"))
    alerts.add("Preuve contraire signalée");
  let amountsSeen: string[] = [];
  let datesSeen: string[] = fact.date ? [fact.date] : [];
  for (const quote of quotes) {
    const money = amounts(quote),
      dates = datesOf(quote);
    if (different(datesSeen, dates)) alerts.add("Dates différentes");
    if (different(amountsSeen, money)) alerts.add("Montants différents");
    if (!amountsSeen.length) amountsSeen = money;
    if (!datesSeen.length) datesSeen = dates;
  }
  return [...alerts];
}

export function* passages(pieces: Piece[]): Generator<PiecePassage> {
  for (const piece of pieces) {
    for (const page of piece.pages) {
      for (const sentence of page.text.matchAll(/[^\r\n]+/g)) {
        for (const chunk of sentence[0].matchAll(
          /.{1,900}?(?:[.!?;](?=\s)|$)|.{1,900}/g,
        )) {
          const quote = chunk[0].trim();
          if (quote.length < 5) continue;
          yield {
            kind: "piece",
            pieceId: piece.id,
            page: page.number,
            quote,
            offset: sentence.index! + chunk.index! + chunk[0].indexOf(quote),
          };
        }
      }
    }
  }
}

export function datedPassages(pieces: Piece[]) {
  const events: { source: PiecePassage; date: string }[] = [];
  for (const source of passages(pieces)) {
    for (const date of datesOf(source.quote)) {
      events.push({ date, source });
      if (events.length >= 300) return events;
    }
  }
  return events;
}

const stop = new Set(
  "dans avec cette etait avoir elle cela pour nous demande fondement ainsi condamner titre somme sera vers selon leurs euros plus dont article code civil partie societe monsieur madame cour tribunal sous sans".split(
    " ",
  ),
);
function tokens(text: string) {
  return new Set(
    (plain(text).match(/[a-z]{4,}|\d{3,}/g) ?? []).filter((s) => !stop.has(s)),
  );
}
function score(a: Set<string>, b: Set<string>) {
  let common = 0;
  for (const word of a) if (b.has(word)) common++;
  return common >= 2 ? (2 * common) / (a.size + b.size) : 0;
}
export function pleadingProposals(piece: Piece, previous?: PleadingSet) {
  const previousPoints =
    previous?.points.map((p) => ({
      p,
      words: tokens(p.source?.quote || p.title),
    })) ?? [];
  const proposals = [];
  for (const source of passages([piece])) {
    const raw = plain(source.quote);
    const category =
      /\b(?:demand\w*|sollicit\w*|condamn\w*|ordonner|dire et juger|declarer|debout\w*|rejeter|prononcer|enjoindre|fixer|annuler|constater|resilier|allouer|infirmer|confirmer|pretention\w*)\b/.test(
        raw,
      )
        ? "Demande"
        : /\b(?:moyens?|soutient|pretend|invoque|reproche|allegue|conteste|fait valoir|affirme|expose|attendu|manquement|responsabilite|prescription|irrecevabilite|nullite|aux termes|en vertu|en application|fondement|article)\b/.test(
              raw,
            )
          ? "Moyen"
          : "";
    if (!category) continue;
    const words = tokens(raw);
    const prior = previousPoints
      .map(({ words: b, p }) => ({
        p,
        score: p.source?.quote === source.quote ? 1 : score(words, b),
      }))
      .sort((a, b) => b.score - a.score)[0];
    const old = prior && prior.score >= 0.4 ? prior.p : undefined;
    proposals.push({
      source,
      category,
      old,
      title: old?.title || category + " · " + source.quote.slice(0, 350),
    });
    if (proposals.length >= 150) break;
  }
  return proposals;
}

export function supportingPassages(source: PiecePassage, pieces: Piece[]) {
  const terms = tokens(source.quote);
  if (terms.size < 2) return [];
  const best = new Map<string, { source: PiecePassage; score: number }>();
  let examined = 0;
  for (const candidate of passages(pieces)) {
    if (++examined > 25000) break;
    const similarity = score(terms, tokens(candidate.quote));
    if (
      similarity >= 0.2 &&
      similarity > (best.get(candidate.pieceId)?.score ?? 0)
    )
      best.set(candidate.pieceId, { source: candidate, score: similarity });
  }
  return [...best.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((x) => x.source);
}
