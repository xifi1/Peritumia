import {
  fold,
  initialColumns,
  isRule,
  type CabinetRule,
  type ReviewColumn,
} from "./document-review";
import { patterns } from "./review-patterns";
import type {
  ContractSource,
  ContractPage,
  ContractDocument,
  ContractObligation,
} from "./contract-obligations";

const standard: ReviewColumn[] = [
  ...initialColumns,
  {
    id: "amount",
    title: "Prix",
    terms: "prix, tarif, montant, redevance, honoraires",
    mode: "money",
  },
  {
    id: "renewal",
    title: "Reconduction",
    terms: "reconduction, renouvellement, reconduit, renouvelé",
    mode: "excerpt",
  },
  {
    id: "termination",
    title: "Résiliation",
    terms: "résiliation, résilier, résolu, résolution",
    mode: "excerpt",
  },
  {
    id: "confidentiality",
    title: "Confidentialité",
    terms: "confidentialité, confidentiel, confidentielles, confidentiels",
    mode: "excerpt",
  },
  {
    id: "assignment",
    title: "Cession",
    terms: "cession, céder, transférer",
    mode: "excerpt",
  },
];
export function contractCriteria(rules: CabinetRule[]) {
  return [
    ...rules,
    ...standard.filter(
      (c) => !rules.some((r) => fold(r.title) === fold(c.title)),
    ),
  ];
}
const numbers: Record<string, string> = {
  un: "1",
  une: "1",
  deux: "2",
  trois: "3",
  quatre: "4",
  cinq: "5",
  six: "6",
  sept: "7",
  huit: "8",
  neuf: "9",
  dix: "10",
  onze: "11",
  douze: "12",
  quinze: "15",
  vingt: "20",
  "vingt-quatre": "24",
  trente: "30",
  quarante: "40",
  cinquante: "50",
  soixante: "60",
  "quatre-vingt-dix": "90",
};
const durations =
  /(?<![\p{L}\p{N}.,-])(?:\d{1,5}|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|quinze|vingt|vingt-quatre|trente|quarante|cinquante|soixante|quatre-vingt-dix)\s+(?:jours?(?:\s+(?:ouvrés?|ouvrables?|calendaires?))?|semaines?|mois|ans?|années?)(?![\p{L}\p{N}])|indéterminée?|sans préavis/giu;
