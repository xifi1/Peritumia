import { Router } from "express";
import { z } from "zod";
import {
  emptyGuide,
  selectionConflicts,
  type ClauseGuide,
  type GuideAccess,
  type GuideRules,
} from "../shared/clause-guide";
import { latestPublishedClauses } from "../shared/clauses";
import {
  assemblySlots,
  supportsAssembly,
  type ContractAssemblyRequest,
} from "../shared/contract-assembly";
import { findWorkflow, type WorkflowTemplate } from "../shared/workflows";
import { currentAccess, requireAdmin } from "./access";
import { listClauses, publishedClause } from "./clauses";
import { PublicError } from "./public-error";
import { consumeInputDraft, inputDraftRevision } from "./input-drafts";
import { db } from "./store";
import { getTeamTemplate } from "./team-templates";

db.exec(`CREATE TABLE IF NOT EXISTS clause_guides(
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  template_id TEXT NOT NULL, revision INTEGER NOT NULL, rules TEXT NOT NULL,
  PRIMARY KEY(workspace_id, template_id, revision)
)`);
const key = z.string().min(1).max(80);
const target = z.strictObject({
  slot: z.string().min(1).max(40),
  id: z.uuid(),
});
const change = z.strictObject({
  inputDraft: inputDraftRevision.optional(),
  expected: z.int().nonnegative(),
  rules: z.strictObject({
    required: z.array(target).max(34),
    incompatible: z
      .array(z.strictObject({ first: z.uuid(), second: z.uuid() }))
      .max(150),
    sets: z
      .array(
        z.strictObject({
          id: z.uuid(),
          name: z.string().trim().min(1).max(100),
          selections: z
            .array(target.extend({ revision: z.int().positive() }))
            .min(1)
            .max(34),
        }),
      )
      .max(40),
  }),
});

