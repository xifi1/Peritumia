import type { WorkflowTemplate } from "./workflows";

export type AssemblySlot = {
  id: string;
  label: string;
  sectionIndex: number;
  family?: string;
  // Named variants are shown under their section heading in the generated Word.
  subheading?: boolean;
  placeholder?: boolean;
};

const serviceSlots = [
  {
    section: "Exécution et réception",
    id: "recette",
    label: "Recette",
    family: "Livraison et recette",
  },
  {
    section: "Prix, durée et paiement",
    id: "facturation",
    label: "Facturation",
    family: "Prix",
  },
  {
    section: "Fin du contrat et différends",
    id: "reversibilite",
    label: "Réversibilité",
    family: "Fin de contrat",
  },
];
const confidentialitySlots = [
  {
    section: "Échanges couverts",
    id: "perimetre",
    label: "Périmètre",
    family: "Confidentialité",
  },
  {
    section: "Durée et fin des échanges",
    id: "duree",
    label: "Durée",
    family: "Durée",
  },
  {
    section: "Durée et fin des échanges",
    id: "restitution",
    label: "Restitution",
    family: "Restitution",
  },
];
export const assemblyFieldLimit = 400;
export const assemblyAnswerLimit = 10_000;
export const assemblyClauseLimit = 100_000;

export type PreparationRevision = {
  userId: string;
  workspaceId: string;
  revision: number;
};
export type ContractAssemblyRequest = {
  inputDraft?: PreparationRevision;
  workflowDraft?: PreparationRevision;
  templateId: string;
  guideRevision?: number;
  matterId: string;
  answers: Record<string, string>;
  selections: { slot: string; id: string; revision: number }[];
  fields: { name: string; value: string }[];
};

export function supportsAssembly(template: WorkflowTemplate) {
  return template.kind === "draft" && template.category === "Contrats";
}

export function assemblySlots(
  template: WorkflowTemplate,
  previousSelections: readonly string[] = [],
): AssemblySlot[] {
  if (!supportsAssembly(template)) return [];
  const baseId = "baseId" in template ? template.baseId : template.id;
  const service = baseId === "contrat-prestation";
  const named = service
    ? serviceSlots
    : baseId === "accord-confidentialite"
      ? confidentialitySlots
      : [];
  const slots: AssemblySlot[] = [];
  for (const [sectionIndex, section] of template.sections.entries()) {
    // Section positions belong to the selected, immutable template revision.
    const matches = named.filter(
      (item) =>
        item.section === section.title && !slots.some((s) => s.id === item.id),
    );
    if (matches.length) {
      slots.push(
        ...matches.map((item) => ({
          ...item,
          sectionIndex,
          subheading: true,
          placeholder: service,
        })),
      );
    } else {
      slots.push({
        id: `section-${sectionIndex + 1}`,
        label: section.title,
        sectionIndex,
      });
    }
  }
  if (!slots.length) {
    slots.push({
      id: "complement",
      label: "Clauses complémentaires",
      sectionIndex: -1,
    });
  }
  // Older clients sent the three service IDs even when the cabinet had removed
  // or renamed those sections. Keep their original appendix on these requests.
  if (service) {
    const missing = serviceSlots.filter(
      (item) => !slots.some((s) => s.id === item.id),
    );
    if (missing.some((item) => previousSelections.includes(item.id))) {
      slots.push(
        ...missing.map((item) => ({
          ...item,
          sectionIndex: -1,
          subheading: true,
          placeholder: true,
        })),
      );
    }
  }
  return slots;
}

export function assemblyFieldValues(
  template: WorkflowTemplate,
  answers: ContractAssemblyRequest["answers"],
  fields: ContractAssemblyRequest["fields"],
) {
  const values = new Map(fields.map(({ name, value }) => [name, value.trim()]));
  for (const field of template.fields) {
    const answer = Object.hasOwn(answers, field.id) ? answers[field.id] : "";
    values.set(field.label, answer.trim());
  }
  return values;
}
