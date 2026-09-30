import type { PieceReference } from "../src/types";
export type CitationPart = {
  text: string;
  citation?: { reference?: PieceReference; page: number; reason?: string };
};
export function splitPieceCitations(
  text: string,
  references: PieceReference[],
): CitationPart[] {
  const pattern = /\[([^\]\n]+),\s*p(?:age)?\.?\s*(\d+)\]/gi;
  const parts: CitationPart[] = [];
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index! > offset)
      parts.push({ text: text.slice(offset, match.index) });
    const name = match[1].trim().normalize("NFC");
    const candidates = references.filter(
      (r) =>
        r.name.normalize("NFC") === name ||
        r.originalName?.normalize("NFC") === name,
    );
    const page = Number(match[2]);
    const reference = candidates.length === 1 ? candidates[0] : undefined;
    const reason =
      candidates.length > 1
        ? "Plusieurs pièces portent ce nom. Ouvrez les pièces du dossier pour vérifier la référence."
        : !reference
          ? "Cette pièce ne figure pas parmi les sources de cette réponse."
          : !reference.pages.includes(page)
            ? "Cette page ne figure pas dans le texte extrait de la pièce."
            : undefined;
    parts.push({ text: match[0], citation: { reference, page, reason } });
    offset = match.index! + match[0].length;
  }
  if (offset < text.length) parts.push({ text: text.slice(offset) });
  return parts;
}
