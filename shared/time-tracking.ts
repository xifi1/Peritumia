import type { FeeStatement } from "./matter-fees";
export const idleLimit = 5 * 60_000;

export type TrackedTime = {
  id: string;
  matterId: string;
  title: string;
  label: string;
  revision: number;
  createdAt: number;
  started: number | null;
  elapsed: number;
  lastActivity: number;
  idle: boolean;
};
export function measured(timer: TrackedTime, now: number) {
  const cutoff = timer.lastActivity + idleLimit;
  const extra =
    timer.started === null
      ? 0
      : Math.max(0, Math.min(now, cutoff) - timer.started);
  const idle = timer.idle || (timer.started !== null && now >= cutoff);
  return {
    elapsed: timer.elapsed + extra,
    idle,
    running: timer.started !== null && !idle,
  };
}
export function feeForMinutes(minutes: number, hourly: number) {
  return Math.round((minutes * hourly) / 60);
}
export function serviceBudget(statement: FeeStatement, budget: number | null) {
  const items = statement.entries.filter((row) => row.kind === "service");
  const spent = items.reduce((sum, row) => sum + (row.cents ?? 0), 0);
  return {
    spent,
    missing: items.some((row) => row.cents === null),
    alert: !budget
      ? ""
      : spent > budget
        ? "Budget dépassé"
        : spent === budget
          ? "Budget atteint"
          : spent * 5 >= budget * 4
            ? "Seuil de 80 % atteint"
            : "",
  };
}

export type TimeSettings = {
  revision: number;
  budget: number | null;
  rates: { userId: string; cents: number | null }[];
};
export type TimeData = TimeSettings & {
  canManage: boolean;
  currentUserId: string;
  members: { id: string; name: string }[];
  suggestions: string[];
  statement: FeeStatement;
};
export type TimeStatus = { timer: TrackedTime | null; now: number };
