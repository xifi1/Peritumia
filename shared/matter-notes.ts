export type PiecePassage = {
  kind: "piece";
  pieceId: string;
  page: number;
  offset: number;
  quote: string;
};
export type VersionLink = {
  kind: "version";
  draftId: string;
  versionId: string;
};
export type NoteSource = PiecePassage | VersionLink;
export const factStatuses = ["Établi", "Allégué", "Contesté"] as const;
export const proofRoles = ["À vérifier", "Confirme", "Contredit"] as const;
export type FactEvidence = {
  role: (typeof proofRoles)[number];
  source: PiecePassage;
};
export const checkTypes = [
  "Justificatif manquant",
  "Réserve de relecture",
  "Question ouverte",
] as const;
export type Fact = {
  kind: "fact";
  text: string;
  date: string;
  status: (typeof factStatuses)[number];
  people?: string;
  evidence?: FactEvidence[];
  source: PiecePassage | null;
};
export type Check = {
  kind: "check";
  text: string;
  category: (typeof checkTypes)[number];
  resolved: boolean;
  source: NoteSource | null;
};
export type NoteContent = Fact | Check;
export type MatterNote = NoteContent & { id: string; revision: number };

export function newMatterNote(
  kind: NoteContent["kind"],
  source: PiecePassage | null = null,
): NoteContent {
  return kind === "fact"
    ? { kind, text: "", date: "", status: "Allégué", source }
    : { kind, text: "", category: "Question ouverte", resolved: false, source };
}
