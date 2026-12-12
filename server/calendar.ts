import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { db } from "./store";
import { currentAccess, runWithAccess, type Role } from "./access";
import { serverMode } from "./runtime";
import { auditMatter, mayExport } from "./matter-policy";
import { calendarCode, listDeadlines } from "./deadlines";
import type { Deadline } from "../shared/deadlines";

const digest = (s: string) => createHash("sha256").update(s).digest("hex");
// Install after the accounts schema. A change of access or password breaks old links.
export function setupCalendar() {
  db.exec(
    "CREATE TABLE IF NOT EXISTS calendar_links(workspace_id TEXT NOT NULL,user_id TEXT NOT NULL,digest TEXT NOT NULL UNIQUE,expires INTEGER NOT NULL, PRIMARY KEY(workspace_id,user_id), FOREIGN KEY(user_id,workspace_id) REFERENCES memberships(user_id,workspace_id) ON DELETE CASCADE)",
  );
  db.exec(
    "CREATE TRIGGER IF NOT EXISTS retire_calendar AFTER UPDATE OF role ON memberships WHEN NEW.role<>OLD.role BEGIN DELETE FROM calendar_links WHERE workspace_id=OLD.workspace_id AND user_id=OLD.user_id; END; CREATE TRIGGER IF NOT EXISTS reset_calendar AFTER UPDATE OF password ON users BEGIN DELETE FROM calendar_links WHERE user_id=OLD.id; END;",
  );
}
const compact = (date: string) => date.replaceAll("-", "");
export function calendarText(rows: Deadline[], now = new Date()) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Peritumia//Agenda//FR",
    "CALSCALE:GREGORIAN",
  ];
  for (const row of rows) {
    const key = calendarCode(row.matterId, row.id);
    const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + key + "@peritumia",
      "SEQUENCE:" + row.revision,
      "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + compact(row.dueDate),
      "DURATION:P1D",
      "CLASS:PRIVATE",
      "TRANSP:TRANSPARENT",
      "SUMMARY:Échéance Peritumia · " + key.slice(0, 6),
      "END:VEVENT",
    );
  }
  return [...lines, "END:VCALENDAR", ""].join("\r\n");
}
export function issueCalendar() {
  const { workspaceId, userId } = currentAccess(true);
  const token = randomBytes(32).toString("base64url");
  const expires = Date.now() + 90 * 86400000;
  db.prepare(
    "INSERT INTO calendar_links VALUES(?,?,?,?) ON CONFLICT(workspace_id,user_id) DO UPDATE SET digest=excluded.digest,expires=excluded.expires",
  ).run(workspaceId, userId, digest(token), expires);
  for (const mid of new Set(
    listDeadlines()
      .filter((d) => d.assigneeId === userId && mayExport(d.matterId))
      .map((r) => r.matterId),
  ))
    auditMatter(mid, "Activation de l’abonnement aux dates attribuées");
  return { token, expires };
}
export function revokeCalendar() {
  const { workspaceId, userId } = currentAccess();
  db.prepare(
    "DELETE FROM calendar_links WHERE workspace_id=? AND user_id=?",
  ).run(workspaceId, userId);
}
export function calendarByToken(token: string) {
  if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) return;
  const record = db
    .prepare(
      "SELECT c.workspace_id,c.user_id,m.role FROM calendar_links c JOIN memberships m USING(user_id,workspace_id) WHERE c.digest=? AND c.expires>? AND m.role IN ('editor','admin')",
    )
    .get(digest(token), Date.now());
  if (!record) return;
  const userId = String(record.user_id);
  // Synchronous projection. No session or unrestricted query is exposed by this route.
  return runWithAccess(
    {
      workspaceId: String(record.workspace_id),
      userId,
      role: record.role as Role,
      sessionId: "calendar",
      validate: () => true,
    },
    () =>
      calendarText(
        listDeadlines().filter(
          (d) => d.assigneeId === userId && mayExport(d.matterId),
        ),
      ),
  );
}
export const publicCalendar = Router();
publicCalendar.get("/:token.ics", (req, res) => {
  res
    .set("Cache-Control", "private, no-store")
    .set("X-Robots-Tag", "noindex, nofollow");
  const result = serverMode ? calendarByToken(req.params.token) : undefined;
  if (!result) return void res.status(404).end();
  res.type("text/calendar").send(result);
});
export const calendarApi = Router();
calendarApi.post("/export", (req, res) => {
  const { id, matterId } = z
    .strictObject({ id: z.uuid().optional(), matterId: z.uuid().optional() })
    .parse(req.body);
  const rows = listDeadlines(matterId).filter(
    (d) => !d.completed && (!id || d.id === id) && mayExport(d.matterId),
  );
  if (!rows.length)
    return void res
      .status(403)
      .json({
        error: "Aucune échéance active exportable dans cette sélection.",
      });
  for (const mid of new Set(rows.map((r) => r.matterId)))
    auditMatter(mid, "Export de dates au format iCalendar");
  res.json({ text: calendarText(rows), count: rows.length });
});
calendarApi.get("/", (_req, res) => {
  const { workspaceId, userId } = currentAccess();
  const row = db
    .prepare(
      "SELECT expires FROM calendar_links WHERE workspace_id=? AND user_id=? AND expires>?",
    )
    .get(workspaceId, userId, Date.now());
  res.json({ enabled: serverMode, expires: row?.expires });
});
calendarApi.post("/", (req, res) => {
  if (!serverMode)
    return void res
      .status(403)
      .json({ error: "Un serveur HTTPS de cabinet est nécessaire." });
  z.strictObject({ confirmed: z.literal(true) }).parse(req.body);
  const link = issueCalendar();
  res.json({
    expires: link.expires,
    url: new URL("/agenda/" + link.token + ".ics", process.env.PUBLIC_APP_URL)
      .href,
  });
});
calendarApi.delete("/", (_req, res) => {
  revokeCalendar();
  res.json({ ok: true });
});
