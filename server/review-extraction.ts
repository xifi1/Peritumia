import type { Piece } from "../src/types";
import {
  fold,
  type ReviewCell,
  type ReviewColumn,
  type ReviewRow,
} from "../shared/document-review";

const patterns = {
  time: /(?:\d{1,5}|un[e]?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|vingt-quatre)\s+(?:jours?(?:\s+(?:ouvrés|ouvrables|calendaires))?|semaines?|mois|ans?|années?)\b|indéterminée?|sans préavis/iu,
  money:
    /(?:\d{1,3}(?:[ .\u00a0\u202f]\d{3})+|\d{1,16})(?:[,.]\d{1,2})?\s*(?:€|euros?\b|EUR\b|USD\b|CHF\b)|illimitée?/iu,
  date: /\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2}|(?:\d{1,2}|1er)\s+(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\s+\d{4})\b/iu,
};
function matcher(c: ReviewColumn) {
  const keys = c.terms
    .split(/[,;\n]/)
    .map(fold)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  const pattern = keys
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  return {
    column: c,
    regex: new RegExp(
      "(?<![\\p{L}\\p{N}])(?:" + pattern + ")(?![\\p{L}\\p{N}])",
      "gu",
    ),
  };
}

// A period between digits (dates and amounts) stays in the source.
function* windows(text: string) {
  for (const entry of text.matchAll(/[^\n\r;]{1,600}/gu)) {
    let start = 0;
    for (const split of entry[0].matchAll(/[.!?]\s+/gu)) {
      yield {
        line: entry[0].slice(start, split.index! + 1),
        offset: entry.index! + start,
      };
      start = split.index! + split[0].length;
    }
    if (start < entry[0].length)
      yield { line: entry[0].slice(start), offset: entry.index! + start };
  }
}

// The extraction works only on the persisted text. Offsets always refer to the
// unmodified page, including its original punctuation and line endings.
export function extractCells(piece: Piece, columns: ReviewColumn[]): ReviewRow {
  const criteria = columns.map(matcher);
  const results: Record<string, ReviewCell> = Object.fromEntries(
    columns.map((c) => [
      c.id,
      { findings: [], selected: 0, answer: "", state: "open" },
    ]),
  );
  let read = 0;
  for (const page of piece.pages) {
    if (!page.text.trim()) continue;
    read++;
    // Split very long OCR lines into bounded windows, keeping a potential heading
    // and the following line together for an article spread over two paragraphs.
    if (!criteria.length) continue;
    for (const { line, offset } of windows(page.text)) {
      const normalized = fold(line);
      for (const { column, regex } of criteria) {
        const cell = results[column.id];
        if (cell.truncated) continue;
        regex.lastIndex = 0;
        const hit = regex.exec(normalized);
        if (!hit) continue;
        if (cell.findings.length >= 3) {
          cell.truncated = true;
          continue;
        }
        // A second use of the same criterion within one sentence is ambiguous.
        // Keep the passage available for review without declaring a rule met.
        if (regex.test(normalized)) cell.truncated = true;
        let quote = line;
        let value = "";
        if (column.mode === "excerpt")
          value = quote.trim().replace(/\s+/gu, " ").slice(0, 320);
        else {
          const pattern = patterns[column.mode];
          // Map the normalized keyword position to a word in the original line.
          const prefixWords = normalized
            .slice(0, hit.index)
            .trim()
            .split(/\s+/)
            .filter(Boolean).length;
          const before =
            column.mode === "time" &&
            hit[0] === "preavis" &&
            /\bsans $/.test(normalized.slice(0, hit.index));
          const start =
            Array.from(line.matchAll(/\S+/gu))[prefixWords - Number(before)]
              ?.index ?? 0;
          const after = line.slice(start, start + 170);
          value = pattern.exec(after)?.[0] ?? "";
          if (!value && line.length < 90) {
            const next = page.text
              .slice(offset + line.length, offset + line.length + 150)
              .match(/^[\r\n]+[^;\r\n]+/)?.[0];
            if (
              next &&
              /^\s*(?:de\s+|est\s+(?:de\s+)?)?(?:\d|un\b|trois|six|douze|illimit|indétermin)/iu.test(
                next,
              )
            ) {
              value = pattern.exec(next)?.[0] ?? "";
              if (value) quote += next;
            }
          }
        }
        if (cell.findings.some((f) => f.quote === quote)) continue;
        const finding = {
          pieceId: piece.id,
          kind: "piece" as const,
          page: page.number,
          offset,
          quote,
          value: value.replace(/\s+/gu, " "),
        };
        // Prefer a sourced value to an empty heading.
        if (value && !cell.answer) {
          cell.answer = finding.value;
          cell.findings.unshift(finding);
        } else cell.findings.push(finding);
      }
    }
  }
  if (read < piece.pages.length)
    for (const cell of Object.values(results)) cell.incomplete = true;
  return {
    pieceId: piece.id,
    number: piece.number,
    name: piece.label || piece.name,
    read,
    total: piece.pages.length,
    results,
  };
}
