import type { WorkflowTemplate } from "./workflows";

export const assemblySlots = [
  { id: "recette", label: "Recette", family: "Livraison et recette" },
  { id: "facturation", label: "Facturation", family: "Prix" },
  { id: "reversibilite", label: "Réversibilité", family: "Fin de contrat" },
] as const;

export type AssemblySlotId = (typeof assemblySlots)[number]["id"];
export const assemblyFieldLimit = 400;
export const assemblyAnswerLimit = 10_000;
export const assemblyClauseLimit = 100_000;

export type ContractAssemblyRequest = {
  templateId: string;
  matterId: string;
  answers: Record<string, string>;
  selections: { slot: AssemblySlotId; id: string; revision: number }[];
  fields: { name: string; value: string }[];
};

export function supportsAssembly(template: WorkflowTemplate) {
  return (
    template.id === "contrat-prestation" ||
    ("baseId" in template && template.baseId === "contrat-prestation")
  );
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
