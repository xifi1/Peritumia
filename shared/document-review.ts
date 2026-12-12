import type { PiecePassage } from "./matter-notes";

export const modes = {
  excerpt: "Passage",
  time: "Durée ou délai",
  money: "Montant",
  date: "Date",
} as const;
export type ReviewColumn = {
  id: string;
  title: string;
  terms: string;
  mode: keyof typeof modes;
};
export type CabinetRule = ReviewColumn & {
  preferred: string;
  fallback: string;
  clause: { id: string; revision: number } | null;
};
export const initialColumns: ReviewColumn[] = [
  {
    id: "duration",
    title: "Durée",
    terms: "durée, durée initiale",
    mode: "time",
  },
  {
    id: "notice",
    title: "Préavis",
    terms: "préavis, délai de prévenance",
    mode: "time",
  },
  {
    id: "liability",
    title: "Responsabilité",
    terms: "responsabilité, indemnisation",
    mode: "excerpt",
  },
];
export const exampleRule: CabinetRule = {
  id: "",
  title: "Préavis de résiliation",
  terms: "préavis, délai de prévenance",
  mode: "time",
  preferred: "3 mois",
  fallback: "6 mois",
  clause: null,
};
export const cellStates = {
  open: "À relire",
  verified: "Validé",
  pending: "Dérogation demandée",
  approved: "Dérogation accordée",
  refused: "Dérogation refusée",
} as const;
export type Finding = PiecePassage & { value: string };
export type CellAction = {
  name: string;
  userId: string;
  at: string;
  note: string;
};
export type ReviewCell = {
  findings: Finding[];
  truncated?: boolean;
  incomplete?: boolean;
  selected: number;
  answer: string;
  state: keyof typeof cellStates;
  request?: CellAction;
  decision?: CellAction;
};
export type ReviewRow = {
  pieceId: string;
  number?: number;
  name: string;
  read: number;
  total: number;
  results: Record<string, ReviewCell>;
};
export type ReviewSheet = {
  revision: number;
  applied: number;
  columns: ReviewColumn[];
  rules: CabinetRule[];
  rows: ReviewRow[];
};
export type ReviewData = {
  admin: boolean;
  canExport: boolean;
  sheet: ReviewSheet;
  policy: { revision: number; rules: CabinetRule[] };
};
export const isRule = (column: ReviewColumn): column is CabinetRule =>
  "preferred" in column;
export function isFinal(cell: ReviewCell) {
  return cell.state === "verified" || cell.state === "approved";
}
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .trim();
export const ruleLabels = {
  preferred: "Position souhaitée",
  fallback: "Repli admis",
  exception: "Hors règle",
  unknown: "À déterminer",
} as const;
export function ruleMatch(rule: CabinetRule, cell: ReviewCell) {
  // A manual rewrite or several inconsistent readings must not bypass review.
  const source = cell.findings[cell.selected];
  if (!source?.value || cell.incomplete || cell.truncated) return "unknown";
  const value = fold(source.value);
  if (
    value !== fold(cell.answer) ||
    cell.findings.some((f) => fold(f.value) !== value)
  )
    return "exception";
  if (value === fold(rule.preferred)) return "preferred";
  if (rule.fallback && value === fold(rule.fallback)) return "fallback";
  return "exception";
}
export function needsApproval(rule: ReviewColumn, cell: ReviewCell) {
  return (
    isRule(rule) && ["exception", "unknown"].includes(ruleMatch(rule, cell))
  );
}
