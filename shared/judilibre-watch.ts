import type {
  JudilibreDecision,
  JudilibreHit,
  JudilibreQuery,
  JudilibreStatus,
} from "./judilibre";
import { compareCitation, type LegalRef } from "./citation-audit";
import {
  judilibreChambers,
  judilibreJurisdictions,
  judilibreSolutions,
} from "./judilibre";

export type WatchEnvironment = JudilibreStatus["environment"];
export type WatchCriteria = Pick<
  JudilibreQuery,
  "query" | "jurisdiction" | "chamber" | "solution" | "dateStart" | "dateEnd"
>;
export const watchCriteriaKeys = [
  "query",
  "jurisdiction",
  "chamber",
  "solution",
  "dateStart",
  "dateEnd",
] as const;
export type WatchRun = {
  id: string;
  at: string;
  criteria: WatchCriteria;
  environment: WatchEnvironment;
  page: number;
  returned: number;
  total: number;
  hasMore: boolean;
  added: number;
};
export type CaseWatch = {
  id: string;
  title: string;
  revision: number;
  criteria: WatchCriteria;
  archived: boolean;
  unread: number;
  count: number;
  latest?: WatchRun;
};
export type WatchItem = {
  decision: JudilibreHit;
  environment: WatchEnvironment;
  firstSeen: string;
  lastSeen: string;
  readAt: string | null;
  firstRun: string;
};
export type WatchView = {
  watches: CaseWatch[];
  selected?: {
    id: string;
    items: WatchItem[];
    page: number;
    total: number;
    unreadOnly: boolean;
    history: WatchRun[];
    historyPage: number;
    historyCount: number;
    run?: WatchRun;
  };
  configured: boolean;
  environment: WatchEnvironment;
  readOnly: boolean;
};
export const watchLocalPageSize = 10;
export const watchRemotePageSize = 20;

export const docketPattern =
  /^(?:\d{2}-\d{2}\.\d{3}|ECLI:FR:[A-Z0-9]{2,12}:\d{4}:[A-Z0-9.]{3,48}(?<!\.))$/;
export function matchesDocket(
  reference: string,
  hit: Pick<JudilibreHit, "ecli" | "number">,
) {
  if (!docketPattern.test(reference)) return false;
  if (reference.startsWith("ECLI:"))
    return hit.ecli?.trim().toUpperCase() === reference;
  const digits = reference.replace(/\D/g, "");
  return [
    ...hit.number.matchAll(/\b\d{2}\s*[-‐‑‒–—−﹣－]?\s*\d{2}[.\s]?\d{3}\b/g),
  ].some((m) => m[0].replace(/\D/g, "") === digits);
}
export function compareJudilibreDecision(
  reference: LegalRef,
  decision: JudilibreDecision,
) {
  // A decision may cite another docket in its body. Check identity against
  // metadata only, then search for the quote exclusively in the body.
  if (!matchesDocket(reference.query, decision)) return;
  return compareCitation(
    { ...reference, query: "" },
    JSON.stringify({ text: decision.text }),
    "decision",
  );
}
export function describeWatch(conditions: WatchCriteria) {
  return [
    conditions.query,
    judilibreJurisdictions[conditions.jurisdiction ?? "cc"],
    conditions.chamber && judilibreChambers[conditions.chamber],
    conditions.solution && judilibreSolutions[conditions.solution],
    conditions.dateStart &&
      "depuis le " + conditions.dateStart.split("-").reverse().join("/"),
    conditions.dateEnd &&
      "jusqu’au " + conditions.dateEnd.split("-").reverse().join("/"),
  ]
    .filter(Boolean)
    .join(" · ");
}
