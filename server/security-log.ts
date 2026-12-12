import { PublicError } from "./public-error";
import { createHmac, randomBytes } from "node:crypto";
import { db } from "./store";
import {
  labels,
  type LogEntry,
  type SecurityKind,
} from "../shared/security-center";
import { providerIds, type Provider } from "../shared/providers";
import { serverMode } from "./runtime";

type Actor = { workspaceId: string; userId: string };
type Detail = {
  reference?: string;
  incident?: string;
  transmission?: {
    provider: Provider;
    mode: "apiKey" | "oauth";
    model: string;
    references: string[];
  };
};
db.exec(`CREATE TABLE IF NOT EXISTS security_keys (slot INTEGER PRIMARY KEY CHECK(slot=1), secret TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS security_log (
 workspace TEXT NOT NULL, seq INTEGER NOT NULL, at TEXT NOT NULL,
 event TEXT NOT NULL, actor TEXT NOT NULL, payload TEXT NOT NULL, previous TEXT NOT NULL, hash TEXT NOT NULL,
 PRIMARY KEY(workspace,seq)
);
CREATE INDEX IF NOT EXISTS security_rate ON security_log(workspace,actor,event,at);
CREATE TABLE IF NOT EXISTS security_floor(workspace TEXT PRIMARY KEY,seq INTEGER NOT NULL, hash TEXT NOT NULL, seal TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS security_heads(workspace TEXT PRIMARY KEY,seq INTEGER NOT NULL, hash TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS security_immutable BEFORE UPDATE ON security_log
BEGIN SELECT RAISE(ABORT,'Immutable'); END;
CREATE TABLE IF NOT EXISTS security_preferences(workspace TEXT PRIMARY KEY, paused INTEGER NOT NULL DEFAULT 0,revision INTEGER NOT NULL DEFAULT 0,ack INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS security_ai_denials(workspace TEXT NOT NULL, provider TEXT NOT NULL, PRIMARY KEY(workspace,provider));
CREATE TABLE IF NOT EXISTS security_controls(workspace TEXT NOT NULL, item TEXT NOT NULL, assessment TEXT NOT NULL, PRIMARY KEY(workspace,item));`);
db.prepare("INSERT OR IGNORE INTO security_keys VALUES(1,?)").run(
  randomBytes(32).toString("hex"),
);
const key = Buffer.from(
  String(
    db.prepare("SELECT secret FROM security_keys WHERE slot=1").get()!.secret,
  ),
  "hex",
);
function tag(...parts: unknown[]) {
  return createHmac("sha256", key).update(JSON.stringify(parts)).digest("hex");
}
export function pseudonym(workspace: string, kind: string, value: string) {
  return tag("id", workspace, kind, value).slice(0, 20);
}
const capacity = 10_000;
const horizon = 90 * 86400000;
function trim(ws: string, last: number, cutoff: string) {
  const marker = db
    .prepare(
      "SELECT seq,hash FROM security_log WHERE workspace=? AND (seq<=? OR at<?) ORDER BY seq DESC LIMIT 1",
    )
    .get(ws, last - capacity, cutoff);
  if (!marker) return;
  db.prepare("INSERT OR REPLACE INTO security_floor VALUES(?,?,?,?)").run(
    ws,
    marker.seq,
    marker.hash,
    tag("floor", ws, marker.seq, marker.hash),
  );
  db.prepare("DELETE FROM security_log WHERE workspace=? AND seq<=?").run(
    ws,
    marker.seq,
  );
}
// The oldest retained record must still be attached to a valid, intentional purge.
export function expireJournal(now = Date.now()) {
  const cutoff = new Date(now - horizon).toISOString();
  db.exec("SAVEPOINT security_expiry");
  try {
    for (const head of db
      .prepare("SELECT workspace,seq FROM security_heads")
      .all())
      trim(String(head.workspace), Number(head.seq), cutoff);
    db.exec("RELEASE security_expiry");
  } catch (e) {
    db.exec("ROLLBACK TO security_expiry; RELEASE security_expiry");
    throw e;
  }
}
expireJournal();
setInterval(() => {
  try {
    expireJournal();
  } catch {
    relay({
      event: "error",
      outcome: "failure",
      alert: true,
      at: new Date().toISOString(),
    });
  }
}, 86400000).unref();
const elevated = new Set<SecurityKind>([
  "role",
  "membership",
  "removeKey",
  "recovery",
  "incident",
  "pause",
  "resume",
  "provider",
  "policy",
  "password",
  "enroll",
  "scan",
]);
function relay(data: unknown) {
  if (serverMode)
    process.stderr.write(
      JSON.stringify({ channel: "peritumia.security", ...(data as object) }) +
        "\n",
    );
}
// Small allowlisted fields only. Never serialize a request, error, token or chat body.
export function recordSecurity(
  event: SecurityKind,
  access: Actor | undefined,
  outcome: LogEntry["outcome"] = "success",
  details: Detail = {},
) {
  const at = new Date().toISOString();
  if (!Object.hasOwn(labels, event))
    throw new Error("Événement de sécurité inconnu.");
  if (!access?.workspaceId) {
    relay({
      event,
      outcome,
      at,
      alert: outcome === "failure",
      incident: details.incident,
    });
    return;
  }
  const ws = access.workspaceId,
    actor = access.userId ? pseudonym(ws, "member", access.userId) : "public";
  const last = db
    .prepare("SELECT seq,hash FROM security_heads WHERE workspace=?")
    .get(ws);
  const id = Number(last?.seq ?? 0) + 1,
    previous = String(last?.hash ?? "");
  const burst =
    event === "export" &&
    Number(
      db
        .prepare(
          "SELECT count(*) n FROM security_log WHERE workspace=? AND actor=? AND event='export' AND at>=?",
        )
        .get(ws, actor, new Date(Date.now() - 300_000).toISOString())?.n,
    ) >= 9;
  const transmission = details.transmission;
  const body: Omit<LogEntry, "hash" | "previous"> = {
    id,
    at,
    event,
    actor,
    outcome,
    alert: elevated.has(event) || burst || outcome === "failure",
    ...(details.reference
      ? { reference: pseudonym(ws, "object", details.reference) }
      : {}),
    ...(details.incident && /^[a-f0-9-]{36}$/.test(details.incident)
      ? { reference: details.incident }
      : {}),
    ...(transmission
      ? {
          transmission: {
            provider: transmission.provider,
            mode: transmission.mode,
            model:
              /^(?:gpt-|o[134](?:-|$)|claude-|mistral-|codestral-|ministral-|magistral-|devstral-)[a-zA-Z0-9_.-]{0,95}$/.test(
                transmission.model,
              )
                ? transmission.model
                : "modèle " + pseudonym(ws, "model", transmission.model),
            references: [...new Set(transmission.references)]
              .slice(0, 150)
              .map((x) => pseudonym(ws, "source", x)),
          },
        }
      : {}),
  };
  const payload = JSON.stringify(body),
    hash = tag("event", ws, id, previous, payload);
  db.exec("SAVEPOINT security_append");
  try {
    db.prepare("INSERT INTO security_log VALUES(?,?,?,?,?,?,?,?)").run(
      ws,
      id,
      at,
      event,
      actor,
      payload,
      previous,
      hash,
    );
    db.prepare("INSERT OR REPLACE INTO security_heads VALUES(?,?,?)").run(
      ws,
      id,
      hash,
    );
    if (id > capacity) {
      const marker = db
        .prepare(
          "SELECT seq,hash FROM security_log WHERE workspace=? AND seq=?",
        )
        .get(ws, id - capacity);
      if (marker) trim(ws, id, "");
    }
    db.exec("RELEASE security_append");
  } catch (e) {
    db.exec("ROLLBACK TO security_append; RELEASE security_append");
    throw e;
  }
  // The external copy anchors the chain independently of the local store.
  relay({
    workspace: pseudonym(ws, "workspace", ws),
    event,
    outcome,
    id,
    actor,
    at,
    alert: body.alert,
    hash,
    previous,
    reference: body.reference,
  });
}
export function securityJournal(ws: string, limit = 100) {
  const head = db
    .prepare("SELECT seq,hash FROM security_heads WHERE workspace=?")
    .get(ws);
  const rows = db
    .prepare(
      "SELECT * FROM security_log WHERE workspace=? ORDER BY seq DESC LIMIT ?",
    )
    .all(ws, limit);
  let next = Number(head?.seq ?? 0),
    expected = String(head?.hash ?? "");
  const events: LogEntry[] = [];
  let intact = true;
  for (const row of rows) {
    const payload = String(row.payload),
      previous = String(row.previous);
    if (
      next !== row.seq ||
      expected !== row.hash ||
      tag("event", ws, next, previous, payload) !== expected
    ) {
      intact = false;
      break;
    }
    const item = JSON.parse(payload);
    if (
      item.id !== next ||
      item.at !== row.at ||
      item.event !== row.event ||
      item.actor !== row.actor
    ) {
      intact = false;
      break;
    }
    events.push({ ...item, previous, hash: expected });
    next--;
    expected = previous;
  }
  if (rows.length < limit || limit >= capacity) {
    const floor = db
      .prepare("SELECT seq,hash,seal FROM security_floor WHERE workspace=?")
      .get(ws);
    if (floor)
      intact =
        intact &&
        floor.seq === next &&
        floor.hash === expected &&
        floor.seal === tag("floor", ws, next, expected);
    else intact = intact && next === 0 && expected === "";
  }
  return { events, intact };
}
export function securityPrefs(ws: string) {
  const row = db
    .prepare("SELECT * FROM security_preferences WHERE workspace=?")
    .get(ws);
  const blocked = db
    .prepare("SELECT provider FROM security_ai_denials WHERE workspace=?")
    .all(ws)
    .map((r) => String(r.provider));
  return {
    blocked: providerIds.filter((p) => blocked.includes(p)),
    paused: !!row?.paused,
    revision: Number(row?.revision || 0),
    acknowledged: Number(row?.ack || 0),
  };
}
export function requireAiEnabled(
  ws: string,
  provider: Provider,
  revision?: number,
) {
  const state = securityPrefs(ws);
  if (state.blocked.includes(provider))
    throw new PublicError(
      "Le cabinet interdit les envois à ce fournisseur.",
      403,
    );
  if (state.paused || (revision !== undefined && revision !== state.revision))
    throw new PublicError(
      state.paused
        ? "Les transmissions IA sont suspendues par l’administrateur."
        : "Les autorisations IA ont changé. Rouvrez l’aperçu.",
      403,
    );
  return state.revision;
}
