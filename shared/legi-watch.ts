import type { LegiArticle } from "./legi";

export type WatchDecision = {
  choice: string;
  applicableDate: string;
  reason: string;
  reviewer: string;
  decidedAt: string;
};
export type WatchAlert = {
  draftId: string;
  versionId: string;
  versionNumber: number;
  document: string;
  matterId: string;
  matter: string;
  articleId: string;
  reference: string;
  changeId: string;
  exportDate: string;
  previousDate: string;
  unavailable: boolean;
  decision?: WatchDecision;
};
export type WatchComparison = {
  corpusRevision: string;
  before: LegiArticle;
  after: LegiArticle | null;
  successors: (LegiArticle["versions"][number] & { available: boolean })[];
};
