export const approvalLabels = {
  pending: "Visa demandé",
  approved: "Bon à envoyer",
  corrections: "Corrections demandées",
  cancelled: "Demande retirée",
} as const;

export type ApprovalState = keyof typeof approvalLabels;

export type VersionApproval = {
  id: string;
  draftId: string;
  versionId: string;
  requesterId: string;
  requesterName: string;
  reviewerId: string;
  reviewerName: string;
  delegated?: boolean;
  originalReviewerName?: string;
  requestedAt: string;
  state: ApprovalState;
  decidedAt: string | null;
  comment: string;
};

export type ApprovalHistory = {
  shared: boolean;
  requiredApprovals?: number;
  candidates: { id: string; name: string }[];
  requests: VersionApproval[];
};

export type AssignedApproval = {
  delegatedFor?: string;
  draftId: string;
  versionId: string;
  versionNumber: number;
  title: string;
  requesterName: string;
};
