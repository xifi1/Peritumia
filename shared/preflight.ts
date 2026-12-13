export const preflightTargets = {
  client: "Client",
  successor: "Confrère",
  court: "Juridiction",
} as const;
export type PreflightTarget = keyof typeof preflightTargets;
export type PreflightSelection = {
  target: PreflightTarget;
  items: {
    id: string;
    revision: string;
    redacted?: boolean;
    filing?: { number: number; label: string };
  }[];
  recipientSet?: boolean;
};

export const preflightGroups = {
  recipient: "Destinataire et dossier",
  pieces: "Pièces et bordereau",
  fields: "Champs et mentions",
  sources: "Références juridiques",
  word: "Confidentialité Word",
  approvals: "Visas et corrections",
} as const;
export type PreflightIssue = {
  level: "fix" | "review";
  group: keyof typeof preflightGroups;
  message: string;
  fileId?: string;
};
export type PreflightReport = {
  target: PreflightTarget;
  at: string;
  snapshot: string;
  mayExport: boolean;
  files: { id: string; alias: string; word: boolean }[];
  issues: PreflightIssue[];
};
export const preflightLimits =
  "Seuls les fichiers sélectionnés et enregistrés sont contrôlés. Relisez le rendu, les métadonnées et les copies expurgées. Le contenu des fichiers hors DOCX et les originaux papier restent à vérifier manuellement.";
export const preflightAdvice = {
  client:
    "Confirmez l’identité du client et retirez les échanges internes et les données de tiers inutiles.",
  successor:
    "Vérifiez l’identité du confrère, sa mission et le périmètre des pièces à communiquer.",
  court:
    "Vérifiez la juridiction, le numéro de rôle, le bordereau et les modalités du dépôt.",
};
