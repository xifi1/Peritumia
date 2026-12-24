export const stepLabels = {
  task: "Tâche",
  piece: "Demande de pièce",
  draft: "Projet de document",
  review: "Validation humaine",
  choice: "Décision oui / non",
};
export type ProcedureStep = {
  id: string;
  kind: keyof typeof stepLabels;
  title: string;
  text?: string;
  yes?: string;
  no?: string;
};
export type Procedure = {
  id: string;
  title: string;
  revision: number;
  steps: ProcedureStep[];
};
export type ProcedureRun = {
  id: string;
  plan: Procedure;
  revision: number;
  point: number;
  cancelled?: boolean;
  assignments: string[];
  log: {
    at: string;
    who: string;
    action: string;
    note?: string;
    versionId?: string;
  }[];
  draftId?: string;
  requestId?: string;
};
export type ProcedureView = {
  currentUserId: string;
  members: { id: string; name: string }[];
  manager: boolean;
  templates: (Procedure & { editable: boolean })[];
  runs: (ProcedureRun & {
    version?: { id: string; number: number; title: string };
    received?: boolean;
  })[];
};
export const collectionPlan: Procedure = {
  id: "recouvrement",
  revision: 1,
  title: "Recouvrement amiable",
  steps: [
    {
      id: "control",
      kind: "task",
      title: "Vérifier les conflits d’intérêts et le mandat",
    },
    { id: "invoice", kind: "piece", title: "Facture impayée" },
    {
      id: "letter",
      kind: "draft",
      title: "Projet de mise en demeure",
      text: "Objet – Facture impayée · {{reference}}\n\nMadame, Monsieur,\n\nNous intervenons pour le compte de {{client}} au sujet de la facture [numéro et date à vérifier].\n\n[Préciser les faits, le montant justifié, les modalités et le délai après vérification.]\n\n[Signature à compléter]",
    },
    {
      id: "check",
      kind: "review",
      title: "Relire le projet et confirmer les pièces et montants",
    },
    {
      id: "follow",
      kind: "task",
      title: "Vérifier l’envoi et programmer la relance dans les échéances",
    },
    {
      id: "paid",
      kind: "choice",
      title: "Le règlement a-t-il été reçu ?",
      yes: "end",
      no: "action",
    },
    { id: "action", kind: "task", title: "Étudier les suites avec le client" },
  ],
};
export function nextStep(plan: Procedure, point: number, answer?: boolean) {
  const step = plan.steps[point];
  const id = step.kind === "choice" ? (answer ? step.yes : step.no) : undefined;
  return !id
    ? point + 1
    : id === "end"
      ? plan.steps.length
      : plan.steps.findIndex((s) => s.id === id);
}
