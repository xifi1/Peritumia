import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import {
  constants,
  openSync,
  closeSync,
  readFileSync,
  fstatSync,
} from "node:fs";
import { join } from "node:path";
import { db, dataDir } from "./store";
import { requireAdmin } from "./access";
import { securityCoverage } from "./auth";
import { documentSecurityStatus } from "./document-security";
import {
  pseudonym,
  recordSecurity,
  securityJournal,
  securityPrefs,
} from "./security-log";
import {
  checks,
  type Assessment,
  type BackupHealth,
  type Center,
} from "../shared/security-center";
import { controls } from "../shared/controls";
import { providerIds } from "../shared/providers";
import { getProviderConnection } from "./credentials";
import { storageStatus } from "./storage.mjs";
import { cspMode } from "./security-http";

const stamp = z.iso.datetime().optional();
const maintenance = z.object({
  lastBackupAt: stamp,
  lastVerifiedAt: stamp,
  lastRestoreAt: stamp,
  lastFailureAt: stamp,
});
export function backupHealth(
  path = join(dataDir, "maintenance-status.json"),
  now = Date.now(),
): BackupHealth {
  const budget = Number(process.env.PERITUMIA_BACKUP_MAX_HOURS || 24);
  const hours =
    Number.isInteger(budget) && budget > 0 && budget <= 8760 ? budget : 24;
  const unknown = { hours, state: "unknown" } as const;
  try {
    const fd = openSync(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.size > 4096) return unknown;
      const info = maintenance.parse(JSON.parse(readFileSync(fd, "utf8")));
      if (Object.values(info).some((v) => v && Date.parse(v) > now))
        return unknown;
      const last = Date.parse(info.lastBackupAt || "") || 0;
      return {
        ...info,
        hours,
        state:
          Date.parse(info.lastFailureAt || "") > last
            ? "failure"
            : !last
              ? "unknown"
              : now - last > hours * 3600000
                ? "stale"
                : "recent",
      };
    } finally {
      closeSync(fd);
    }
  } catch {
    return unknown;
  }
}
const stale = () =>
  new PublicError("Le suivi a changé. Actualisez le centre de sécurité.", 409);
const controlIds = new Set(controls.map((c) => c.id));
const assessment = z
  .strictObject({
    id: z.string().refine((id) => controlIds.has(id)),
    state: z.enum(
      Object.keys(checks) as [keyof typeof checks, ...(keyof typeof checks)[]],
    ),
    owner: z.string().trim().max(80),
    evidence: z.string().trim().max(120),
    due: z.union([z.literal(""), z.iso.date()]),
    updated: z.union([z.literal(""), z.iso.datetime()]),
  })
  .refine(
    (x) =>
      !["verified", "excepted"].includes(x.state) ||
      (x.evidence && x.owner && (x.state !== "excepted" || x.due)),
  );