// Keep the full passage when the extracted unit accounts for only part of
// the quantity. A replacement must never leave e.g. « et demi » behind.
function partialDuration(quote: string, value: RegExpMatchArray) {
  const start = value.index ?? 0;
  const before = fold(quote.slice(0, start));
  const after = fold(quote.slice(start + value[0].length));
  return (
    /\p{N}|\b(?:demie?s?|quarts?|tiers|moitie|fraction|virgule|point)\b/u.test(
      before + " " + after,
    ) ||
    /\b(?:vingt|trente|quarante|cinquante|soixante|cents?|mille|et|ou)$/u.test(
      before,
    ) ||
    /^[\s,+(–—-]*(?:(?:et|plus|moins|ou|a|avec)\s+)?(?:une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente|quarante|cinquante|soixante|cents?|mille)\b/u.test(
      after,
    )
  );
}
// A standalone amount cannot represent tax treatment, recurrence or a
// unit price. Leave those clauses to the reviewer, including in Word.
function qualifiedPrice(line: string) {
  return (
    /%|\b(?:h\.?\s?t(?:va)?|t\.?\s?t\.?\s?c|t\.?\s?v\.?\s?a|taxes?|charges?|net(?:te)?s?|bruts?)\b/u.test(
      line,
    ) ||
    /[/⁄]|\b(?:par|chaque|tous les|toutes les|heures?|jours?|semaines?|mois|trimestres?|semestres?|ans?|annees?|unitaire\w*|forfait\w*|echeance\w*)\b/u.test(
      line,
    ) ||
    /\b(?:[a-z]*(?:mensuel|trimestriel|semestriel|annuel)|hebdomadaire|journalier|quotidien|horaire)\w*\b/u.test(
      line,
    )
  );
}
function normalized(value: string, column: ReviewColumn) {
  const v = fold(value);
  if (column.mode === "time")
    return v.replace(/^[a-z-]+(?= )/, (word) => numbers[word] ?? word);
  if (column.mode === "money")
    return v.replace(/\s/g, "").replace(/(?:euros?|€)$/, "eur");
  return v;
}
export type ContractHit = {
  source: ContractSource;
  value: string;
  position: "preferred" | "fallback" | "exception" | "unknown";
  ambiguous: boolean;
  valueOffset: number;
};
export function findTerms(
  column: ReviewColumn,
  documentId: string,
  pages: ContractPage[],
  max = 30,
) {
  const terms = column.terms
    .split(/[,;\n]/)
    .map(fold)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  const hits: ContractHit[] = [];
  if (!terms.length) return { hits, truncated: false };
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(
    "(?<![\\p{L}\\p{N}])(?:" + escaped.join("|") + ")(?![\\p{L}\\p{N}])",
    "gu",
  );
  for (const page of pages) {
    for (const sentence of page.text.matchAll(/[^;\r\n]{1,1400}/gu)) {
      // Preserve source offsets, including nonbreaking spaces and punctuation.
      for (const match of sentence[0].matchAll(/.+?(?:[.!?](?=\s+|$)|$)/gu)) {
        const quote = match[0].trim();
        if (!quote) continue;
        const line = fold(quote);
        const keys = Array.from(line.matchAll(regex));
        if (!keys.length) continue;
        if (hits.length >= max) return { hits, truncated: true };
        const offset = sentence.index + match.index + match[0].indexOf(quote);
        const values =
          column.mode === "excerpt"
            ? []
            : Array.from(
                quote.matchAll(
                  column.mode === "time"
                    ? durations
                    : new RegExp(patterns[column.mode].source, "giu"),
                ),
              );
        const partialNumber =
          values.length === 1 &&
          ((column.mode === "time" && partialDuration(quote, values[0])) ||
            (column.mode === "money" && qualifiedPrice(line)));
        const value =
          column.mode === "excerpt"
            ? quote
            : values.length === 1 && !partialNumber
              ? values[0][0]
              : "";
        const ambiguous =
          keys.length > 1 ||
          !value ||
          (column.mode !== "excerpt" &&
            /\b(?:sauf|hors|minimum|maximum|au moins|au plus|plus de|moins de|ne|pas|entre|ou|environ|plafond)\b/u.test(
              line,
            ));
        const same = (other: string) =>
          !!other && normalized(value, column) === normalized(other, column);
        const position =
          !isRule(column) || ambiguous
            ? "unknown"
            : same(column.preferred)
              ? "preferred"
              : same(column.fallback)
                ? "fallback"
                : "exception";
        hits.push({
          source: { documentId, page: page.number, quote, offset },
          position,
          value,
          ambiguous,
          valueOffset: values[0]?.index ?? 0,
        });
      }
    }
  }
  return { hits, truncated: false };
}

export function proposal(hit: ContractHit, replacement: string) {
  const { source, valueOffset, value } = hit;
  if (
    !value ||
    hit.ambiguous ||
    /^(?:sans préavis|indéterminée?|illimitée?)$/iu.test(value) ||
    !replacement ||
    source.quote.slice(valueOffset, valueOffset + value.length) !== value
  )
    return;
  return (
    source.quote.slice(0, valueOffset) +
    replacement +
    source.quote.slice(valueOffset + value.length)
  );
}

type Pages = { document: ContractDocument; pages: ContractPage[] };
export function compareTerms(
  column: ReviewColumn,
  documents: Pages[],
  obligations: ContractObligation[],
) {
  let incomplete = false;
  const hits = documents.flatMap(({ document, pages }) => {
    const scan = findTerms(column, document.id, pages);
    if (
      scan.truncated ||
      pages.length !== document.pages ||
      pages.some((p) => !p.text.trim())
    )
      incomplete = true;
    return scan.hits.map((hit) => {
      const s = hit.source;
      const obligation = obligations.find(
        (o) =>
          o.source.documentId === s.documentId &&
          o.source.page === s.page &&
          o.source.offset === s.offset &&
          o.source.quote === s.quote,
      );
      return { ...hit, document, obligation };
    });
  });
  const retained = hits.filter((h) => h.obligation?.status !== "superseded");
  const values = new Set(
    retained.map((h) => normalized(h.value, column)).filter(Boolean),
  );
  const differs = values.size > 1;
  const uncertain =
    differs ||
    incomplete ||
    !retained.length ||
    retained.some((h) => h.ambiguous);
  const outside = retained.some((h) => h.position === "exception");
  return {
    hits,
    incomplete,
    differs,
    uncertain,
    outside,
    summary: uncertain ? "" : retained[0].value,
  };
}
