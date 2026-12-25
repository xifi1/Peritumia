import { PublicError } from "./public-error";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { Matter, Draft } from "../src/types";
import type { RequestedPiece } from "../shared/client-followup";
import {
  collectionPlan,
  nextStep,
  type Procedure,
  type ProcedureRun,
  type ProcedureView,
} from "../shared/procedures";
import { invalidWordCharacter } from "../shared/workflows";
import { currentAccess } from "./access";
import { db, get, writeDraft, draftVersions, policyFor } from "./store";
import { deadlineMembers } from "./deadlines";
import { consumeInputDraft, inputDraftRevision } from "./input-drafts";
import { requestedPieces, saveRequest } from "./client-followup";
import { approvalCount, auditMatter } from "./matter-policy";

db.exec(`CREATE TABLE IF NOT EXISTS procedure_templates(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 id TEXT NOT NULL, owner TEXT NOT NULL, plan TEXT NOT NULL, PRIMARY KEY(workspace_id,id));
CREATE TABLE IF NOT EXISTS matter_runs(
 matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE, id TEXT NOT NULL, run TEXT NOT NULL, PRIMARY KEY(matter_id,id));`);
const fail = (msg: string, status = 400) => new PublicError(msg, status);
const stale = () => fail("La procédure a changé. Actualisez le dossier.", 409);
const stopLabel = "Arrêt de la procédure";
// Match the unique label key used by the client follow-up list.
const requestKey = (label: string) =>
  label.normalize("NFC").toLocaleLowerCase("fr");
const title = z
  .string()
  .trim()
  .min(1)
  .max(150)
  .refine((t) => !invalidWordCharacter.test(t));