function findTemplate(id: string) {
  key.parse(id);
  const template = findWorkflow(id) ?? getTeamTemplate(id);
  if (!template || !supportsAssembly(template))
    throw new PublicError(
      "Modèle de contrat introuvable dans cet espace.",
      404,
    );
  return template;
}
function readGuide(workspaceId: string, templateId: string): ClauseGuide {
  const row = db
    .prepare(
      "SELECT rules,revision FROM clause_guides WHERE workspace_id=? AND template_id=? ORDER BY revision DESC LIMIT 1",
    )
    .get(workspaceId, templateId);
  return row
    ? { ...JSON.parse(String(row.rules)), revision: Number(row.revision) }
    : emptyGuide();
}
export function getClauseGuide(id: string): GuideAccess {
  const { workspaceId, role } = currentAccess();
  findTemplate(id);
  return { guide: readGuide(workspaceId, id), canManage: role === "admin" };
}
function validateRules(template: WorkflowTemplate, rules: GuideRules) {
  const slots = assemblySlots(template);
  const published = latestPublishedClauses(listClauses());
  function checkTarget(slot: string, id: string) {
    if (!slots.some((s) => s.id === slot))
      throw new PublicError(
        "Une rubrique est absente de cette version du modèle.",
      );
    if (!published.has(id))
      throw new PublicError("Choisissez une clause publiée de cet espace.");
  }
  const mandatorySlots = new Set<string>(),
    mandatoryIds = new Set<string>();
  for (const { slot, id } of rules.required) {
    checkTarget(slot, id);
    if (mandatorySlots.has(slot) || mandatoryIds.has(id))
      throw new PublicError(
        "Chaque obligation doit désigner une rubrique et une clause distinctes.",
      );
    mandatorySlots.add(slot);
    mandatoryIds.add(id);
  }
  const pairs = new Set<string>();
  for (const { first, second } of rules.incompatible) {
    const pair = [first, second].sort().join(":");
    if (first === second || pairs.has(pair))
      throw new PublicError(
        "Chaque incompatibilité doit relier deux clauses distinctes, une seule fois.",
      );
    if (!published.has(first) || !published.has(second))
      throw new PublicError(
        "Chaque incompatibilité doit relier deux publications de cet espace.",
      );
    if (mandatoryIds.has(first) && mandatoryIds.has(second))
      throw new PublicError(
        "Deux clauses obligatoires ne peuvent pas être incompatibles.",
      );
    pairs.add(pair);
  }
  const setNames = new Set<string>(),
    setIds = new Set<string>();
  for (const set of rules.sets) {
    const name = set.name.normalize("NFC").toLocaleLowerCase("fr");
    if (setNames.has(name) || setIds.has(set.id))
      throw new PublicError("Donnez à chaque ensemble un nom distinct.");
    setNames.add(name);
    setIds.add(set.id);
    const usedSlots = new Set<string>(),
      usedIds = new Set<string>();
    for (const item of set.selections) {
      checkTarget(item.slot, item.id);
      publishedClause(item.id, item.revision);
      if (usedSlots.has(item.slot) || usedIds.has(item.id))
        throw new PublicError(
          `L’ensemble « ${set.name} » répète une rubrique ou une clause.`,
        );
      usedSlots.add(item.slot);
      usedIds.add(item.id);
      if (
        rules.required.some(
          (r) =>
            (r.slot === item.slot || r.id === item.id) &&
            (r.slot !== item.slot || r.id !== item.id),
        )
      )
        throw new PublicError(
          `L’ensemble « ${set.name} » contredit une clause obligatoire.`,
        );
    }
    if (
      rules.incompatible.some(
        (pair) =>
          (usedIds.has(pair.first) || mandatoryIds.has(pair.first)) &&
          (usedIds.has(pair.second) || mandatoryIds.has(pair.second)),
      )
    )
      throw new PublicError(
        `L’ensemble « ${set.name} » inclut des clauses incompatibles avec cet assemblage.`,
      );
  }
}
export function saveClauseGuide(id: string, input: unknown): GuideAccess {
  const { workspaceId } = requireAdmin();
  const template = findTemplate(id);
  const { expected, rules, inputDraft } = change.parse(input);
  db.exec("BEGIN IMMEDIATE");
  try {
    const { revision, ...previous } = readGuide(workspaceId, id);
    const encoded = JSON.stringify(rules);
    if (expected === revision && inputDraft)
      consumeInputDraft(
        "clause-guide:" + id,
        "",
        inputDraft.revision,
        inputDraft,
      );
    if (
      encoded === JSON.stringify(previous) &&
      (expected === revision || expected + 1 === revision)
    ) {
      db.exec("COMMIT");
      return { guide: { ...previous, revision }, canManage: true };
    }
    if (expected !== revision)
      throw new PublicError(
        "Le guide a changé. Rechargez les règles du cabinet avant de les modifier.",
        409,
      );
    validateRules(template, rules);
    db.prepare("INSERT INTO clause_guides VALUES(?,?,?,?)").run(
      workspaceId,
      id,
      revision + 1,
      encoded,
    );
    db.exec("COMMIT");
    return { guide: { ...rules, revision: revision + 1 }, canManage: true };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function checkAssemblyGuide(
  template: WorkflowTemplate,
  selections: ContractAssemblyRequest["selections"],
  expected?: number,
) {
  const guide = readGuide(currentAccess(true).workspaceId, template.id);
  if (expected !== undefined && guide.revision !== expected)
    throw new PublicError(
      "Le guide du cabinet a changé. Actualisez ses règles et vérifiez vos choix.",
      409,
    );
  if (guide.required.length || guide.incompatible.length) {
    const issues = selectionConflicts(
      guide,
      selections,
      latestPublishedClauses(listClauses()),
      assemblySlots(template),
    );
    if (issues.length) throw new PublicError(issues.join(" "));
  }
  return guide.revision;
}

export const clauseGuideApi = Router();
clauseGuideApi.get("/:id", (req, res) =>
  res.json(getClauseGuide(req.params.id)),
);
clauseGuideApi.post("/:id", (req, res) =>
  res.json(saveClauseGuide(req.params.id, req.body)),
);
