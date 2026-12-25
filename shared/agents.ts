import type { ProcedureView } from "./procedures";
export const sources = {
  pieces: "Pièces du dossier",
  context: "Situations juridiques dans les pièces",
  received: "Justificatifs reçus",
  complete: "Toutes les pièces demandées sont reçues",
  missing: "Pièces encore attendues",
  deadlines: "Échéances proches ou dépassées",
};
export const rhythms = {
  change: "À chaque nouveau résultat",
  daily: "Chaque jour",
  weekly: "Chaque semaine",
};
export type AgentPlan = {
  name: string;
  source: keyof typeof sources;
  rhythm: keyof typeof rhythms;
  days: number;
  terms: string;
  instruction: string;
  template: string;
  revision: number;
  assignee: string;
  automatic: boolean;
};
export type AgentReport = {
  at: number;
  count: number;
  text: string;
  started: boolean;
  procedureId?: string;
  reviewed: boolean;
  draftId?: string;
};
export type Agent = {
  id: string;
  plan: AgentPlan;
  version: number;
  active: boolean;
  reason: string;
  due: number;
  checked: number;
  report?: AgentReport;
  history: string[];
};
export type AgentView = Pick<
  ProcedureView,
  "members" | "currentUserId" | "templates"
> & { agents: Agent[] };