function readCenter(report = false): Center {
  const { workspaceId: ws } = requireAdmin();
  const preferences = securityPrefs(ws);
  const { events, intact } = securityJournal(ws, 10100);
  const alerts = events.filter(
    (e) => e.alert && e.id > preferences.acknowledged,
  ).length;
  return {
    issuedAt: new Date().toISOString(),
    coverage: securityCoverage(ws),
    ...(report
      ? {}
      : {
          roster: db
            .prepare(
              `SELECT u.id,u.name,m.role,EXISTS(SELECT 1 FROM passkeys k WHERE k.user_id=u.id) enrolled
      FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=? ORDER BY m.role,u.name,u.id`,
            )
            .all(ws)
            .map((row) => ({
              name: String(row.name),
              role: String(row.role),
              actor: pseudonym(ws, "member", String(row.id)),
              enrolled: !!row.enrolled,
            })),
        }),
    intact,
    alerts,
    events: report ? events : events.slice(0, 200),
    ...preferences,
    checks: db
      .prepare(
        "SELECT item,assessment FROM security_controls WHERE workspace=? ORDER BY item",
      )
      .all(ws)
      // Keep retired assessments in storage without parsing or exporting them.
      .filter((r) => controlIds.has(String(r.item)))
      .map((r) => assessment.parse(JSON.parse(String(r.assessment)))),
    backup: backupHealth(),
    documents: documentSecurityStatus(),
    providers: providerIds.filter((id) => !!getProviderConnection(id)),
    csp: cspMode,
  };
}
function atomic(work: () => void) {
  db.exec("BEGIN IMMEDIATE");
  try {
    work();
    db.exec("COMMIT");
  } catch (e) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw e;
  }
}
export const securityApi = Router();
securityApi.get("/center", (_req, res) => res.json(readCenter()));
securityApi.post("/report", (_req, res) => {
  const a = requireAdmin();
  const { encrypted, engine, mode, rotatedAt, initializedAt } = storageStatus();
  recordSecurity("report", a);
  res.json({
    schema: "peritumia.security.1",
    ...readCenter(true),
    storage: { encrypted, engine, mode, rotatedAt, initializedAt },
    controls,
  });
});
securityApi.post("/check", (req, res) => {
  const a = requireAdmin(),
    ws = a.workspaceId;
  const item = assessment.parse(req.body);
  atomic(() => {
    const row = db
      .prepare(
        "SELECT assessment FROM security_controls WHERE workspace=? AND item=?",
      )
      .get(ws, item.id);
    const previous: Assessment | undefined = row
      ? JSON.parse(String(row.assessment))
      : undefined;
    if ((previous?.updated || "") !== item.updated) throw stale();
    item.updated = new Date(
      Math.max(Date.now(), previous ? Date.parse(previous.updated) + 1 : 0),
    ).toISOString();
    db.prepare("INSERT OR REPLACE INTO security_controls VALUES(?,?,?)").run(
      ws,
      item.id,
      JSON.stringify(item),
    );
    recordSecurity("control", a, "success", { reference: item.id });
  });
  res.json(item);
});
securityApi.post("/providers", (req, res) => {
  const a = requireAdmin(),
    ws = a.workspaceId;
  const data = z
    .strictObject({
      blocked: z.array(z.enum(providerIds)).max(providerIds.length),
      revision: z.number().int().nonnegative(),
    })
    .parse(req.body);
  atomic(() => {
    if (securityPrefs(ws).revision !== data.revision) throw stale();
    db.prepare("DELETE FROM security_ai_denials WHERE workspace=?").run(ws);
    const insert = db.prepare("INSERT INTO security_ai_denials VALUES (?,?)");
    for (const p of new Set(data.blocked)) insert.run(ws, p);
    db.prepare(
      "INSERT INTO security_preferences(workspace,revision) VALUES(?,1) ON CONFLICT(workspace) DO UPDATE SET revision=revision+1",
    ).run(ws);
    recordSecurity("provider", a);
  });
  res.json(readCenter());
});
securityApi.post("/respond", (req, res) => {
  const a = requireAdmin(),
    ws = a.workspaceId;
  const data = z
    .discriminatedUnion("action", [
      z.strictObject({
        action: z.literal("acknowledge"),
        through: z.number().int().positive(),
      }),
      z.strictObject({
        action: z.enum(["pause", "resume", "incident"]),
        revision: z.number().int().nonnegative(),
        confirmed: z.literal(true),
      }),
    ])
    .parse(req.body);
  atomic(() => {
    db.prepare(
      "INSERT OR IGNORE INTO security_preferences(workspace) VALUES(?)",
    ).run(ws);
    const old = securityPrefs(ws);
    if (data.action === "acknowledge") {
      if (
        data.through <= old.acknowledged ||
        !db
          .prepare("SELECT 1 FROM security_log WHERE workspace=? AND seq=?")
          .get(ws, data.through)
      )
        throw stale();
      db.prepare("UPDATE security_preferences SET ack=? WHERE workspace=?").run(
        data.through,
        ws,
      );
    } else {
      if (data.revision !== old.revision) throw stale();
      if (data.action === "incident") {
        // A pre-engagement form has no matter or deposit link yet.
        db.prepare(
          `UPDATE client_questionnaires SET revoked=1, sealed=NULL
           WHERE file_id IN (SELECT id FROM intake_files WHERE workspace_id=?)
           AND (revoked=0 OR sealed IS NOT NULL)`,
        ).run(ws);
        db.prepare(
          "UPDATE client_deposit_links SET revoked=1 WHERE revoked=0 AND matter_id IN (SELECT id FROM records WHERE workspace_id=? AND kind='matters')",
        ).run(ws);
        db.prepare("DELETE FROM calendar_links WHERE workspace_id=?").run(ws);
        db.prepare("DELETE FROM invitations WHERE workspace_id=?").run(ws);
      }
      db.prepare(
        "UPDATE security_preferences SET paused=?,revision=revision+1 WHERE workspace=?",
      ).run(Number(data.action !== "resume"), ws);
    }
    recordSecurity(data.action, a);
  });
  res.json(readCenter());
});
