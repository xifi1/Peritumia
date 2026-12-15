import type { DeadlineMembers } from "./deadlines";
import type { VersionLink } from "./matter-notes";

export type ClosurePoint = {
  key: string;
  kind: "deadline" | "request" | "check" | "receipt" | "thread";
  reason?: string;
  label: string;
  revision?: number;
  version?: VersionLink;
  restrictedToCurrentUser?: boolean;
  assigneeId?: string;
  assigneeName?: string;
};

export type ClosureEvent = {
  action: "close" | "reopen";
  author: string;
  at: string;
  assignments: ClosurePoint[];
};

export type ClosureReview = DeadlineMembers & {
  closed: boolean;
  snapshot: string;
  points: ClosurePoint[];
  receipts: string[];
  history: ClosureEvent[];
};
