import type { CompanySnapshot } from "./matter-companies";
export const partyRoles = [
  "client",
  "adverse",
  "representative",
  "other",
] as const;
export type PartyRole = (typeof partyRoles)[number];
export const partyRoleLabels: Record<PartyRole, string> = {
  client: "Client ou contact",
  adverse: "Partie adverse",
  representative: "Représentant",
  other: "Autre intervenant",
};
export type IntakeParty = {
  name: string;
  role: PartyRole;
  aliases: string[];
  company?: CompanySnapshot;
};
export const decisionLabels = {
  homonym: "Homonyme écarté",
  cleared: "Intervention retenue",
  discuss: "Vérifications à poursuivre",
  declined: "Intervention déclinée",
};
export type DecisionKind = keyof typeof decisionLabels;
export type IntakeMatch = {
  siren?: string;
  key: string;
  source: string;
  query: string;
  party: string;
  role: PartyRole;
};
export type IntakeSummary = {
  id: string;
  matterId: string | null;
  parties: IntakeParty[];
  revision: number;
  createdAt: string;
};
export type IntakeDecision = {
  revision: number;
  id: string;
  at: string;
  outcome: DecisionKind;
  note: string;
  source: string;
};
export type IntakeDetails = IntakeSummary & {
  reviewStamp: string;
  matches: IntakeMatch[];
  decisions: IntakeDecision[];
  history?: IntakeDecision[];
  replies: {
    id: string;
    label: string;
    colleague: string;
    outcome: "clear" | "discuss";
  }[];
};
export type IntakeRegistry = {
  contacts: IntakeSummary[];
  requests: { id: string; source: string; name: string; requester: string }[];
  replies: {
    id: string;
    fileId: string;
    matterId: string | null;
    label: string;
    colleague: string;
    outcome: "clear" | "discuss";
  }[];
};
export const initialParty = (name = ""): IntakeParty => ({
  name,
  role: "client",
  aliases: [],
});
