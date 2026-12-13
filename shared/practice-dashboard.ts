export const actionLabels = {
  deadline: "Échéance",
  obligation: "Obligation",
  notice: "Préavis",
  procedure: "Procédure",
  approval: "Visa",
};
export type PracticeAction = {
  matterId: string;
  title: string;
  assigneeId: string;
  assigneeName: string;
  dueDate: string | null;
} & (
  | { kind: "deadline" | "procedure"; id: string }
  | { kind: "obligation" | "notice"; contractId: string; id: string }
  | { kind: "approval"; draftId: string; id: string; requestedAt: string }
);
export type PracticeMatter = {
  id: string;
  title: string;
  lastActivity: string;
  minutes: number;
  budget: number | null;
  spent: number;
  missing: boolean;
  alert: string;
};
export type Dashboard = {
  members: { id: string; name: string }[];
  matters: PracticeMatter[];
  actions: PracticeAction[];
};
