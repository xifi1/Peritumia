import {
  latestPublishedClauses,
  positionLabels,
  type Clause,
  type NegotiationPosition,
} from "./clauses";
import {
  type AssemblySlot,
  type ContractAssemblyRequest,
} from "./contract-assembly";
import { findWorkflow, type WorkflowTemplate } from "./workflows";

export type ClauseSelection = ContractAssemblyRequest["selections"][number];
export type ClauseSet = {
  id: string;
  name: string;
  selections: ClauseSelection[];
};
export type GuideRules = {
  required: { slot: string; id: string }[];
  incompatible: { first: string; second: string }[];
  sets: ClauseSet[];
};
export type ClauseGuide = GuideRules & { revision: number };
export type GuideAccess = { guide: ClauseGuide; canManage: boolean };
export const emptyGuide = (): ClauseGuide => ({
  revision: 0,
  required: [],
  incompatible: [],
  sets: [],
});
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("fr")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const publicationKey = (clause: Pick<Clause, "id" | "revision">) =>
  `${clause.id}:${clause.revision}`;

export function selectionConflicts(
  guide: GuideRules,
  selections: readonly ClauseSelection[],
  clauses: ReadonlyMap<string, Clause>,
  slots: AssemblySlot[],
) {
  const problems: string[] = [];
  const ids = new Set(selections.map((s) => s.id));
  const title = (id: string) =>
    clauses.get(id)?.title ?? "Publication indisponible";
  for (const required of guide.required) {
    if (
      !selections.some((s) => s.slot === required.slot && s.id === required.id)
    ) {
      const location =
        slots.find((s) => s.id === required.slot)?.label ?? required.slot;
      problems.push(
        `La rubrique « ${location} » doit inclure « ${title(required.id)} ».`,
      );
    }
  }
  for (const pair of guide.incompatible) {
    if (ids.has(pair.first) && ids.has(pair.second))
      problems.push(
        `« ${title(pair.first)} » et « ${title(pair.second)} » sont incompatibles dans ce modèle.`,
      );
  }
  return problems;
}

export function suggestClauses(
  template: WorkflowTemplate,
  slot: AssemblySlot,
  party: string,
  position: NegotiationPosition | "",
  publications: Clause[],
  guide: GuideRules,
) {
  const baseId =
    "baseId" in template && typeof template.baseId === "string"
      ? template.baseId
      : template.id;
  const contractNames = new Set(
    [template.title, findWorkflow(baseId)?.title ?? ""].map(fold),
  );
  if (baseId === "contrat-prestation")
    contractNames.add("prestation de services");
  const soughtParty = fold(party);
  const required = guide.required.find((rule) => rule.slot === slot.id)?.id;
  const examples = new Set(
    guide.sets.flatMap((set) =>
      set.selections.filter((s) => s.slot === slot.id).map((s) => s.id),
    ),
  );
  const results: { clause: Clause; reasons: string[]; score: number }[] = [];
  for (const clause of latestPublishedClauses(publications).values()) {
    const sameContract = contractNames.has(fold(clause.contract));
    const fromSet = examples.has(clause.id);
    if (!sameContract && !fromSet && clause.id !== required) continue;
    if (position && position !== clause.position) continue;
    let score = 0;
    const reasons: string[] = [];
    if (sameContract) {
      reasons.push("Type de contrat");
      score += 2;
    }
    if (slot.family && fold(slot.family) === fold(clause.family)) {
      reasons.push("Famille de la rubrique");
      score += 4;
    }
    if (fromSet) {
      reasons.push("Ensemble du cabinet pour cette rubrique");
      score += 5;
    }
    if (soughtParty && fold(clause.party) === soughtParty) {
      reasons.push("Partie représentée");
      score += 8;
    }
    if (clause.id === required) {
      reasons.push("Obligatoire dans cette rubrique");
      score += 32;
    }
    if (position) reasons.push(positionLabels[position]);
    results.push({ clause, reasons, score });
  }
  return results.sort(
    (a, b) =>
      b.score - a.score ||
      a.clause.title.localeCompare(b.clause.title, "fr") ||
      a.clause.id.localeCompare(b.clause.id),
  );
}
