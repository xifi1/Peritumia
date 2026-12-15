import { randomUUID } from "node:crypto";
import { z } from "zod";
import type {
  Absences,
  Coverage,
  CoverageGap,
  CoverageTasks,
} from "../shared/cabinet";
import { dayInParis } from "../shared/prebilling";
import type { Matter } from "../src/types";
import { currentAccess } from "./access";
import { auditMatter } from "./matter-policy";
import { PublicError } from "./public-error";
import { allowedMember, canReadDraftVersion, db, get, list } from "./store";

db.exec(`CREATE TABLE IF NOT EXISTS matter_coverages (
 id TEXT PRIMARY KEY, matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 principal TEXT NOT NULL, substitute TEXT NOT NULL,
 starts TEXT NOT NULL, ends TEXT NOT NULL, deadlines INTEGER NOT NULL,
 approvals INTEGER NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS coverage_access_loss (
  coverage_id TEXT PRIMARY KEY REFERENCES matter_coverages(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS coverage_for_substitute ON matter_coverages(substitute,ends);
CREATE INDEX IF NOT EXISTS coverage_by_matter ON matter_coverages(matter_id,principal);
CREATE TRIGGER IF NOT EXISTS close_coverage_on_closure AFTER UPDATE OF data ON records
WHEN NEW.kind='matters' AND (json_extract(NEW.data,'$.closedAt') IS NOT NULL
 OR coalesce(json_extract(NEW.data,'$.visibility'),'private')<>'team')
BEGIN UPDATE matter_coverages SET cancelled=1 WHERE matter_id=NEW.id; END;`);
for (const op of ["INSERT", "UPDATE"]) {
  db.exec(`CREATE TRIGGER IF NOT EXISTS restrict_coverage_on_${op} AFTER ${op} ON matter_policies
  WHEN json_type(NEW.policy,'$.members')='array'
  BEGIN UPDATE matter_coverages SET cancelled=1 WHERE matter_id=NEW.matter_id AND
  (principal NOT IN (SELECT value FROM json_each(NEW.policy,'$.members')) OR
   substitute NOT IN (SELECT value FROM json_each(NEW.policy,'$.members'))); END;`);
}

