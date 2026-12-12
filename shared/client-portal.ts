import type { FeeEntry } from "./matter-fees";
import type { RequestedPiece } from "./client-followup";
import type { DepositPrivacyNotice } from "./client-deposits";

export type PortalDocument = {
  id: string;
  title: string;
  number: number;
  createdAt: string;
  final: boolean;
};
export type PortalFees = {
  revision: number;
  lines: Pick<FeeEntry, "kind" | "label" | "date" | "cents">[];
};
export type PortalPublication = {
  next: string;
  instruction: string;
  documents: PortalDocument[];
  fees: PortalFees | null;
  labels: string[];
};
export type PortalEvent = {
  at: string;
  kind:
    | "publish"
    | "open"
    | "download"
    | "confirm"
    | "message"
    | "revoke"
    | "upload";
  text: string;
  documentId?: string;
};
export type PortalOverview = {
  documents: (PortalDocument & { available: boolean })[];
  requests: RequestedPiece[];
  fees: PortalFees;
  publishable: boolean;
  history: {
    id: string;
    recipient: string;
    publishedAt: string;
    expiresAt: string;
    revoked: boolean;
    publication: PortalPublication;
    events: PortalEvent[];
  }[];
};
export type PortalAccess = {
  id: string;
  token: string;
  code: string;
  expiresAt: string;
};
export type PublicPortal = PortalPublication & {
  expiresAt: string;
  publishedAt: string;
  privacyNotice: DepositPrivacyNotice | null;
  messages: PortalEvent[];
};
export const eventLabels: Record<PortalEvent["kind"], string> = {
  publish: "Ouverture de l’accès",
  open: "Consultation",
  download: "Téléchargement demandé",
  confirm: "Instruction confirmée",
  message: "Message reçu",
  revoke: "Accès révoqué",
  upload: "Justificatif transmis",
};
