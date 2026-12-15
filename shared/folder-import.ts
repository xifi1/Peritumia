export const pieceCategories = [
  "Contrats",
  "Factures et paiements",
  "Correspondances",
  "Écritures",
  "Décisions",
  "Justificatifs",
  "À classer",
] as const;
export type PieceCategory = (typeof pieceCategories)[number];

const rules: [RegExp, PieceCategory][] = [
  [/jugement|ordonnance|arret\b|decision|sentence/, "Décisions"],
  [
    /factur|reglement|paiement|acompte|devis|virement|releve|honorair/,
    "Factures et paiements",
  ],
  [/contrat|bail|avenant|convention|accord|mandat/, "Contrats"],
  [
    /courri|mail|lettre|echange|correspondance|mise en demeure/,
    "Correspondances",
  ],
  [/assignation|conclusion|requete|memoire|ecriture/, "Écritures"],
  [
    /attestation|certificat|justificatif|preuve|rec[eu]|constat|livraison/,
    "Justificatifs",
  ],
];

export function suggestCategory(path: string): PieceCategory {
  // A precise filename takes precedence over a more general directory.
  for (const segment of path.split("/").reverse()) {
    const term = segment
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .replace(/[-_]+/g, " ");
    const match = rules.find(([pattern]) => pattern.test(term));
    if (match) return match[1];
  }
  return "À classer";
}

export function importIssue(path: string, size: number) {
  const segments = path.split("/");
  const name = segments.at(-1)!;
  if (
    segments.some(
      (s) =>
        !s.trim() ||
        s === "." ||
        s === ".." ||
        /[\\:\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(s),
    ) ||
    new TextEncoder().encode(path).length > 1024 ||
    name.length > 255
  )
    return "Chemin trop long ou invalide";
  if (segments.some((s) => s.startsWith(".") || s.startsWith("~$")))
    return "Fichier masqué ou temporaire";
  if (!/\.(pdf|docx|txt|md)$/i.test(name)) return "Format non pris en charge";
  if (!size) return "Fichier vide";
  if (size > 20 * 1024 * 1024) return "Plus de 20 Mo";
  return "";
}

export type ImportedFolderPiece = {
  sourcePath?: string;
  category: PieceCategory;
};
