import type { FeeEntry } from "./matter-fees";
import type { PortalEvent } from "./client-portal";
import type { SignedContract } from "./signed-contracts";
import type { Batch } from "./prebilling";

export type CabinetMatter = {
  clientId: string | null;
  id: string;
  title: string;
  reference: string;
  client: string;
  contacts: string;
  closed: boolean;
  shared: boolean;
};

export type CabinetDirectory = {
  trialReceipts: boolean;
  admin: boolean;
  canDelegate: boolean;
  matters: CabinetMatter[];
};

export type FeeSummary = {
  matterId: string;
  charges: number;
  missing: number;
  provisions: number;
  awaitingInvoice: number;
  unpaid: number;
  overdue: number;
};

export type ClientRecord = {
  matterId: string;
  fees?: FeeSummary;
  contracts: Pick<SignedContract, "title" | "id" | "noticeBy" | "owner">[];
  exchanges: (PortalEvent & { recipient: string })[];
  messages: { id: string; title: string; date: string; sender: string }[];
};

export type CabinetAccount = FeeSummary & {
  revision: number;
  lines: (Pick<FeeEntry, "date" | "label" | "kind" | "cents" | "id"> & {
    deferred: boolean;
  })[];
  bills: (Pick<
    Batch,
    "id" | "number" | "date" | "invoice" | "payments" | "client"
  > & {
    balance: number;
  })[];
};

export type CoverageTasks = { deadlines: boolean; approvals: boolean };
export type Coverage = {
  circular?: CoverageTasks;
  accessLost?: CoverageTasks;
  id: string;
  matterId: string;
  outgoing: boolean;
  colleague: string;
  start: string;
  end: string;
  deadlines: boolean;
  approvals: boolean;
  cancelled: boolean;
};

export type CoverageGap = {
  coverageId: string;
  matterId: string;
  draftId: string;
  versionId: string;
  versionNumber: number;
  title: string;
  requestedAt: string;
  alternatives: string[];
};
export type Absences = {
  gaps: CoverageGap[];
  candidates: {
    id: string;
    name: string;
    email: string;
    matterIds: string[];
    blocked: { matterId: string; title: string }[];
  }[];
  periods: Coverage[];
};

// A name is a search key only. It never grants access or merges records.
export const clientKey = (name: string) =>
  name.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("fr");
