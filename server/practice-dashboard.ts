import type { Dashboard, PracticeAction } from "../shared/practice-dashboard";
import { serviceBudget } from "../shared/time-tracking";
import { needsContractAction } from "../shared/signed-contracts";
import type { Matter } from "../src/types";
import { requireAdmin } from "./access";
import { db, list, allowedMember } from "./store";
import { assignedApprovals } from "./version-approvals";
import { activeSteps } from "./procedures";
import { listDeadlines } from "./deadlines";
import { contractPortfolio } from "./signed-contracts";
import { contractObligations } from "./contract-obligations";
import { feeStatement } from "./matter-fees";
import { configured } from "./time-tracking";

// Only keep a timestamp for writes without their own dated history. A read,
// an autosave or opening the dashboard must not reset the period of inactivity.
export function initActivity() {
  db.exec(`CREATE TABLE IF NOT EXISTS matter_activity(
 matter_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
 last_write TEXT NOT NULL)`);
  const tables = [
    "matter_notes",
    "matter_deadlines",
    "matter_fees",
    "signed_contracts",
    "contract_obligations",
    "contract_amendments",
    "contract_performances",
    "matter_practice",
    "matter_litigation",
    "case_analysis",
    "document_review_rows",
    "client_deposit_items",
    "research_sheets",
    "client_piece_requests",
    "matter_runs",
    "matter_companies",
    "matter_handovers",
    "time_settings",
    "matter_policies",
  ];
  for (const table of tables) {
    if (
      !db
        .prepare("PRAGMA table_info(" + table + ")")
        .all()
        .some((col) => col.name === "matter_id")
    )
      continue;
    for (const action of ["INSERT", "UPDATE", "DELETE"]) {
      const key = (action === "DELETE" ? "OLD" : "NEW") + ".matter_id";
      db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS track_${table}_${action} AFTER ${action} ON main.${table}
       WHEN EXISTS(SELECT 1 FROM records WHERE kind='matters' AND id=${key})
       BEGIN INSERT INTO matter_activity(matter_id,last_write) VALUES(${key},strftime('%Y-%m-%dT%H:%M:%fZ','now'))
       ON CONFLICT(matter_id) DO UPDATE SET last_write=excluded.last_write;
       END`);
    }
  }
}

function activity(ids: string) {
  const rows = db
    .prepare(
      `WITH visible(id) AS (SELECT value FROM json_each(?))
 SELECT mid,max(at) latest FROM (
 SELECT matter_id mid, last_write at FROM matter_activity WHERE matter_id IN visible
 UNION ALL SELECT matter_id,at FROM matter_events WHERE matter_id IN visible
   AND event NOT LIKE 'Consultation%' AND event NOT LIKE 'Ouverture du document%'
   AND event <> 'Passage de la veille programmée'
 UNION ALL SELECT json_extract(data,'$.matterId'),coalesce(json_extract(data,'$.updatedAt'),json_extract(data,'$.createdAt'))
   FROM records WHERE kind IN ('pieces','drafts','conversations') AND json_extract(data,'$.matterId') IN visible
 ) GROUP BY mid`,
    )
    .all(ids);
  return new Map(rows.map((r) => [String(r.mid), String(r.latest ?? "")]));
}
export function practiceDashboard(): Dashboard {
  const { workspaceId, userId } = requireAdmin();
  const active = list<Matter>("matters").filter((m) => !m.closedAt);
  const visible = new Set(active.map((m) => m.id));
  const ids = JSON.stringify([...visible]);
  const latest = activity(ids);
  const minutes = new Map(
    db
      .prepare(
        `SELECT matter_id,sum(minutes) total FROM validated_time
 WHERE matter_id IN (SELECT value FROM json_each(?)) GROUP BY matter_id`,
      )
      .all(ids)
      .map((row) => [String(row.matter_id), Number(row.total)]),
  );
  const members = db
    .prepare(
      `SELECT u.id,u.name FROM memberships m JOIN users u ON u.id=m.user_id
 WHERE m.workspace_id=? AND m.role IN ('editor','admin') ORDER BY u.name,u.id`,
    )
    .all(workspaceId)
    .map((row) => ({ id: String(row.id), name: String(row.name) }));
  const names = new Map(members.map((m) => [m.id, m.name]));
  const shared = new Set(
    active.filter((m) => m.visibility === "team").map((m) => m.id),
  );
  const actions: PracticeAction[] = [];
  function add(action: PracticeAction) {
    if (!visible.has(action.matterId)) return;
    const name =
      (shared.has(action.matterId) || action.assigneeId === userId) &&
      names.has(action.assigneeId) &&
      allowedMember(action.matterId, action.assigneeId)
        ? names.get(action.assigneeId)
        : undefined;
    actions.push({
      ...action,
      assigneeId: name ? action.assigneeId : "",
      assigneeName:
        name ||
        (action.assigneeId
          ? "À réattribuer"
          : action.assigneeName || "À attribuer"),
    });
  }
  for (const d of listDeadlines()) {
    add({
      kind: "deadline",
      matterId: d.matterId,
      id: d.id,
      title: d.title,
      assigneeId: d.assigneeId,
      assigneeName: d.assigneeName,
      dueDate: d.dueDate,
    });
  }
  for (const d of contractObligations()) {
    if (d.status === "active")
      add({
        kind: "obligation",
        matterId: d.matterId,
        id: d.id,
        title: d.contractTitle + " · " + d.title,
        contractId: d.contractId,
        assigneeId: d.assigneeId,
        assigneeName: d.assigneeName,
        dueDate: d.dueDate,
      });
  }
  for (const c of contractPortfolio()) {
    if (needsContractAction(c))
      add({
        kind: "notice",
        matterId: c.matterId,
        id: c.id,
        title: c.title,
        contractId: c.id,
        assigneeId: "",
        assigneeName: c.owner,
        dueDate: c.noticeBy,
      });
  }
  for (const d of assignedApprovals(true)) {
    add({
      kind: "approval",
      matterId: d.matterId,
      id: d.versionId,
      title: d.title + " · v" + d.versionNumber,
      draftId: d.draftId,
      requestedAt: d.requestedAt,
      assigneeId: d.reviewerId ?? "",
      assigneeName: d.reviewerName ?? "",
      dueDate: null,
    });
  }
  const matters = active.map((m) => {
    for (const s of activeSteps(m.id))
      add({
        kind: "procedure",
        matterId: m.id,
        id: s.id,
        title: s.title,
        assigneeId: s.assigneeId ?? "",
        assigneeName: "",
        dueDate: null,
      });
    const { budget } = configured(m.id);
    const lastActivity =
      [m.createdAt, m.updatedAt, latest.get(m.id) ?? ""]
        .filter(Boolean)
        .sort()
        .at(-1) ?? "";
    return {
      id: m.id,
      title: m.title,
      lastActivity,
      minutes: minutes.get(m.id) ?? 0,
      budget,
      ...serviceBudget(feeStatement(m.id), budget),
    };
  });
  actions.sort(
    (a, b) =>
      (a.dueDate ?? "z").localeCompare(b.dueDate ?? "z") ||
      a.title.localeCompare(b.title, "fr"),
  );
  return { members, matters, actions };
}
