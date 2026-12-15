import type { FeeEntry } from "./matter-fees";
import type {
  FormProgress,
  Questionnaire,
  QuestionnaireRecord,
} from "./questionnaires";
import type { RequestedPiece } from "./client-followup";
import type { DepositPrivacyNotice } from "./client-deposits";
import type { SignatureState } from "./signature";

export type PortalInspection = {
  sha256: string;
  annotations: string[];
  hidden: boolean;
};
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
  questionnaire?: Questionnaire;
  documents: PortalDocument[];
  fees: PortalFees | null;
  labels: string[];
};
export type PortalEvent = {
  at: string;
  kind:
    | "publish"
    | "annotations"
    | "open"
    | "download"
    | "confirm"
    | "message"
    | "answered"
    | "reviewed"
    | "revoke"
    | "signature"
    | "signed"
    | "refused"
    | "upload";
  text: string;
  documentId?: string;
};
export type PortalOverview = {
  documents: (PortalDocument & { available: boolean })[];
  requests: RequestedPiece[];
  fees: PortalFees;
  canExport: boolean;
  publishable: boolean;
  history: {
    id: string;
    recipient: string;
    publishedAt: string;
    expiresAt: string;
    revoked: boolean;
    publication: PortalPublication;
    questionnaire?: QuestionnaireRecord;
    signatures?: SignatureState[];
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
  contactOnly?: boolean;
  progress?: FormProgress;
  signatures?: SignatureState[];
  expiresAt: string;
  publishedAt: string;
  privacyNotice: DepositPrivacyNotice | null;
  messages: PortalEvent[];
};
export const eventLabels: Record<PortalEvent["kind"], string> = {
  publish: "Ouverture de l’accès",
  annotations: "Relecture externe avec annotations autorisée",
  open: "Consultation",
  download: "Téléchargement demandé",
  confirm: "Instruction confirmée",
  message: "Message reçu",
  answered: "Questionnaire reçu",
  reviewed: "Réponses relues et projet créé",
  revoke: "Accès révoqué",
  signature: "Signature demandée",
  signed: "PDF signé",
  refused: "Signature refusée",
  upload: "Justificatif transmis",
};
