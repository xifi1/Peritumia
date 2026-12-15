import type { PiecePassage } from "./matter-notes";
import { dayInParis } from "./prebilling";

export const replyStatuses = [
  "À traiter",
  "En préparation",
  "Répondu",
] as const;
export type ReplyStatus = (typeof replyStatuses)[number];
export type PleadingPoint = {
  id: string;
  title: string;
  source: PiecePassage | null;
  reply: string;
  evidenceId: string | null;
  evidenceSource?: PiecePassage | null;
  status: ReplyStatus;
};
export type PleadingSet = {
  id: string;
  revision: number;
  title: string;
  date: string;
  pieceId: string;
  points: PleadingPoint[];
};
export type Performance = {
  id: string;
  date: string;
  note: string;
  proofId: string | null;
  cents: number | null;
  completed: boolean;
};
export type Obligation = {
  id: string;
  revision: number;
  title: string;
  source: PiecePassage;
  debtor: string;
  beneficiary: string;
  cents: number | null;
  performances: Performance[];
};
export type LitigationState = {
  sets: PleadingSet[];
  obligations: Obligation[];
};

export function pointChange(point: PleadingPoint, previous?: PleadingSet) {
  if (!previous) return "";
  const old = previous.points.find((p) => p.id === point.id);
  if (!old) return "Nouveau";
  if (!point.source) return "À vérifier dans ce jeu";
  if (point.title !== old.title || point.source.quote !== old.source?.quote)
    return "Modifié";
  return "Repris";
}

export function remainingCents(
  obligation: Pick<Obligation, "cents" | "performances">,
  through = dayInParis(),
) {
  if (obligation.cents === null) return null;
  return obligation.performances.reduce(
    (due, item) => due - (item.date <= through ? (item.cents ?? 0) : 0),
    obligation.cents,
  );
}
export function executionStatus(obligation: Obligation) {
  const today = dayInParis();
  if (obligation.cents !== null && remainingCents(obligation, today) === 0)
    return "Soldée";
  if (
    obligation.cents === null &&
    obligation.performances.some((p) => p.completed && p.date <= today)
  )
    return "Exécutée";
  if (obligation.performances.some((p) => p.date <= today))
    return obligation.cents === null ? "En cours" : "Partiellement réglée";
  return "En attente";
}
