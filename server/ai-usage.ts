import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { OpenAIAuthMode, Provider } from "../shared/providers";
import type { AICall, AITotals, AIUsageReport } from "../shared/ai-usage";
import { currentAccess, requireAdmin } from "./access";
import { PublicError } from "./public-error";
import { db } from "./store";
import { isTrialWorkspace } from "./trial-status";
import { recordSecurity } from "./security-log";
import type { Turn } from "./providers";
import {
  type CallMeter,
  type Receipt,
  estimateNano,
  knownModel,
  reserveNano,
} from "./ai-meter";

// One opaque group per confirmed chat, including temporary conversations.
// No user, file, matter, message, tool, remote ID, error string or free-form label.
db.exec(`
CREATE TABLE IF NOT EXISTS ai_limits(
  workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL, cents INTEGER
);
CREATE TABLE IF NOT EXISTS ai_calls(
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL, step INTEGER NOT NULL, started TEXT NOT NULL,
  provider TEXT NOT NULL, mode TEXT NOT NULL, model TEXT, state TEXT NOT NULL,
  input INTEGER, cached INTEGER, output INTEGER, cost INTEGER, held INTEGER,
  PRIMARY KEY(workspace_id,request_id,step)
);
CREATE INDEX IF NOT EXISTS ai_by_time ON ai_calls(workspace_id,started);
CREATE INDEX IF NOT EXISTS ai_retention ON ai_calls(started);
`);

function months(now = new Date()) {
  const previous = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1),
  );
  return {
    currentMonth: now.toISOString().slice(0, 7),
    previousMonth: previous.toISOString().slice(0, 7),
  };
}
function monthRange(month: string) {
  const start = new Date(month + "-01T00:00:00.000Z");
  const next = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1),
  );
  return [start.toISOString(), next.toISOString()];
}
export function expireAIUsage() {
  db.prepare("DELETE FROM ai_calls WHERE started < ?").run(
    months().previousMonth,
  );
}
// The application holds an exclusive process lock on this installation.
// If it crashed after dispatch, the original reserve stays charged locally.
if (db.prepare("SELECT 1 FROM sqlite_master WHERE name='workspaces'").get()) {
  expireAIUsage();
  db.exec("UPDATE ai_calls SET state='failed' WHERE state='pending'");
}
setInterval(() => {
  try {
    expireAIUsage();
  } catch {
    console.warn("La purge des compteurs IA a échoué. Vérifiez le stockage.");
  }
}, 24 * 3600_000).unref();

function policy(workspace: string) {
  const row = db
    .prepare("SELECT revision, cents FROM ai_limits WHERE workspace_id=?")
    .get(workspace);
  return {
    revision: Number(row?.revision ?? 0),
    limitCents: row?.cents == null ? null : Number(row.cents),
  };
}

function checkLimit(workspace: string, month: string, hold: number | null) {
  const { limitCents } = policy(workspace);
  if (limitCents === null) return;
  if (hold === null)
    throw new PublicError(
      "Le plafond OpenAI est actif. Choisissez un modèle dont Peritumia connaît le tarif.",
      409,
    );
  const spent = db
    .prepare(
      `SELECT
      COALESCE(SUM(COALESCE(cost,held)),0) AS reserved,
      count(*) - count(COALESCE(cost,held)) AS unknown
    FROM ai_calls WHERE workspace_id=? AND started>=? AND started<?
      AND provider='openai' AND mode='apiKey'`,
    )
    .get(workspace, ...monthRange(month))!;
  if (spent.unknown)
    throw new PublicError(
      "Un appel OpenAI de ce mois est sans tarif ni réserve. Le plafond actif empêche tout nouvel envoi par clé API.",
      409,
    );
  if (Number(spent.reserved) + hold > limitCents * 10_000_000)
    throw new PublicError(
      "La réserve de cet appel dépasserait le plafond mensuel OpenAI de cet espace. Consultez la consommation dans Connexions IA.",
      409,
    );
}

export function chatUsage(
  provider: Provider,
  requested: string,
  mode: OpenAIAuthMode,
) {
  const workspace = currentAccess().workspaceId;
  const id = randomUUID();
  const model = provider === "openai" ? knownModel(requested) : null;
  const billable = provider === "openai" && mode === "apiKey";
  let step = 0;
  return async (
    logTransmission: () => void,
    call: (meter: CallMeter) => Promise<Turn>,
  ): Promise<Turn> => {
    const index = step++;
    let sent = false;
    let counts: Receipt = { input: null, cached: null, output: null };
    let state: AICall["state"] = "failed";
    try {
      const turn = await call({
        start(bytes) {
          if (sent || currentAccess().workspaceId !== workspace)
            throw new PublicError(
              "L’espace actif a changé. Rouvrez l’aperçu.",
              409,
            );
          const started = new Date().toISOString();
          const hold = billable ? reserveNano(model, bytes) : null;
          db.exec("BEGIN IMMEDIATE");
          try {
            if (billable) checkLimit(workspace, started.slice(0, 7), hold);
            db.prepare(
              `INSERT INTO ai_calls
              (workspace_id,request_id,step,started,provider,mode,model,state,held)
              VALUES(?,?,?,?,?,?,?,'pending',?)`,
            ).run(workspace, id, index, started, provider, mode, model, hold);
            logTransmission();
            db.exec("COMMIT");
            sent = true;
          } catch (error) {
            db.exec("ROLLBACK");
            throw error;
          }
        },
        receive(value) {
          counts = value;
        },
      });
      state = turn.truncated
        ? "incomplete"
        : turn.calls.length
          ? "tools"
          : turn.text
            ? "answer"
            : "failed";
      return turn;
    } finally {
      // The response can arrive after a session or access revocation. Settle
      // the original reservation without looking up another active workspace.
      if (sent) {
        const actual =
          counts.model === undefined ? model : knownModel(counts.model);
        const cost = billable ? estimateNano(actual, counts) : null;
        db.prepare(
          `UPDATE ai_calls SET state=?, model=?, input=?, cached=?, output=?, cost=?,
            held=CASE WHEN ? IS NULL THEN held ELSE NULL END
          WHERE workspace_id=? AND request_id=? AND step=?`,
        ).run(
          state,
          actual,
          counts.input,
          counts.cached,
          counts.output,
          cost,
          cost,
          workspace,
          id,
          index,
        );
      }
    }
  };
}

