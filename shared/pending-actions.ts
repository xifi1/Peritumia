export type PendingAction = {
  delegatedFor?: string;
  matterId: string;
  matterTitle: string;
  title: string;
} & (
  | { kind: "procedure"; id: string }
  | { kind: "deadline"; id: string; dueDate: string }
  | { kind: "contract"; id: string; contractId: string; dueDate: string }
  | { kind: "deposit"; id: string; receipt: string; receivedAt: string | null }
  | {
      kind: "approval";
      uncovered?: boolean;
      draftId: string;
      versionId: string;
      versionNumber: number;
      requestedAt: string;
    }
);
