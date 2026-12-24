import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { Agent, AgentPlan, AgentView } from "../shared/agents";
import { rhythms, sources } from "../shared/agents";
import type { Matter, Piece, Draft } from "../src/types";
import { contextualRanker } from "../shared/context-search";
import { invalidWordCharacter } from "../shared/workflows";
import { currentAccess, runWithAccess, type Access } from "./access";
import { db, get, writeDraft } from "./store";
import { requestedPieces } from "./client-followup";
import { listDeadlines } from "./deadlines";
import { applyProcedure, procedureView } from "./procedures";
import { auditMatter } from "./matter-policy";
import { PublicError } from "./public-error";

const minute = 60000,
  day = 1440 * minute;
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((t) => !invalidWordCharacter.test(t));
const planSchema = z.object({
  name: text(100).refine(Boolean),
  source: z.enum(Object.keys(sources) as (keyof typeof sources)[]),
  rhythm: z.enum(Object.keys(rhythms) as (keyof typeof rhythms)[]),
  days: z.number().int().min(0).max(365),
  terms: text(240),
  instruction: text(1600),
  template: z.string().max(60),
  revision: z.number().int().nonnegative(),
  assignee: z.uuid(),
  automatic: z.boolean(),
});
const command = z.union([
  z.object({
    action: z.literal("update"),
    id: z.uuid(),
    version: z.int().positive(),
    plan: planSchema,
  }),
  z.object({ action: z.literal("create"), id: z.uuid(), plan: planSchema }),
  z.object({
    action: z.enum([
      "run",
      "pause",
      "resume",
      "remove",
      "review",
      "start",
      "draft",
    ]),
    id: z.uuid(),
    version: z.number().int().positive(),
  }),
]);
type Saved = Agent & {
  scanRequired?: boolean;
  keys: string[];
  snapshot?: string;
  lastStart?: string;
};
const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const stamp = (at: number) =>
  new Date(at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" });
const stale = () =>
  new PublicError(
    "Les données ont changé. Actualisez et relancez l’analyse.",
    409,
  );
function matter(mid: string) {
  currentAccess(true);
  const m = get<Matter>("matters", mid);
  if (!m || m.closedAt) throw new PublicError("Dossier indisponible.", 404);
  return m;
}
export function setupAgents() {
  db.exec(`CREATE TABLE IF NOT EXISTS local_agents(
 id TEXT PRIMARY KEY, mid TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 actor TEXT NOT NULL, workspace TEXT NOT NULL, data TEXT NOT NULL,
 FOREIGN KEY(actor,workspace) REFERENCES memberships(user_id,workspace_id) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS local_agents_due ON local_agents(json_extract(data,'$.due')) WHERE json_extract(data,'$.active')=1;
 CREATE INDEX IF NOT EXISTS agent_matter_pieces ON records(workspace_id, json_extract(data,'$.matterId')) WHERE kind='pieces';
 CREATE INDEX IF NOT EXISTS local_agents_owner ON local_agents(actor, workspace, mid);
 CREATE TRIGGER IF NOT EXISTS local_agent_reader AFTER UPDATE OF role ON memberships WHEN NEW.role='reader'
 BEGIN DELETE FROM local_agents WHERE actor=NEW.user_id AND workspace=NEW.workspace_id; END;
 CREATE TRIGGER IF NOT EXISTS local_agent_remove_draft AFTER DELETE ON local_agents
 BEGIN
 UPDATE input_drafts SET payload=NULL,revision=revision+1,updated_at=CAST(unixepoch('subsec')*1000 AS INTEGER)
 WHERE user_id=OLD.actor AND workspace_id=OLD.workspace AND matter_id=OLD.mid
 AND form_key='local-agent:'||OLD.id AND payload IS NOT NULL;
 END;
 CREATE TRIGGER IF NOT EXISTS agent_piece_added AFTER INSERT ON records WHEN NEW.kind='pieces'
 BEGIN UPDATE local_agents SET data=json_set(data,'$.scanRequired',json('true'))
 WHERE mid=json_extract(NEW.data,'$.matterId') AND json_extract(data,'$.plan.source') IN ('pieces','context');
 END;
 CREATE TRIGGER IF NOT EXISTS agent_piece_edited AFTER UPDATE OF data ON records WHEN NEW.kind='pieces'
 BEGIN UPDATE local_agents SET data=json_set(data,'$.scanRequired',json('true'))
 WHERE mid IN (json_extract(NEW.data,'$.matterId'),json_extract(OLD.data,'$.matterId')) AND json_extract(data,'$.plan.source') IN ('pieces','context');
 END;
 CREATE TRIGGER IF NOT EXISTS agent_piece_removed AFTER DELETE ON records WHEN OLD.kind='pieces'
 BEGIN
 UPDATE local_agents SET data=json_set(json_remove(data,'$.report','$.snapshot'),'$.scanRequired',json('true'),'$.version',json_extract(data,'$.version')+1)
 WHERE mid=json_extract(OLD.data,'$.matterId') AND json_extract(data,'$.plan.source') IN ('pieces','context');
 END;
 CREATE TRIGGER IF NOT EXISTS local_agent_close AFTER UPDATE OF data ON records WHEN NEW.kind='matters' AND json_extract(NEW.data,'$.closedAt') IS NOT NULL
 BEGIN UPDATE local_agents SET data=json_set(data,'$.active',json('false'),'$.reason','Dossier clos.','$.version',json_extract(data,'$.version')+1) WHERE mid=NEW.id; END;`);
  for (const change of ["INSERT", "UPDATE"]) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS agent_access_${change} AFTER ${change} ON matter_policies
    WHEN json_type(NEW.policy,'$.members')='array'
    BEGIN
      UPDATE local_agents SET data=json_set(data,'$.active',json('false'),'$.reason','Accès modifié. Vérifiez le responsable.','$.version',json_extract(data,'$.version')+1)
      WHERE mid=NEW.matter_id AND (actor NOT IN (SELECT value FROM json_each(NEW.policy,'$.members'))
      OR (json_extract(data,'$.plan.template')<>'' AND json_extract(data,'$.plan.assignee') NOT IN (SELECT value FROM json_each(NEW.policy,'$.members'))));
    END;`);
  }
}
function rows(mid: string) {
  const { userId, workspaceId } = currentAccess(true);
  return db
    .prepare(
      "SELECT data FROM local_agents WHERE mid=? AND actor=? AND workspace=? ORDER BY rowid DESC",
    )
    .all(mid, userId, workspaceId)
    .map((r) => JSON.parse(String(r.data)) as Saved);
}
export function agentView(mid: string): AgentView {
  matter(mid);
  const { members, currentUserId, templates } = procedureView(mid);
  return {
    members,
    currentUserId,
    templates,
    agents: rows(mid).map(
      ({ keys, snapshot, lastStart, scanRequired, ...rest }) => rest,
    ),
  };
}
function evaluate(mid: string, plan: AgentPlan, now: number) {
  const m = matter(mid);
  if (plan.source === "context" && !plan.terms.trim())
    throw new PublicError("Précisez la situation à rechercher.");
  const terms = plan.terms
    .split(",")
    .map((t) => fold(t.trim()))
    .filter(Boolean);
  const matches = (s: string) =>
    !terms.length || terms.some((t) => fold(s).includes(t));
  const items: { key: string; line: string }[] = [];
  const add = (id: string, line: string) => items.push({ key: hash(id), line });
  if (plan.source === "pieces" || plan.source === "context") {
    const rank =
      plan.source === "context" ? contextualRanker(plan.terms) : undefined;
    // Read only documents of this authorised matter and keep no copy of their pages.
    for (const row of db
      .prepare(
        "SELECT data FROM records WHERE kind='pieces' AND workspace_id=? AND json_extract(data,'$.matterId')=? ORDER BY rowid DESC",
      )
      .iterate(currentAccess().workspaceId, mid)) {
      const p = JSON.parse(String(row.data)) as Piece;
      const title = [p.name, p.label].filter(Boolean).join(" · ");
      if (rank) {
        let best:
          | { page: number; score: number; excerpt: string; signals: string[] }
          | undefined;
        for (const pg of p.pages) {
          const hit = rank(pg.text);
          if (hit && (!best || best.score < hit.score))
            best = { page: pg.number, ...hit };
          if (best?.score === 100) break;
        }
        if (best)
          add(
            p.contentHash || p.id,
            "Pièce " +
              (p.number ?? "") +
              " · " +
              title +
              " · p. " +
              best.page +
              " · " +
              best.signals.join(", ") +
              " — " +
              best.excerpt,
          );
        continue;
      }
      const page = terms.length
        ? p.pages.find((pg) => matches(pg.text))
        : undefined;
      if (page || matches(title)) {
        let excerpt = "";
        if (page) {
          const index = Math.max(
            0,
            Math.min(
              ...terms
                .map((t) => fold(page.text).indexOf(t))
                .filter((n) => n >= 0),
            ) - 65,
          );
          excerpt =
            " · p. " +
            page.number +
            " — " +
            page.text.slice(index, index + 200).replace(/\s+/g, " ");
        }
        add(
          p.contentHash || p.id,
          "Pièce " + (p.number ?? "") + " · " + title + excerpt,
        );
      }
    }
  } else if (plan.source === "deadlines") {
    const today = new Date(now).toLocaleDateString("sv-SE", {
      timeZone: "Europe/Paris",
    });
    const until = new Date(Date.parse(today) + plan.days * day)
      .toISOString()
      .slice(0, 10);
    for (const d of listDeadlines(mid))
      if (!d.completed && d.dueDate <= until && matches(d.title))
        add(
          d.id + d.dueDate,
          [
            d.dueDate < today ? "En retard" : "À suivre",
            d.dueDate,
            d.title,
            d.assigneeName,
          ].join(" · "),
        );
  } else {
    const requests = requestedPieces(mid);
    const done = plan.source === "complete";
    if (!done || requests.every((p) => p.received)) {
      for (const r of requests)
        if (
          r.received === (plan.source !== "missing") &&
          (done || matches(r.label + " " + r.provider))
        )
          add(
            r.id + ":" + r.pieceId,
            [r.received ? "Reçu" : "Attendu", r.provider, r.label].join(" · "),
          );
    }
  }
  const vars: Record<string, string> = {
    client: m.client,
    reference: m.reference,
    dossier: m.title,
    nombre: String(items.length),
  };
  const intro = plan.instruction.replace(
    /\{\{(client|reference|dossier|nombre)\}\}/g,
    (_, key: string) => vars[key],
  );
  const lines = items.slice(0, 40).map((i) => "• " + i.line.slice(0, 520));
  if (items.length > 40)
    lines.push("Seuls les 40 premiers résultats sont affichés.");
  if (!items.length) lines.push("Aucune correspondance à ce contrôle.");
  return {
    keys: items.map((i) => i.key),
    snapshot: hash([items, vars]),
    text: [intro, ...lines].filter(Boolean).join("\n"),
  };
}
function templateFor(mid: string, p: AgentPlan) {
  if (!p.template) {
    if (p.automatic) throw stale();
    return;
  }
  const v = procedureView(mid);
  const t = v.templates.find(
    (t) => t.id === p.template && t.revision === p.revision,
  );
  if (!t || !v.members.some((u) => u.id === p.assignee))
    throw new PublicError(
      "Modèle ou responsable modifié. Recréez la règle.",
      409,
    );
  return t;
}
function start(mid: string, a: Saved) {
  const plan = templateFor(mid, a.plan);
  if (
    !plan ||
    !a.report?.count ||
    a.report.started ||
    a.lastStart === hash(a.keys)
  )
    throw stale();
  const procedureId = randomUUID();
  applyProcedure(mid, {
    action: "start",
    id: procedureId,
    template: plan.id,
    revision: plan.revision,
    assignments: plan.steps.map(() => a.plan.assignee),
  });
  a.report.started = true;
  a.report.procedureId = procedureId;
  a.lastStart = hash(a.keys);
}
function log(a: Saved, at: number, label: string) {
  a.version++;
  a.history = [stamp(at) + " · " + label, ...a.history].slice(0, 12);
}
function next(p: AgentPlan, now: number) {
  return (
    now +
    (p.rhythm === "change" ? minute : p.rhythm === "daily" ? day : 7 * day)
  );
}
function run(mid: string, a: Saved, now: number, manual: boolean) {
  // An unchanged set of pieces does not need another full-text scan each minute.
  if (
    !manual &&
    a.plan.rhythm === "change" &&
    (a.plan.source === "pieces" || a.plan.source === "context") &&
    a.scanRequired === false
  ) {
    a.checked = now;
    a.due = next(a.plan, now);
    return;
  }
  const e = evaluate(mid, a.plan, now);
  a.scanRequired = false;
  const old = new Set(a.keys);
  const fresh = e.keys.some((k) => !old.has(k));
  a.keys = e.keys;
  a.checked = now;
  if (!manual) a.due = next(a.plan, now);
  if (!manual && a.plan.rhythm === "change" && !fresh) {
    // A resolved condition retires a stale proposal, even without a new match.
    if (a.snapshot !== e.snapshot && a.report) {
      a.report = undefined;
      log(a, now, "Conditions modifiées");
    }
    return;
  }
  a.snapshot = e.snapshot;
  a.report = {
    at: now,
    text: e.text,
    count: e.keys.length,
    reviewed: false,
    started: a.lastStart === hash(a.keys),
  };
  if (!manual && fresh && a.plan.automatic && !a.report.started) start(mid, a);
  log(
    a,
    now,
    (manual ? "Analyse manuelle" : "Contrôle programmé") +
      " · " +
      e.keys.length +
      " résultat(s)" +
      (a.report.started ? " · procédure ouverte" : ""),
  );
  auditMatter(mid, "Contrôle par un agent local");
}
function save(a: Saved) {
  db.prepare("UPDATE local_agents SET data=? WHERE id=?").run(
    JSON.stringify(a),
    a.id,
  );
}
function transaction<T>(work: () => T) {
  db.exec("SAVEPOINT local_agent");
  try {
    const result = work();
    db.exec("RELEASE local_agent");
    return result;
  } catch (e) {
    db.exec("ROLLBACK TO local_agent; RELEASE local_agent");
    throw e;
  }
}
export function changeAgent(mid: string, body: unknown, now = Date.now()) {
  const { userId, workspaceId } = currentAccess(true);
  matter(mid);
  const cmd = command.parse(body);
  return transaction(() => {
    const all = rows(mid);
    let draft: Draft | undefined;
    if (cmd.action === "create") {
      const p = cmd.plan;
      if (all.length >= 20)
        throw new PublicError("Limite de 20 agents par dossier atteinte.");
      templateFor(mid, p);
      const a: Saved = {
        id: cmd.id,
        version: 1,
        plan: p,
        active: true,
        reason: "",
        checked: 0,
        due: next(p, now),
        keys: evaluate(mid, p, now).keys,
        scanRequired: false,
        history: [],
      };
      if (
        !db
          .prepare("INSERT OR IGNORE INTO local_agents VALUES(?,?,?,?,?)")
          .run(a.id, mid, userId, workspaceId, JSON.stringify(a)).changes
      )
        throw stale();
    } else {
      const a = all.find((r) => r.id === cmd.id);
      if (!a || a.version !== cmd.version) throw stale();
      switch (cmd.action) {
        case "update":
          templateFor(mid, cmd.plan);
          a.plan = cmd.plan;
          a.keys = evaluate(mid, cmd.plan, now).keys;
          a.due = next(cmd.plan, now);
          a.scanRequired = false;
          a.report = undefined;
          a.snapshot = undefined;
          a.checked = 0;
          log(a, now, "Règle modifiée");
          break;
        case "remove":
          db.prepare("DELETE FROM local_agents WHERE id=?").run(a.id);
          break;
        case "pause":
          a.active = false;
          log(a, now, "En pause");
          break;
        case "resume":
          templateFor(mid, a.plan);
          a.keys = evaluate(mid, a.plan, now).keys;
          a.active = true;
          a.reason = "";
          a.due = next(a.plan, now);
          log(a, now, "Reprise");
          break;
        case "run":
          run(mid, a, now, true);
          break;
        case "review":
          if (!a.report) throw stale();
          a.report.reviewed = true;
          log(a, now, "Rapport lu");
          break;
        default: {
          if (!a.report || a.snapshot !== evaluate(mid, a.plan, now).snapshot)
            throw stale();
          if (cmd.action === "start") {
            start(mid, a);
            log(a, now, "Procédure lancée");
          } else {
            if (a.report.draftId) throw stale();
            const html = a.report.text
              .split("\n")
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
            draft = {
              id: randomUUID(),
              title: a.plan.name,
              matterId: mid,
              updatedAt: new Date(now).toISOString(),
              html,
            };
            writeDraft(draft);
            a.report.draftId = draft.id;
            log(a, now, "Projet de note créé");
          }
          a.report.reviewed = true;
        }
      }
      if (cmd.action !== "remove") save(a);
    }
    if (cmd.action !== "run")
      auditMatter(mid, "Mise à jour des automatisations du dossier");
    return { ...agentView(mid), draft };
  });
}
export function agentTick(now = Date.now()) {
  const due = db
    .prepare(
      "SELECT * FROM local_agents WHERE json_extract(data,'$.active')=1 AND json_extract(data,'$.due')<=? ORDER BY json_extract(data,'$.due') LIMIT 12",
    )
    .all(now);
  for (const row of due) {
    const userId = String(row.actor),
      workspaceId = String(row.workspace),
      mid = String(row.mid),
      a = JSON.parse(String(row.data)) as Saved;
    const member = () =>
      db
        .prepare(
          "SELECT role FROM memberships WHERE user_id=? AND workspace_id=? AND role IN ('editor','admin')",
        )
        .get(userId, workspaceId)?.role;
    const role = member() as Access["role"];
    try {
      runWithAccess(
        {
          userId,
          workspaceId,
          role,
          sessionId: "agent-" + a.id,
          validate: () => !!role && member() === role,
        },
        () =>
          transaction(() => {
            matter(mid);
            templateFor(mid, a.plan);
            run(mid, a, now, false);
            save(a);
          }),
      );
    } catch {
      const original = JSON.parse(String(row.data)) as Saved;
      original.active = false;
      original.reason =
        "Vérifiez les droits, le modèle et le responsable avant de reprendre.";
      log(original, now, "Suspension");
      save(original);
    }
  }
}
export function startAgentTimer() {
  setupAgents();
  setInterval(() => {
    try {
      agentTick();
    } catch {
      console.warn("Contrôle local indisponible.");
    }
  }, minute).unref();
}
export const agentApi = Router();
agentApi.get("/agents/inbox", (_, res) => {
  const { workspaceId, userId, role } = currentAccess();
  const result =
    role === "reader"
      ? []
      : db
          .prepare(
            "SELECT mid,count(*) AS total FROM local_agents WHERE actor=? AND workspace=? AND json_extract(data,'$.report.reviewed')=0 GROUP BY mid",
          )
          .all(userId, workspaceId)
          .flatMap((r) => {
            const m = get<Matter>("matters", String(r.mid));
            return m && !m.closedAt
              ? [{ id: m.id, title: m.title, total: Number(r.total) }]
              : [];
          });
  res.json(result);
});
agentApi.get("/matters/:mid/agents", (req, res) =>
  res.json(agentView(req.params.mid)),
);
agentApi.post("/matters/:mid/agents", (req, res) =>
  res.json(changeAgent(req.params.mid, req.body)),
);
