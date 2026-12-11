export type DepositStatus =
  "waiting" | "pending" | "redo" | "accepted" | "closed";
export type DepositItem = {
  id: string;
  label: string;
  state: DepositStatus;
  message: string;
};
export type DepositPortal = {
  expiresAt: string;
  items: (DepositItem & { round: string })[];
};
export type CabinetDeposit = {
  id: string;
  provider: string;
  expiresAt: string;
  revoked: boolean;
  items: (DepositItem & { name: string; receipt: string; size: number })[];
};
export const depositMaxBytes = 20 * 1024 * 1024;
export const depositFormats = ".pdf,.docx,.txt,.jpg,.jpeg,.png";
export const depositLabels: Record<DepositStatus, string> = {
  waiting: "À transmettre",
  pending: "Transmis · en attente de vérification",
  redo: "Nouvelle copie demandée",
  accepted: "Accepté",
  closed: "Demande clôturée",
};
