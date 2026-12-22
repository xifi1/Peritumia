import { citationPages, splitPieceCitations } from "../shared/citations";
import type { PieceReference } from "../src/types";

export type QuotePage = {
  id?: string;
  page: number;
  text: string;
  block?: boolean;
};

export const normalizeQuote = (s: string) =>
  s.normalize("NFC").replace(/[’‘]/g, "'").replace(/\s+/gu, " ").trim();

// Remove paired emphasis in generated text only. Keep identifiers, unmatched
// markers and punctuation in both the quotation and the original evidence.
function fragments(quote: string) {
  return normalizeQuote(quote)
    .replace(
      /(?<![\p{L}\p{N}\\_*])(\*{1,3}|_{1,3})(?![\s_*])(.+?)(?<![\s_*])\1(?![\p{L}\p{N}_*])/gu,
      "$2",
    )
    .split(/\[\s*(?:…|\.{3})\s*\]/u)
    .map((part) => part.trim());
}

const word = /[\p{L}\p{N}\p{M}_]/u;

// A substring inside a different word or amount is not a verbatim match.
function locate(page: string, part: string, from: number) {
  for (
    let start = page.indexOf(part, from);
    start !== -1;
    start = page.indexOf(part, start + 1)
  ) {
    const end = start + part.length;
    if (word.test(part[0]) && word.test(page[start - 1] ?? "")) continue;
    if (word.test(part.at(-1)!) && word.test(page[end] ?? "")) continue;
    if (
      /^\d/u.test(part) &&
      /\d[ .,]$/u.test(page.slice(Math.max(0, start - 2), start))
    )
      continue;
    if (/\d$/u.test(part) && /^[ .,]\d/u.test(page.slice(end, end + 2)))
      continue;
    return start;
  }
  return -1;
}

// A cut must leave actual words on both sides, in order on one reviewed page.
// Never downgrade an omission hiding a negative qualification to a style note.
function matches(page: string, parts: string[]) {
  if (!parts.every((part) => word.test(part))) return false;
  let end = 0;
  for (const [i, part] of parts.entries()) {
    let start = locate(page, part, end);
    if (i === 0 && start === -1) {
      const initial = part[0];
      const alternate =
        initial === initial.toUpperCase()
          ? initial.toLowerCase()
          : initial.toUpperCase();
      if (alternate !== initial && alternate.length === 1)
        start = locate(page, alternate + part.slice(1), 0);
    }
    if (start === -1) return false;
    if (i > 0) {
      const omitted = page.slice(end, start);
      if (
        !omitted.trim() ||
        /\b(?:n'|(?:ne|non|pas|jamais|aucune?s?|sans|ni|nul(?:le)?s?)\b)/iu.test(
          omitted,
        )
      )
        return false;
    }
    end = start + part.length;
  }
  return true;
}

export function reviewQuotes(
  text: string,
  refs: PieceReference[],
  pages: QuotePage[],
) {
  const lines = new Map(
    pages.map((p) => [p.id + "#" + p.page, normalizeQuote(p.text)]),
  );
  const missing = new Set<string>();
  const shortened = new Set<string>();
  for (const [, quote, label] of text.matchAll(
    /«([^«»]{3,1600})»[\s*_.,;:()–—-]{0,20}(\[[^\]\n]{1,800}\])/gu,
  )) {
    const cites = splitPieceCitations(label, refs).filter((p) => p.citation);
    if (!cites.length) continue;
    const parts = fragments(quote);
    const found = cites.some(({ citation: c }) => {
      if (!c?.reference || c.reason) return false;
      const { id } = c.reference;
      return citationPages(c).some((number) => {
        const page = lines.get(id + "#" + number);
        return page && matches(page, parts);
      });
    });
    if (!found) missing.add(label);
    else if (parts.length > 1) shortened.add(label);
  }
  return { missing: [...missing], shortened: [...shortened] };
}

export function quoteIssues(
  text: string,
  refs: PieceReference[],
  pages: QuotePage[],
) {
  return reviewQuotes(text, refs, pages).missing;
}
