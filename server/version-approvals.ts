import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import type {
  ApprovalHistory,
  AssignedApproval,
  VersionApproval,
} from "../shared/version-approvals";
import type { Draft, Matter } from "../src/types";
import { currentAccess, requireAdmin } from "./access";
import { activeCoverage, independentReviewer } from "./absences";
import { auditMatter } from "./matter-policy";
import {
  policyFor,
  allowedMember,
  canReadDraftVersion,
  db,
  get,
  draftVersions,
} from "./store";

db.exec(`CREATE TABLE IF NOT EXISTS version_approvals (
  id TEXT PRIMARY KEY,
  draftId TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  versionId TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  requesterId TEXT NOT NULL, requesterName TEXT NOT NULL,
  reviewerId TEXT NOT NULL, reviewerName TEXT NOT NULL,
  requestedAt TEXT NOT NULL, state TEXT NOT NULL,
  decidedAt TEXT, comment TEXT NOT NULL DEFAULT ''
);
DROP INDEX IF EXISTS active_version_approval;
CREATE UNIQUE INDEX IF NOT EXISTS pending_version_approval ON version_approvals(versionId) WHERE state='pending';
CREATE UNIQUE INDEX IF NOT EXISTS reviewer_version_approval ON version_approvals(versionId,reviewerId) WHERE state <> 'cancelled';
CREATE INDEX IF NOT EXISTS approvals_by_draft ON version_approvals(draftId);
CREATE INDEX IF NOT EXISTS approvals_for_reviewer ON version_approvals(reviewerId,state);
CREATE TABLE IF NOT EXISTS delegated_approvals (
  request_id TEXT PRIMARY KEY REFERENCES version_approvals(id) ON DELETE CASCADE,
  original_id TEXT NOT NULL, original_name TEXT NOT NULL
);`);

const fail = (status: number, message: string) =>
  new PublicError(message, status);
