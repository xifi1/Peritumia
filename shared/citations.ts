import type { PieceReference } from "../src/types";

export type CitationPart = {
  text: string;
  citation?: {
    reference?: PieceReference;
    page: number;
    endPage?: number;
    reason?: string;
  };
};

// Never expand an unchecked span supplied by a model. A range is a single
// reference, and all its pages must have survived the review.
export function citationPages(citation: NonNullable<CitationPart["citation"]>) {
  const { reference, page, endPage = page, reason } = citation;
  if (
    !reference ||
    reason ||
    !Number.isSafeInteger(page) ||
    !Number.isSafeInteger(endPage) ||
    page < 1 ||
    endPage < page ||
    endPage - page >= reference.pages.length
  )
    return [];
  if (page === endPage) return reference.pages.includes(page) ? [page] : [];
  const available = new Set(reference.pages);
  const pages: number[] = [];
  for (let i = page; i <= endPage; i++) {
    if (!available.has(i)) return [];
    pages.push(i);
  }
  return pages;
}

// Resolve only against the sources of this message, never by position in a list.
function resolveCitation(
  name: string,
  page: number,
  references: PieceReference[],
  endPage?: number,
) {
  const clean = (value: string) =>
    value
      .trim()
      .normalize("NFC")
      .replace(/^(\*\*?|__?|`)(.+)\1$/, "$2");
  const label = clean(name);
  const numbered =
    /^(?:pièce\s+(?:n[°º]\s*)?|n[°º]\s*)(\d+)\s*[-–—:·,]\s*(.+)$/i.exec(label);
  const filename = numbered ? clean(numbered[2]) : label;
  const candidates = references.filter(
    (r) =>
      r.name.normalize("NFC") === filename ||
      r.originalName?.normalize("NFC") === filename,
  );
  const reference = candidates.length === 1 ? candidates[0] : undefined;
  const target = { reference, page, endPage };
  const reason =
    candidates.length > 1
      ? "Plusieurs pièces portent ce nom. Ouvrez les pièces du dossier pour vérifier la référence."
      : !reference
        ? "Cette pièce ne figure pas parmi les sources de cette réponse."
        : numbered && reference.number !== Number(numbered[1])
          ? "Le numéro de pièce ne correspond pas au fichier cité."
          : !citationPages(target).length
            ? endPage === undefined
              ? "Cette page ou ce bloc ne figure pas dans le texte extrait de la pièce."
              : "La plage de pages ou de blocs est incorrecte ou incomplète dans les extraits transmis."
            : undefined;
  return { ...target, reason };
}

export function splitPieceCitations(
  text: string,
  references: PieceReference[],
): CitationPart[] {
  const parts: CitationPart[] = [];
  let offset = 0;
  // A group uses one pair of brackets. Keep delimiters as text so copying
  // or exporting a paragraph preserves it, even with a mix of valid/invalid pages.
  const pattern = /`{3}[\s\S]*?`{3}|`[^`\n]*`|\[([^[\]\n]+)\](?!\()/g;
  for (const match of text.matchAll(pattern)) {
    const body = match[1];
    if (!body) continue;
    const group: CitationPart[] = [];
    let start = 0;
    for (const location of body.matchAll(
      /,\s*(?:p(?:p|ages?)?\.?|blocs?)\s*(\d+)(?:\s*[-‐‑–—à]\s*(\d+))?(?:(\s*;\s*)|\s*$)/giu,
    )) {
      const name = body.slice(start, location.index);
      if (!name.trim()) break;
      start = location.index + location[0].length;
      const separator = location[3] ?? "";
      const label = body.slice(location.index, start - separator.length);
      const citation = resolveCitation(
        name,
        Number(location[1]),
        references,
        location[2] === undefined ? undefined : Number(location[2]),
      );
      group.push({ text: name + label, citation });
      if (separator) group.push({ text: separator });
    }
    if (start !== body.length || !group.at(-1)?.citation) continue;
    if (match.index > offset)
      parts.push({ text: text.slice(offset, match.index) });
    if (group.length === 1) parts.push({ ...group[0], text: match[0] });
    else parts.push({ text: "[" }, ...group, { text: "]" });
    offset = match.index + match[0].length;
  }
  if (offset < text.length) parts.push({ text: text.slice(offset) });
  return parts;
}
