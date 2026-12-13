export const contractDecisions = {
  pending: "Décision à prendre",
  renew: "Reconduire",
  terminate: "Ne pas reconduire",
} as const;

export type ContractTerms = {
  title: string;
  clause: string;
  page: number;
  renewalOn: string;
  noticeBy: string;
  owner: string;
  decision: keyof typeof contractDecisions;
  notifiedOn: string;
};

export type SignedContract = ContractTerms & {
  id: string;
  matterId: string;
  revision: number;
  signedName: string;
  proofName: string;
};

export function needsContractAction(contract: ContractTerms) {
  return (
    Boolean(contract.noticeBy) &&
    (contract.decision === "pending" ||
      (contract.decision === "terminate" && !contract.notifiedOn))
  );
}

export function contractToday(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