const key = z.string().regex(/^[a-zA-Z0-9-]{1,60}$/);
const revision = z.number().int().nonnegative();
const inputDraft = inputDraftRevision.optional();
const step = z.object({
  id: key,
  kind: z.enum(["task", "piece", "draft", "review", "choice"]),
  title,
  text: z
    .string()
    .trim()
    .max(8000)
    .refine((t) => !invalidWordCharacter.test(t))
    .optional(),
  yes: key.optional(),
  no: key.optional(),
});
const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    plan: z.object({
      id: z.uuid(),
      title,
      revision,
      steps: z.array(step).min(1).max(30),
    }),
  }),
  z.object({
    action: z.literal("start"),
    id: z.uuid(),
    template: key,
    revision,
    assignments: z.array(z.uuid()).max(30),
  }),
  z.object({ action: z.literal("prepare"), id: z.uuid(), revision }),
  z.object({
    action: z.literal("assign"),
    id: z.uuid(),
    revision,
    user: z.uuid(),
  }),
  z.object({ action: z.literal("cancel"), id: z.uuid(), revision, inputDraft }),
  z.object({
    action: z.literal("validate"),
    id: z.uuid(),
    revision,
    inputDraft,
    answer: z.boolean().optional(),
    version: z.uuid().optional(),
    note: z.string().trim().max(1000).default(""),
  }),
]);
function templates() {
  const a = currentAccess();
  return [
    { ...collectionPlan, editable: false },
    ...db
      .prepare(
        "SELECT owner,plan FROM procedure_templates WHERE workspace_id=? ORDER BY rowid DESC",
      )
      .all(a.workspaceId)
      .map((row) => ({
        ...(JSON.parse(String(row.plan)) as Procedure),
        editable: row.owner === a.userId || a.role === "admin",
      })),
  ];
}
function requireMatter(mid: string) {
  const matter = get<Matter>("matters", mid);
  if (!matter) throw fail("Dossier introuvable.", 404);
  return matter;
}
function runs(matter: Matter) {
  return db
    .prepare(
      "SELECT run FROM matter_runs WHERE matter_id=? ORDER BY rowid DESC",
    )
    .all(matter.id)
    .map((r) => JSON.parse(String(r.run)) as ProcedureRun);
}
function linkedRequest(
  matter: Matter,
  run: ProcedureRun,
  pieces: RequestedPiece[],
) {
  const request = pieces.find((p) => p.id === run.requestId);
  const step = run.plan.steps[run.point];
  if (!request || step?.kind !== "piece") return request;
  // Renaming a request preserves its id. Match the same label as prepare,
  // using the run's saved plan even if the template has since changed.
  const label = instantiate(step.title, matter).trim();
  return requestKey(request.label) === requestKey(label) ? request : undefined;
}
function latest(mid: string, r: ProcedureRun) {
  if (!r.draftId || get<Draft>("drafts", r.draftId)?.matterId !== mid) return;
  const v = draftVersions(r.draftId)[0];
  if (v) return { id: v.id, number: v.number, title: v.title };
}
export function procedureView(mid: string): ProcedureView {
  const matter = requireMatter(mid);
  const roster = deadlineMembers(mid);
  const pieces = requestedPieces(mid);
  return {
    ...roster,
    manager: currentAccess().role === "admin",
    templates: templates(),
    runs: runs(matter).map((r) => {
      const request = linkedRequest(matter, r, pieces);
      const last = r.log.at(-1);
      // Older runs had no cancellation flag. A validated step always logged
      // its note (even empty), so an identically titled task is not a stop.
      const cancelled =
        r.cancelled ??
        (r.point === r.plan.steps.length &&
          last?.action === stopLabel &&
          last.note === undefined);
      return {
        ...r,
        cancelled,
        version: latest(mid, r),
        requestId: request?.id,
        received: request?.received,
      };
    }),
  };
}
export function activeSteps(mid: string) {
  return runs(requireMatter(mid))
    .filter((r) => r.plan.steps[r.point])
    .map((r) => ({
      id: r.id,
      assigneeId: r.assignments[r.point],
      title: r.plan.title + " · " + r.plan.steps[r.point].title,
    }));
}
export function pendingSteps(mid: string) {
  const a = currentAccess();
  return activeSteps(mid)
    .filter((r) => r.assigneeId === a.userId)
    .map(({ id, title }) => ({ id, title }));
}
function instantiate(text: string, m: Matter) {
  return text.replace(/\{\{(client|reference|dossier)\}\}/g, (_, k: string) =>
    k === "client" ? m.client : k === "reference" ? m.reference : m.title,
  );
}
function html(text: string) {
  return text
    .split(/\r?\n/)
    .map(
      (line) =>
        "<p>" +
        line
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;") +
        "</p>",
    )
    .join("");
}
export function applyProcedure(mid: string, body: unknown) {
  const a = currentAccess(true);
  const m = requireMatter(mid);
  const cmd = command.parse(body);
  const plans = templates();
  const members = deadlineMembers(mid).members;
  function member(id: string) {
    const row = members.find((u) => u.id === id);
    if (!row) throw fail("Choisissez un rédacteur ayant accès au dossier.");
    return row;
  }
  const who = member(a.userId).name,
    at = new Date().toISOString();
  db.exec("SAVEPOINT change_procedure");
  try {
    if (cmd.action === "save") {
      const p = cmd.plan;
      const old = plans.find((t) => t.id === p.id);
      if (old && !old.editable)
        throw fail(
          "Seul le créateur ou un administrateur peut modifier ce modèle.",
          403,
        );
      if ((old?.revision ?? 0) !== p.revision) throw stale();
      if (
        new Set(p.steps.map((s) => s.id)).size !== p.steps.length ||
        p.steps.some((s) => s.id === "end")
      )
        throw fail("Étapes dupliquées.");
      for (const [i, s] of p.steps.entries()) {
        if (s.kind === "draft" && !s.text)
          throw fail("Ajoutez le texte du projet à préparer.");
        if (
          s.kind === "choice" &&
          [true, false].some((answer) => nextStep(p, i, answer) <= i)
        )
          throw fail(
            "Une décision doit mener à une étape ultérieure ou à la fin.",
          );
      }
      p.revision++;
      db.prepare(
        "INSERT INTO procedure_templates VALUES (?,?,?,?) ON CONFLICT(workspace_id,id) DO UPDATE SET plan=excluded.plan",
      ).run(a.workspaceId, p.id, a.userId, JSON.stringify(p));
      auditMatter(mid, "Modèle de procédure enregistré");
    } else {
      let r = runs(m).find((item) => item.id === cmd.id);
      let log: ProcedureRun["log"][number] = { who, at, action: "" };
      if (cmd.action === "start") {
        const plan = plans.find(
          (p) => p.id === cmd.template && p.revision === cmd.revision,
        );
        if (r || !plan) throw stale();
        if (cmd.assignments.length !== plan.steps.length)
          throw fail("Désignez un responsable par étape.");
        cmd.assignments.forEach(member);
        r = {
          id: cmd.id,
          revision: 0,
          plan,
          point: 0,
          cancelled: false,
          assignments: cmd.assignments,
          log: [],
        };
        log.action =
          "Lancement · " + plan.title + " · modèle v" + plan.revision;
      } else {
        if (!r || r.revision !== cmd.revision || !r.plan.steps[r.point])
          throw stale();
        const s = r.plan.steps[r.point];
        const assigned = r.assignments[r.point] === a.userId;
        if (
          !assigned &&
          !(
            a.role === "admin" &&
            (cmd.action === "assign" || cmd.action === "cancel")
          )
        )
          throw fail(
            "Seul le responsable de cette étape peut la traiter.",
            403,
          );
        if (
          (cmd.action === "validate" || cmd.action === "cancel") &&
          cmd.inputDraft
        ) {
          if (
            cmd.inputDraft.userId !== a.userId ||
            cmd.inputDraft.workspaceId !== a.workspaceId
          )
            throw fail("Le compte ou l’espace actif a changé.", 403);
          if (!assigned)
            throw fail(
              "Seul le responsable peut effacer sa note de suivi.",
              403,
            );
          consumeInputDraft(
            `procedure-note-${r.id}-${r.revision}`,
            mid,
            cmd.inputDraft.revision,
          );
        }
        if (cmd.action === "cancel") {
          r.point = r.plan.steps.length;
          r.cancelled = true;
          log.action = stopLabel;
        } else if (cmd.action === "assign") {
          r.assignments[r.point] = member(cmd.user).id;
          log.action = s.title + " · confié à " + member(cmd.user).name;
        } else if (cmd.action === "prepare") {
          if (s.kind !== "piece") throw stale();
          const pieces = requestedPieces(mid);
          if (linkedRequest(m, r, pieces)) throw stale();
          const label = instantiate(s.title, m).trim();
          const labelKey = requestKey(label);
          const request =
            pieces.find((p) => requestKey(p.label) === labelKey) ??
            saveRequest(mid, {
              id: randomUUID(),
              expected: 0,
              label,
              provider: "Client",
              received: false,
              pieceId: null,
            });
          r.requestId = request.id;
          log.action = "Suivi client · " + label;
        } else {
          if (s.kind === "choice" && cmd.answer === undefined)
            throw fail("Choisissez oui ou non.");
          if (
            s.kind === "piece" &&
            !linkedRequest(m, r, requestedPieces(mid))?.received
          )
            throw fail(
              "Confirmez d’abord la réception dans le suivi client.",
              409,
            );
          if (s.kind === "draft") {
            const id = randomUUID();
            writeDraft({
              id,
              matterId: mid,
              title: instantiate(s.title, m).slice(0, 150),
              html: html(instantiate(s.text!, m)),
              updatedAt: at,
            });
            r.draftId = id;
          }
          log.action = s.title;
          if (s.kind === "review" && r.draftId) {
            const v = latest(mid, r);
            if (!v || v.id !== cmd.version)
              throw fail(
                "Le projet a changé. Relisez la version actuelle.",
                409,
              );
            if (policyFor(mid).doubleApproval && approvalCount(v.id) < 2)
              throw fail(
                "Obtenez les deux visas sur cette version avant de poursuivre.",
                409,
              );
            log.versionId = v.id;
            log.action += " · " + v.title + " · v" + v.number;
          }
          if (s.kind === "choice")
            log.action += cmd.answer ? " · Oui" : " · Non";
          log.note = cmd.note;
          r.requestId = undefined;
          r.point = nextStep(r.plan, r.point, cmd.answer);
        }
      }
      r.log.push(log);
      r.revision++;
      db.prepare(
        "INSERT INTO matter_runs VALUES(?,?,?) ON CONFLICT(matter_id,id) DO UPDATE SET run=excluded.run",
      ).run(mid, r.id, JSON.stringify(r));
      auditMatter(mid, "Procédure · " + log.action);
    }
    const result = procedureView(mid);
    db.exec("RELEASE change_procedure");
    return result;
  } catch (e) {
    db.exec("ROLLBACK TO change_procedure; RELEASE change_procedure");
    throw e;
  }
}
export const proceduresApi = Router();
proceduresApi.get("/:id/procedures", (req, res) =>
  res.json(procedureView(req.params.id)),
);
proceduresApi.post("/:id/procedures", (req, res) =>
  res.json(applyProcedure(req.params.id, req.body)),
);