function sharedDraft(id: string) {
  const draft = get<Draft>("drafts", id);
  if (!draft) throw fail(404, "Document introuvable.");
  return (
    !!draft.matterId &&
    get<Matter>("matters", draft.matterId)?.visibility === "team" &&
    db
      .prepare("SELECT kind FROM workspaces WHERE id=?")
      .get(currentAccess().workspaceId)?.kind === "team"
  );
}
function writableVersion(draftId: string, versionId: string) {
  currentAccess(true);
  if (!sharedDraft(draftId))
    throw fail(
      403,
      "Le visa entre collègues nécessite un dossier partagé du cabinet.",
    );
  if (!canReadDraftVersion(draftId, versionId))
    throw fail(404, "Version introuvable.");
}
function requiredApprovals(draftId: string) {
  return policyFor(get<Draft>("drafts", draftId)!.matterId).doubleApproval
    ? 2
    : 1;
}
function candidates(draftId: string) {
  const mid = get<Draft>("drafts", draftId)!.matterId;
  const access = currentAccess();
  return (
    db
      .prepare(
        `SELECT u.id,u.name FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.workspace_id=? AND m.user_id<>? AND m.role IN ('editor','admin') ORDER BY u.name,u.id`,
      )
      .all(access.workspaceId, access.userId) as { id: string; name: string }[]
  ).filter((r) => allowedMember(mid, r.id));
}
function maySubstitute(
  covers: ReturnType<typeof activeCoverage>,
  matterId: string,
  row: Pick<VersionApproval, "reviewerId" | "requesterId" | "versionId">,
) {
  const { userId } = currentAccess();
  return (
    covers(matterId, row.reviewerId, "approvals") &&
    independentReviewer(row.versionId, row.requesterId, userId)
  );
}
export const approvalApi = Router();
approvalApi.get("/drafts/:id/approvals", (req, res) => {
  const draftId = z.uuid().parse(req.params.id);
  const shared = !!sharedDraft(draftId);
  const matterId = get<Draft>("drafts", draftId)!.matterId;
  const covers = activeCoverage();
  const versions = new Set(draftVersions(draftId).map((v) => v.id));
  const result: ApprovalHistory = {
    shared,
    requiredApprovals: requiredApprovals(draftId),
    candidates:
      shared && currentAccess().role !== "reader" ? candidates(draftId) : [],
    requests: (
      db
        .prepare(
          "SELECT a.*,d.original_name AS originalReviewerName FROM version_approvals a LEFT JOIN delegated_approvals d ON a.id=d.request_id WHERE draftId=? ORDER BY a.rowid DESC",
        )
        .all(draftId) as Omit<VersionApproval, "delegated">[]
    )
      .filter((request) => versions.has(request.versionId))
      .map((r) => ({
        ...r,
        delegated:
          shared && r.state === "pending" && maySubstitute(covers, matterId, r),
      })),
  };
  res.json(result);
});
export function assignedApprovals(all = false): (AssignedApproval & {
  reviewerId?: string;
  reviewerName?: string;
  requestedAt: string;
  matterId: string;
})[] {
  const access = all ? requireAdmin() : currentAccess();
  if (access.role === "reader") return [];
  const covers = activeCoverage();
  const rows = db
    .prepare(
      `SELECT a.draftId,a.versionId,a.requesterName,a.requestedAt,
      a.reviewerId,a.reviewerName,a.requesterId,
      json_extract(d.data,'$.matterId') AS matterId,
      json_extract(v.data,'$.number') AS versionNumber,json_extract(v.data,'$.title') AS title
    FROM version_approvals a JOIN records v ON v.id=a.versionId
    JOIN records d ON d.id=a.draftId
    WHERE v.workspace_id=? AND a.state='pending' ORDER BY a.requestedAt`,
    )
    .all(access.workspaceId) as (AssignedApproval & {
    reviewerId: string;
    reviewerName: string;
    requesterId: string;
    requestedAt: string;
    matterId: string;
  })[];
  return rows
    .filter(
      (row) =>
        (all ||
          row.reviewerId === access.userId ||
          maySubstitute(covers, row.matterId, row)) &&
        canReadDraftVersion(row.draftId, row.versionId) &&
        sharedDraft(row.draftId),
    )
    .map(({ requesterId, reviewerId, reviewerName, ...row }) => ({
      ...row,
      ...(all
        ? { reviewerId, reviewerName }
        : reviewerId !== access.userId
          ? { delegatedFor: reviewerName }
          : {}),
    }));
}
approvalApi.get("/assigned-approvals", (_req, res) => {
  res.json(assignedApprovals());
});
approvalApi.post("/drafts/:id/versions/:version/approvals", (req, res) => {
  const draftId = z.uuid().parse(req.params.id),
    versionId = z.uuid().parse(req.params.version);
  writableVersion(draftId, versionId);
  const { id, reviewerId } = z
    .object({ id: z.uuid(), reviewerId: z.uuid() })
    .parse(req.body);
  const requesterId = currentAccess().userId;
  const reviewer = candidates(draftId).find((x) => x.id === reviewerId);
  if (!reviewer)
    throw fail(
      400,
      "Choisissez un autre membre autorisé à rédiger dans ce dossier.",
    );
  const existing = db
    .prepare("SELECT * FROM version_approvals WHERE id=?")
    .get(id);
  if (
    existing?.versionId === versionId &&
    existing.requesterId === requesterId &&
    existing.reviewerId === reviewerId
  ) {
    return void res.json(existing);
  }
  const previous = db
    .prepare(
      "SELECT requesterId, reviewerId,state FROM version_approvals WHERE versionId=? AND state <> 'cancelled'",
    )
    .all(versionId);
  if (
    previous.length >= requiredApprovals(draftId) ||
    previous.some(
      (r) =>
        r.requesterId !== requesterId ||
        r.reviewerId === reviewerId ||
        r.state !== "approved",
    )
  )
    throw fail(
      409,
      "Un visa a déjà été demandé sur cette version. Rechargez son historique.",
    );
  const requester = db
    .prepare("SELECT name FROM users WHERE id=?")
    .get(requesterId)!;
  const created = db
    .prepare(
      `INSERT INTO version_approvals
    (id,draftId,versionId,requesterId,requesterName,reviewerId,reviewerName,requestedAt,state)
    VALUES(?,?,?,?,?,?,?,?,'pending') ON CONFLICT DO NOTHING RETURNING *`,
    )
    .get(
      id,
      draftId,
      versionId,
      requesterId,
      requester.name,
      reviewer.id,
      reviewer.name,
      new Date().toISOString(),
    );
  if (!created)
    throw fail(
      409,
      "Un visa a déjà été demandé sur cette version. Rechargez son historique.",
    );
  res.status(201).json(created);
});
approvalApi.post(
  "/drafts/:id/versions/:version/approvals/:requestId",
  (req, res) => {
    const draftId = z.uuid().parse(req.params.id),
      versionId = z.uuid().parse(req.params.version);
    writableVersion(draftId, versionId);
    const requestId = z.uuid().parse(req.params.requestId);
    const { state, comment } = z
      .object({
        state: z.enum(["approved", "corrections", "cancelled"]),
        comment: z.string().trim().max(4000).default(""),
      })
      .parse(req.body);
    const row = db
      .prepare(
        "SELECT * FROM version_approvals WHERE id=? AND draftId=? AND versionId=?",
      )
      .get(requestId, draftId, versionId);
    if (!row) throw fail(404, "Demande de visa introuvable.");
    const access = currentAccess(true);
    const matterId = get<Draft>("drafts", draftId)!.matterId;
    const delegated =
      state !== "cancelled" &&
      row.state === "pending" &&
      access.userId !== row.reviewerId &&
      maySubstitute(activeCoverage(), matterId, {
        versionId,
        reviewerId: String(row.reviewerId),
        requesterId: String(row.requesterId),
      });
    if (
      state === "cancelled"
        ? access.userId !== row.requesterId && access.role !== "admin"
        : access.userId !== row.reviewerId && !delegated
    )
      throw fail(403, "Vous ne pouvez pas prendre cette décision sur ce visa.");
    if (state === "corrections" && !comment)
      throw fail(400, "Précisez la correction demandée.");
    if (row.state === state && row.comment === comment)
      return void res.json(row);
    if (delegated) {
      // The actual signatory counts toward the double approval rule.
      db.exec("SAVEPOINT delegated_approval");
      try {
        const signed = db
          .prepare(
            `UPDATE OR IGNORE version_approvals SET state=?,comment=?,decidedAt=?,
          reviewerId=?,reviewerName=(SELECT name FROM users WHERE id=?)
          WHERE id=? AND state='pending' RETURNING *`,
          )
          .get(
            state,
            comment,
            new Date().toISOString(),
            access.userId,
            access.userId,
            requestId,
          );
        if (!signed)
          throw fail(409, "Ce visa a changé. Actualisez son historique.");
        db.prepare("INSERT INTO delegated_approvals VALUES(?,?,?)").run(
          requestId,
          row.reviewerId,
          row.reviewerName,
        );
        auditMatter(matterId, "Décision sur un visa délégué");
        db.exec("RELEASE delegated_approval");
        return void res.json({
          ...signed,
          originalReviewerName: row.reviewerName,
        });
      } catch (error) {
        db.exec("ROLLBACK TO delegated_approval; RELEASE delegated_approval");
        throw error;
      }
    }
    const changed = db
      .prepare(
        `UPDATE version_approvals SET state=?,comment=?,decidedAt=?
    WHERE id=? AND state='pending' RETURNING *`,
      )
      .get(state, comment, new Date().toISOString(), requestId);
    if (!changed) throw fail(409, "Cette demande de visa a déjà été traitée.");
    res.json(changed);
  },
);
