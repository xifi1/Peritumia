import { PublicError } from "./public-error";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { Matter } from "../src/types";
import { formatFee } from "../shared/matter-fees";
import {
  idleLimit,
  measured,
  feeForMinutes,
  type TrackedTime,
  type TimeSettings,
  type TimeData,
} from "../shared/time-tracking";
import { currentAccess } from "./access";
import { auditMatter } from "./matter-policy";
import { db, get } from "./store";
import { deadlineMembers } from "./deadlines";
import { feeStatement, saveFeeStatement } from "./matter-fees";

db.exec(`CREATE TABLE IF NOT EXISTS validated_time(
 matter_id TEXT NOT NULL REFERENCES matter_fees(matter_id) ON DELETE CASCADE,
 entry_id TEXT NOT NULL,
 minutes INTEGER NOT NULL CHECK(minutes>0),
 PRIMARY KEY(matter_id,entry_id)
);
CREATE TRIGGER IF NOT EXISTS prune_validated_time AFTER UPDATE OF content ON matter_fees BEGIN
 DELETE FROM validated_time WHERE matter_id=NEW.matter_id AND NOT EXISTS (
   SELECT 1 FROM json_each(NEW.content, '$.entries') e
   WHERE json_extract(e.value,'$.id')=entry_id AND json_extract(e.value,'$.kind')='service'
 );
END;
CREATE TABLE IF NOT EXISTS time_settings(
 matter_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
 content TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS active_timers(
 workspace_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 content TEXT NOT NULL,
 PRIMARY KEY (workspace_id,user_id)
);
CREATE TABLE IF NOT EXISTS interrupted_timers(
 workspace_id TEXT NOT NULL, user_id TEXT NOT NULL,
 matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 content TEXT NOT NULL,
 PRIMARY KEY(workspace_id,user_id,matter_id)
)`);
const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const revision = z.number().int().nonnegative();
const hourly = z.number().int().min(0).max(999999999);
const settings = z.object({
  revision,
  budget: z.number().int().positive().max(99999999999).nullable(),
  rates: z
    .array(z.object({ userId: z.string().min(1), cents: hourly.nullable() }))
    .max(500),
});
const label = z.string().trim().min(1).max(500);
const guard = { id: z.uuid(), revision };
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), matterId: z.uuid(), label }),
  z.object({
    action: z.literal("pulse"),
    ...guard,
    since: z.number().int().min(0).max(idleLimit).default(0),
  }),
  z.object({ action: z.enum(["pause", "resume", "discard"]), ...guard }),
  z.object({
    action: z.literal("validate"),
    ...guard,
    label,
    minutes: z.number().int().min(1).max(1440),
    hourly,
    date: z.iso.date(),
    expected: revision,
    settingsRevision: revision,
  }),
]);
function requireMatter(id: string) {
  const matter = get<Matter & { ownerId: string }>("matters", id);
  if (!matter) throw fail("Dossier introuvable.", 404);
  return matter;
}
function canManage(matter: Matter & { ownerId: string }) {
  const { userId, role } = currentAccess();
  return (
    role === "admin" ||
    (matter.visibility === "private" &&
      matter.ownerId === userId &&
      role !== "reader")
  );
}
export function configured(id: string): TimeSettings {
  const row = db
    .prepare("SELECT content FROM time_settings WHERE matter_id=?")
    .get(id);
  return row
    ? JSON.parse(String(row.content))
    : { revision: 0, budget: null, rates: [] };
}
const suggestions = [
  "Étude du dossier",
  "Entretien avec le client",
  "Recherche juridique",
  "Préparation d’audience",
];
export function timeData(id: string): TimeData {
  const matter = requireMatter(id);
  const { workspaceId, userId } = currentAccess(true);
  const all = canManage(matter);
  const members = deadlineMembers(id).members.filter(
    (m) => all || m.id === userId,
  );
  const config = configured(id);
  const recent = db
    .prepare(
      `SELECT kind,id FROM records WHERE workspace_id=? AND kind IN ('drafts','pieces')
 AND json_extract(data,'$.matterId')=? ORDER BY rowid DESC LIMIT 10`,
    )
    .all(workspaceId, id);
  const ideas = new Set<string>();
  for (const row of recent) {
    const record = get<{ title?: string; name?: string }>(
      String(row.kind),
      String(row.id),
    );
    if (record?.title) ideas.add("Rédaction · " + record.title);
    if (record?.name)
      ideas.add("Analyse de pièce · " + record.name.slice(0, 200));
  }
  return {
    ...config,
    members,
    canManage: all,
    currentUserId: userId,
    rates: config.rates.filter((rate) =>
      members.some((member) => member.id === rate.userId),
    ),
    suggestions: [...Array.from(ideas).slice(0, 4), ...suggestions],
    statement: feeStatement(id),
  };
}
export function updateTimeSettings(id: string, input: unknown) {
  currentAccess(true);
  const matter = requireMatter(id);
  if (!canManage(matter))
    throw fail(
      "Seul un administrateur peut régler les tarifs de ce dossier partagé.",
      403,
    );
  const next = settings.parse(input);
  const { members } = deadlineMembers(id);
  if (
    next.rates.some(
      (rate) => !members.some((member) => member.id === rate.userId),
    ) ||
    new Set(next.rates.map((rate) => rate.userId)).size !== next.rates.length
  )
    throw fail("Vérifiez les collaborateurs autorisés sur ce dossier.");
  if (next.revision !== configured(id).revision)
    throw fail("Les tarifs ont changé. Rouvrez les paramètres.", 409);
  next.revision++;
  db.prepare(
    "INSERT INTO time_settings VALUES(?,?) ON CONFLICT(matter_id) DO UPDATE SET content=excluded.content",
  ).run(id, JSON.stringify(next));
  auditMatter(id, "Budget et tarifs horaires mis à jour");
  return timeData(id);
}
export function currentTimer(now = Date.now()): TrackedTime | null {
  const { workspaceId, userId, role } = currentAccess();
  if (role === "reader") return null;
  const rows = db
    .prepare(
      `SELECT matter_id,content,0 rank FROM active_timers WHERE workspace_id=? AND user_id=?
       UNION ALL SELECT matter_id,content,1 rank FROM interrupted_timers WHERE workspace_id=? AND user_id=?
       ORDER BY rank, matter_id`,
    )
    .all(workspaceId, userId, workspaceId, userId);
  for (const row of rows) {
    const matter = get<Matter>("matters", String(row.matter_id));
    if (!matter) continue;
    const timer: TrackedTime = {
      ...JSON.parse(String(row.content)),
      title: matter.title,
    };
    const state = measured(timer, now);
    return state.idle
      ? { ...timer, started: null, elapsed: state.elapsed, idle: true }
      : timer;
  }
  return null;
}
// A change of access can make the current timer invisible. Preserve its
// elapsed time before replacing the slot, without disclosing the matter.
function reserveTimerSlot(
  workspaceId: string,
  userId: string,
  mid: string,
  now: number,
) {
  const previous = db
    .prepare(
      "SELECT matter_id,content FROM active_timers WHERE workspace_id=? AND user_id=?",
    )
    .get(workspaceId, userId);
  if (previous && previous.matter_id !== mid) {
    const hidden: TrackedTime = JSON.parse(String(previous.content));
    const paused = {
      ...hidden,
      elapsed: measured(hidden, now).elapsed,
      started: null,
      revision: hidden.revision + 1,
    };
    db.prepare("INSERT INTO interrupted_timers VALUES(?,?,?,?)").run(
      workspaceId,
      userId,
      previous.matter_id,
      JSON.stringify(paused),
    );
  }
  db.prepare(
    "DELETE FROM interrupted_timers WHERE workspace_id=? AND user_id=? AND matter_id=?",
  ).run(workspaceId, userId, mid);
}
export function changeTimer(input: unknown, now = Date.now()) {
  const { workspaceId, userId } = currentAccess(true);
  const data = action.parse(input);
  db.exec("SAVEPOINT change_timer");
  try {
    let timer = currentTimer(now);
    const previousMatter = timer?.matterId;
    if (data.action === "start") {
      const matter = requireMatter(data.matterId);
      if (timer)
        throw fail("Un minuteur est déjà ouvert dans cet espace.", 409);
      timer = {
        id: randomUUID(),
        matterId: matter.id,
        title: matter.title,
        revision: 0,
        label: data.label,
        started: now,
        createdAt: now,
        lastActivity: now,
        elapsed: 0,
        idle: false,
      };
    } else {
      if (!timer || data.id !== timer.id || data.revision !== timer.revision)
        throw fail("Ce minuteur a changé. Vérifiez son état.", 409);
      if (data.action === "validate") {
        if (timer.started !== null)
          throw fail("Mettez le minuteur en pause avant validation.", 409);
        const { matterId } = timer;
        const config = configured(matterId);
        const rate = config.rates.find((r) => r.userId === userId)?.cents;
        if (
          config.revision !== data.settingsRevision ||
          (rate != null && rate !== data.hourly)
        )
          throw fail("Le tarif a changé. Rouvrez la diligence.", 409);
        const member = deadlineMembers(matterId).members.find(
          (m) => m.id === userId,
        );
        if (!member) throw fail("Collaborateur non autorisé.", 403);
        const { revision, ...content } = feeStatement(matterId);
        if (revision !== data.expected)
          throw fail("Le relevé a changé. Rouvrez la diligence.", 409);
        const entry = {
          id: timer.id,
          date: data.date,
          kind: "service",
          approval: "",
          label: [
            data.label,
            member.name,
            data.minutes + " min",
            formatFee(data.hourly) + "/h TTC",
          ].join(" · "),
          cents: feeForMinutes(data.minutes, data.hourly),
        };
        saveFeeStatement(matterId, {
          expected: revision,
          content: { ...content, entries: [...content.entries, entry] },
        });
        db.prepare(
          "INSERT INTO validated_time(matter_id,entry_id,minutes) VALUES(?,?,?)",
        ).run(matterId, entry.id, data.minutes);
        auditMatter(matterId, "Diligence chronométrée validée");
        timer = null;
      } else if (data.action === "discard") timer = null;
      else if (data.action === "pause") {
        timer.elapsed = measured(timer, now).elapsed;
        timer.started = null;
        timer.revision++;
      } else if (data.action === "resume") {
        if (timer.started !== null)
          throw fail("Le minuteur est déjà actif.", 409);
        timer.started = timer.lastActivity = now;
        timer.idle = false;
        timer.revision++;
      } else if (data.action === "pulse" && timer.started !== null)
        timer.lastActivity = Math.max(timer.lastActivity, now - data.since);
    }
    const mid = timer?.matterId ?? previousMatter;
    if (mid) reserveTimerSlot(workspaceId, userId, mid, now);
    if (timer)
      db.prepare(
        `INSERT INTO active_timers VALUES(?,?,?,?) ON CONFLICT(workspace_id,user_id) DO UPDATE SET
     content=excluded.content,matter_id=excluded.matter_id`,
      ).run(workspaceId, userId, timer.matterId, JSON.stringify(timer));
    else
      db.prepare(
        "DELETE FROM active_timers WHERE workspace_id=? AND user_id=?",
      ).run(workspaceId, userId);
    db.exec("RELEASE change_timer");
    return { timer, now };
  } catch (e) {
    db.exec("ROLLBACK TO change_timer; RELEASE change_timer");
    throw e;
  }
}
export const timeApi = Router();
timeApi.get("/time", (req, res) =>
  res.json({ timer: currentTimer(), now: Date.now() }),
);
timeApi.post("/time", (req, res) => res.json(changeTimer(req.body)));
timeApi.get("/matters/:id/time", (req, res) =>
  res.json(timeData(req.params.id)),
);
timeApi.post("/matters/:id/time", (req, res) =>
  res.json(updateTimeSettings(req.params.id, req.body)),
);