function usageAdmin() {
  const actor = requireAdmin();
  if (isTrialWorkspace(actor.workspaceId))
    throw new PublicError(
      "La consommation IA est désactivée pendant l’essai.",
      403,
    );
  return actor;
}

const limitChange = z.strictObject({
  workspaceId: z.string().min(1),
  revision: z.number().int().nonnegative(),
  limitCents: z.number().int().min(0).max(100_000_000).nullable(),
});
export function changeAILimit(input: unknown) {
  const actor = usageAdmin();
  const workspace = actor.workspaceId;
  const b = limitChange.parse(input);
  db.exec("BEGIN IMMEDIATE");
  try {
    if (
      b.workspaceId !== workspace ||
      policy(workspace).revision !== b.revision
    )
      throw new PublicError(
        "L’espace ou son plafond a changé. Actualisez la consommation avant de réessayer.",
        409,
      );
    db.prepare(
      `INSERT INTO ai_limits VALUES(?,?,?) ON CONFLICT(workspace_id)
      DO UPDATE SET revision=excluded.revision,cents=excluded.cents`,
    ).run(workspace, b.revision + 1, b.limitCents);
    recordSecurity("provider", actor);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

const pageSize = 20;
const query = z.strictObject({
  month: z.string().optional(),
  page: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
export function readAIUsage(input: unknown = {}): AIUsageReport {
  const { workspaceId } = usageAdmin();
  const period = months();
  const { month = period.currentMonth, page } = query.parse(input);
  if (month !== period.currentMonth && month !== period.previousMonth)
    throw new PublicError("Seuls les deux derniers mois sont disponibles.");
  const params = [workspaceId, ...monthRange(month)];
  const filter = "workspace_id=? AND started>=? AND started<?";
  const aggregates = `provider,mode,
    COUNT(*) AS attempts, SUM(state='failed') AS failed,
    SUM(input) AS input, SUM(cached) AS cached, SUM(output) AS output,
    SUM(input IS NULL OR output IS NULL OR cached IS NULL) AS partial,
    SUM(cost) AS estimatedNano, COUNT(*) - count(cost) AS unpriced,
    COALESCE(SUM(held),0) AS heldNano, COUNT(*) - COUNT(COALESCE(cost,held)) AS unbounded`;
  const totals = db
    .prepare(
      `SELECT ${aggregates}, COUNT(DISTINCT request_id) AS requests
    FROM ai_calls WHERE ${filter} GROUP BY provider,mode ORDER BY provider,mode`,
    )
    .all(...params) as unknown as AITotals[];
  const groups = db
    .prepare(
      `SELECT request_id AS id, MIN(started) AS started, provider, mode
    FROM ai_calls WHERE ${filter} GROUP BY request_id,provider,mode
    ORDER BY started DESC, id DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, pageSize + 1, page * pageSize);
  const readCalls =
    db.prepare(`SELECT state, model, input, cached, output, cost AS costNano, held AS heldNano
    FROM ai_calls WHERE ${filter} AND request_id=? ORDER BY step`);
  const requests = groups.slice(0, pageSize).map((row) => {
    const calls = readCalls.all(...params, row.id) as unknown as AICall[];
    const sum = (field: "input" | "cached" | "output" | "costNano") =>
      calls.reduce<number | null>(
        (total, c) => (c[field] === null ? total : (total ?? 0) + c[field]),
        null,
      );
    const unpriced = calls.filter((c) => c.costNano === null).length;
    return {
      id: String(row.id),
      started: String(row.started),
      provider: row.provider as Provider,
      mode: row.mode as OpenAIAuthMode,
      calls,
      input: sum("input"),
      cached: sum("cached"),
      output: sum("output"),
      partial: calls.filter(
        (c) => c.input === null || c.cached === null || c.output === null,
      ).length,
      estimatedNano: sum("costNano"),
      unpriced,
    };
  });
  return {
    workspaceId,
    month,
    ...period,
    ...policy(workspaceId),
    totals,
    requests,
    page,
    more: groups.length > pageSize,
  };
}

export const aiUsageApi = Router();
aiUsageApi.get("/", (req, res) => res.json(readAIUsage(req.query)));
aiUsageApi.post("/", (req, res) => {
  changeAILimit(req.body);
  res.json(readAIUsage());
});