// Installed by the authenticated router after membership tables are initialized.
export function initAbsences() {
  // A cancelled relay must not silently disappear when a substitute loses
  // access. Distinguish that event from an intentional cancellation.
  db.exec(`CREATE TRIGGER IF NOT EXISTS remember_coverage_access_loss
    AFTER UPDATE OF cancelled ON matter_coverages
    WHEN OLD.cancelled=0 AND NEW.cancelled=1 AND (
      NOT EXISTS(SELECT 1 FROM memberships u JOIN records m ON u.workspace_id=m.workspace_id
        WHERE m.id=NEW.matter_id AND u.user_id=NEW.substitute AND u.role IN ('editor','admin'))
      OR EXISTS(SELECT 1 FROM matter_policies p WHERE p.matter_id=NEW.matter_id
        AND json_type(p.policy,'$.members')='array'
        AND NEW.substitute NOT IN (SELECT value FROM json_each(p.policy,'$.members')))
    )
    BEGIN INSERT OR IGNORE INTO coverage_access_loss VALUES(NEW.id); END;`);
  for (const op of ["DELETE", "UPDATE"]) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS remove_coverage_on_${op} AFTER ${op} ON memberships
    ${op === "UPDATE" ? "WHEN NEW.role='reader'" : ""}
    BEGIN UPDATE matter_coverages SET cancelled=1 WHERE (principal=OLD.user_id OR substitute=OLD.user_id)
    AND matter_id IN (SELECT id FROM records WHERE kind='matters' AND workspace_id=OLD.workspace_id); END;`);
  }
}

export function canDelegate() {
  const { workspaceId, role } = currentAccess();
  return (
    role !== "reader" &&
    db.prepare("SELECT kind FROM workspaces WHERE id=?").get(workspaceId)
      ?.kind === "team"
  );
}

function guard() {
  if (!canDelegate())
    throw new PublicError(
      "Les délégations sont réservées aux rédacteurs du cabinet.",
      403,
    );
  return currentAccess(true);
}

// Use the very same independence checks in the visa decision and the alerts.
export function independentReviewer(
  versionId: string,
  requesterId: string,
  userId: string,
) {
  return (
    requesterId !== userId &&
    !db
      .prepare(
        "SELECT 1 FROM version_approvals WHERE versionId=? AND reviewerId=? AND state <> 'cancelled'",
      )
      .get(versionId, userId)
  );
}

type Pending = Omit<CoverageGap, "coverageId" | "alternatives"> & {
  reviewerId: string;
  requesterId: string;
};
function pendingVisas(): Pending[] {
  const { workspaceId } = currentAccess();
  return (
    db
      .prepare(
        `SELECT a.draftId,a.versionId,a.requestedAt,a.reviewerId,a.requesterId,
    json_extract(d.data,'$.matterId') matterId, json_extract(v.data,'$.number') versionNumber,
    json_extract(v.data,'$.title') title
    FROM version_approvals a JOIN records d ON d.id=a.draftId JOIN records v ON v.id=a.versionId
    WHERE a.state='pending' AND d.workspace_id=? AND v.workspace_id=?`,
      )
      .all(workspaceId, workspaceId) as Pending[]
  ).filter((r) => canReadDraftVersion(r.draftId, r.versionId));
}
// Historic snapshots may have originated in a different, restricted matter.
function versionVisibleTo(r: Pending, user: string) {
  const origin = db
    .prepare(
      `SELECT json_extract(v.data,'$.draft.matterId') origin, v.owner_id versionOwner,
    d.owner_id draftOwner,s.version_id shared
    FROM records v JOIN records d ON d.id=? LEFT JOIN shared_draft_versions s ON s.version_id=v.id WHERE v.id=?`,
    )
    .get(r.draftId, r.versionId)!;
  if (origin.shared || origin.origin === r.matterId) return true;
  if (!origin.origin) return origin.draftOwner === user;
  const source = db
    .prepare(
      "SELECT owner_id, json_extract(data,'$.visibility') visibility FROM records WHERE kind='matters' AND id=? AND workspace_id=?",
    )
    .get(origin.origin, currentAccess().workspaceId);
  return source
    ? source.owner_id === user ||
        (source.visibility === "team" &&
          allowedMember(String(origin.origin), user))
    : origin.versionOwner === user;
}
function eligibleReviewer(r: Pending, user: string) {
  return (
    independentReviewer(r.versionId, r.requesterId, user) &&
    versionVisibleTo(r, user)
  );
}

// Keep only the overlap of dates and tasks along each path. UNION deduplicates
// revisited states, including cycles not passing through the starting member.
function circularTasks(id: string, today: string): CoverageTasks | undefined {
  const result = db
    .prepare(
      `WITH RECURSIVE path(mid,root,member,lo,hi,d,v) AS (
    SELECT matter_id,principal,substitute,max(starts,?),ends,deadlines,approvals
    FROM matter_coverages WHERE id=? AND cancelled=0 AND ends>=?
    UNION
    SELECT p.mid,p.root,c.substitute,max(p.lo,c.starts),min(p.hi,c.ends),
      p.d AND c.deadlines,p.v AND c.approvals
    FROM path p JOIN matter_coverages c ON c.matter_id=p.mid AND c.principal=p.member
    WHERE p.member<>p.root AND c.cancelled=0 AND c.starts<=p.hi AND c.ends>=p.lo
      AND ((p.d AND c.deadlines) OR (p.v AND c.approvals))
  ) SELECT max(d) deadlines,max(v) approvals FROM path WHERE member=root`,
    )
    .get(today, id, today);
  return result?.deadlines || result?.approvals
    ? { deadlines: !!result.deadlines, approvals: !!result.approvals }
    : undefined;
}

// A later replacement can cover only one task or part of the original period.
// Once replaced, a previous warning must not reappear after a manual revocation.
function accessWarnings() {
  const { workspaceId, userId } = currentAccess();
  const today = dayInParis();
  const result = new Map<string, CoverageTasks>();
  const losses = db
    .prepare(
      `SELECT c.*,c.rowid AS sequence FROM coverage_access_loss l
    JOIN matter_coverages c ON c.id=l.coverage_id JOIN records m ON m.id=c.matter_id
    WHERE c.principal=? AND m.workspace_id=? AND c.ends>=?`,
    )
    .all(userId, workspaceId, today);
  for (const loss of losses) {
    const later = db
      .prepare(
        `SELECT starts,ends,deadlines,approvals FROM matter_coverages
      WHERE principal=? AND matter_id=? AND rowid>? AND starts<=? AND ends>=? ORDER BY starts`,
      )
      .all(userId, loss.matter_id, loss.sequence, loss.ends, loss.starts);
    const missing = (task: keyof CoverageTasks) => {
      if (!loss[task]) return false;
      let next = Date.parse(
        String(loss.starts) > today ? String(loss.starts) : today,
      );
      for (const row of later) {
        if (!row[task]) continue;
        if (Date.parse(String(row.starts)) > next) break;
        next = Math.max(next, Date.parse(String(row.ends)) + 86400000);
      }
      return next <= Date.parse(String(loss.ends));
    };
    const deadlines = missing("deadlines"),
      approvals = missing("approvals");
    if (deadlines || approvals)
      result.set(String(loss.id), { deadlines, approvals });
  }
  return result;
}

export function coverageGaps(
  pending?: Pending[],
  losses = accessWarnings(),
): CoverageGap[] {
  const { workspaceId, userId, role } = currentAccess();
  if (role === "reader") return [];
  const periods = db
    .prepare(
      `SELECT c.* FROM matter_coverages c JOIN records m ON c.matter_id=m.id
    WHERE m.workspace_id=? AND (principal=? OR substitute=?) AND (cancelled=0 OR c.id IN (SELECT value FROM json_each(?))) AND approvals=1 AND ends>=?`,
    )
    .all(
      workspaceId,
      userId,
      userId,
      JSON.stringify(
        [...losses].filter(([, tasks]) => tasks.approvals).map(([id]) => id),
      ),
      dayInParis(),
    );
  if (!periods.length) return [];
  const rows = pending ?? pendingVisas();
  const members = db
    .prepare(
      `SELECT u.name,u.id FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.workspace_id=? AND m.role IN ('editor','admin') ORDER BY u.name`,
    )
    .all(workspaceId);
  const gaps: CoverageGap[] = [];
  for (const period of periods) {
    const matterId = String(period.matter_id),
      sub = String(period.substitute);
    const m = get<Matter>("matters", matterId);
    if (
      !m ||
      m.closedAt ||
      m.visibility !== "team" ||
      !allowedMember(matterId, userId)
    )
      continue;
    for (const r of rows) {
      if (
        r.matterId !== matterId ||
        r.reviewerId !== period.principal ||
        (!period.cancelled && eligibleReviewer(r, sub))
      )
        continue;
      const alternatives = members
        .filter(
          (u) =>
            u.id !== period.principal &&
            u.id !== sub &&
            allowedMember(matterId, String(u.id)) &&
            eligibleReviewer(r, String(u.id)) &&
            !db
              .prepare(
                "SELECT 1 FROM matter_coverages WHERE principal=? AND matter_id=? AND cancelled=0 AND approvals=1 AND starts<=? AND ends>=?",
              )
              .get(u.id, matterId, period.ends, period.starts),
        )
        .map((u) => String(u.name));
      const { reviewerId, requesterId, ...details } = r;
      gaps.push({ ...details, coverageId: String(period.id), alternatives });
    }
  }
  return gaps;
}

export function absences(): Absences {
  const { workspaceId, userId } = guard();
  const matters = list<Matter>("matters").filter(
    (m) => !m.closedAt && m.visibility === "team",
  );
  const pending = pendingVisas();
  const losses = accessWarnings();
  const today = dayInParis();
  const candidates = db
    .prepare(
      `SELECT u.id, u.name, u.email FROM memberships m JOIN users u ON m.user_id=u.id
      WHERE m.workspace_id=? AND m.user_id<>? AND m.role IN ('editor','admin') ORDER BY u.name,u.id`,
    )
    .all(workspaceId, userId)
    .map((row) => ({
      id: String(row.id),
      name: String(row.name),
      email: String(row.email),
      blocked: pending
        .filter(
          (r) =>
            r.reviewerId === userId &&
            matters.some((m) => m.id === r.matterId) &&
            !eligibleReviewer(r, String(row.id)),
        )
        .map(({ matterId, title }) => ({ matterId, title })),
      matterIds: matters
        .filter((m) => allowedMember(m.id, String(row.id)))
        .map((m) => m.id),
    }))
    .filter((m) => m.matterIds.length);
  const periods = db
    .prepare(
      `SELECT a.*,u.name FROM matter_coverages a LEFT JOIN users u ON u.id=CASE WHEN a.principal=? THEN a.substitute ELSE a.principal END
    WHERE a.matter_id IN (SELECT value FROM json_each(?)) AND (a.principal=? OR a.substitute=?)
    ORDER BY a.ends DESC,a.starts DESC,a.rowid DESC`,
    )
    .all(userId, JSON.stringify(matters.map((m) => m.id)), userId, userId)
    .map((r): Coverage => ({
      id: String(r.id),
      matterId: String(r.matter_id),
      outgoing: r.principal === userId,
      colleague: String(r.name ?? "Ancien membre"),
      start: String(r.starts),
      end: String(r.ends),
      deadlines: !!r.deadlines,
      approvals: !!r.approvals,
      cancelled: !!r.cancelled,
      circular:
        !r.cancelled && String(r.ends) >= today
          ? circularTasks(String(r.id), today)
          : undefined,
      accessLost: losses.get(String(r.id)),
    }));
  return { candidates, periods, gaps: coverageGaps(pending, losses) };
}

// Computed per request using the server date, only for the current substitute.
// Ownership, private matters and access policies never change.
export function activeCoverage() {
  const { userId, workspaceId, role } = currentAccess();
  const map = new Map<string, { deadlines: boolean; approvals: boolean }>();
  const today = dayInParis();
  if (role !== "reader") {
    const rows = db
      .prepare(
        `SELECT matter_id, principal, deadlines, approvals FROM matter_coverages
      WHERE substitute=? AND cancelled=0 AND starts<=? AND ends>=?`,
      )
      .all(userId, today, today);
    for (const row of rows) {
      const mid = String(row.matter_id);
      const m = get<Matter>("matters", mid);
      if (
        !m ||
        m.closedAt ||
        m.visibility !== "team" ||
        !allowedMember(mid, userId) ||
        !allowedMember(mid, String(row.principal))
      )
        continue;
      const eligible = db
        .prepare(
          `SELECT count(*) n FROM memberships m JOIN workspaces w ON w.id=m.workspace_id
       WHERE w.kind='team' AND m.workspace_id=? AND m.user_id IN (?,?) AND m.role IN ('editor','admin')`,
        )
        .get(workspaceId, userId, row.principal);
      if (eligible?.n === 2)
        map.set(mid + "/" + row.principal, {
          deadlines: !!row.deadlines,
          approvals: !!row.approvals,
        });
    }
  }
  return (
    matterId: string,
    principal: string,
    kind: "deadlines" | "approvals",
  ) => !!map.get(matterId + "/" + principal)?.[kind];
}

const change = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("revoke"), id: z.uuid() }),
  z.strictObject({
    kind: z.literal("create"),
    substitute: z.uuid(),
    start: z.iso.date(),
    end: z.iso.date(),
    deadlines: z.boolean(),
    approvals: z.boolean(),
    matterIds: z.array(z.uuid()).min(1).max(500),
    confirmed: z.literal(true),
  }),
]);

export function changeAbsences(input: unknown) {
  const { userId, workspaceId } = guard();
  const a = change.parse(input);
  const today = dayInParis();
  db.exec("SAVEPOINT coverage");
  try {
    if (a.kind === "revoke") {
      const row = db
        .prepare(
          "SELECT * FROM matter_coverages WHERE id=? AND (principal=? OR substitute=?)",
        )
        .get(a.id, userId, userId);
      if (!row || !get("matters", String(row.matter_id)))
        throw new PublicError("Délégation introuvable.", 404);
      if (row.cancelled || String(row.ends) < today)
        throw new PublicError("Cette délégation est déjà terminée.", 409);
      db.prepare("UPDATE matter_coverages SET cancelled=1 WHERE id=?").run(
        a.id,
      );
      auditMatter(String(row.matter_id), "Délégation interrompue");
    } else {
      if (a.start < today || a.end < a.start)
        throw new PublicError("Vérifiez les dates de l’absence.");
      if (!a.deadlines && !a.approvals)
        throw new PublicError("Sélectionnez les tâches à déléguer.");
      if (
        a.substitute === userId ||
        !db
          .prepare(
            `SELECT 1 FROM memberships WHERE workspace_id=? AND user_id=? AND role IN ('editor','admin')`,
          )
          .get(workspaceId, a.substitute)
      )
        throw new PublicError("Choisissez un autre rédacteur habilité.", 403);
      for (const mid of a.matterIds) {
        const m = get<Matter>("matters", mid);
        if (
          !m ||
          m.closedAt ||
          m.visibility !== "team" ||
          !allowedMember(mid, a.substitute) ||
          !allowedMember(mid, userId)
        )
          throw new PublicError(
            "Vérifiez les dossiers partagés et les droits des deux membres.",
            403,
          );
        if (
          db
            .prepare(
              `SELECT 1 FROM matter_coverages WHERE matter_id=? AND principal=? AND cancelled=0 AND starts<=? AND ends>=?`,
            )
            .get(mid, userId, a.end, a.start)
        )
          throw new PublicError(
            "Une délégation couvre déjà cette période pour « " +
              m.title +
              " ». Vérifiez les dates.",
            409,
          );
        // The relay is direct. Refuse an overlapping chain (including a
        // reciprocal or longer cycle) on the same task and file.
        if (
          db
            .prepare(
              `SELECT 1 FROM matter_coverages WHERE matter_id=? AND cancelled=0
           AND (principal=? OR substitute=?) AND starts<=? AND ends>=?
           AND ((deadlines=1 AND ?) OR (approvals=1 AND ?))`,
            )
            .get(
              mid,
              a.substitute,
              userId,
              a.end,
              a.start,
              Number(a.deadlines),
              Number(a.approvals),
            )
        )
          throw new PublicError(
            "Ce relais serait circulaire ou en chaîne pendant la période. Choisissez un autre rédacteur ou ajustez les dates.",
            409,
          );
        db.prepare(
          `INSERT INTO matter_coverages (id,matter_id,principal,substitute,starts,ends,deadlines,approvals) VALUES(?,?,?,?,?,?,?,?)`,
        ).run(
          randomUUID(),
          mid,
          userId,
          a.substitute,
          a.start,
          a.end,
          Number(a.deadlines),
          Number(a.approvals),
        );
        auditMatter(
          mid,
          "Délégation du " +
            a.start +
            " au " +
            a.end +
            " · " +
            [a.deadlines && "échéances", a.approvals && "visas"]
              .filter(Boolean)
              .join(" et "),
        );
      }
    }
    db.exec("RELEASE coverage");
  } catch (error) {
    db.exec("ROLLBACK TO coverage; RELEASE coverage");
    throw error;
  }
}
