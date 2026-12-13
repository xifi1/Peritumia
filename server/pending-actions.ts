import type { PendingAction } from "../shared/pending-actions";
import type { Matter } from "../src/types";
import { currentAccess } from "./access";
import { pendingDeposits } from "./client-deposits";
import { listDeadlines } from "./deadlines";
import { list } from "./store";
import { pendingSteps } from "./procedures";
import { assignedApprovals } from "./version-approvals";
import { contractObligations } from "./contract-obligations";
import { contractToday } from "../shared/signed-contracts";

export function pendingActions(): PendingAction[] {
  const { role, userId } = currentAccess();
  if (role === "reader") return [];
  const titles = new Map(list<Matter>("matters").map((m) => [m.id, m.title]));
  const actions: PendingAction[] = [];
  const today = contractToday();
  for (const row of contractObligations()) {
    const matterTitle = titles.get(row.matterId);
    if (
      !matterTitle ||
      row.assigneeId !== userId ||
      row.status !== "active" ||
      !row.dueDate ||
      !row.remindOn ||
      row.remindOn > today
    )
      continue;
    actions.push({
      kind: "contract",
      id: row.id,
      contractId: row.contractId,
      matterId: row.matterId,
      matterTitle,
      dueDate: row.dueDate,
      title: row.contractTitle + " · " + row.title,
    });
  }
  for (const row of listDeadlines()) {
    if (row.assigneeId !== userId) continue;
    actions.push({
      kind: "deadline",
      id: row.id,
      matterId: row.matterId,
      matterTitle: row.matterTitle,
      title: row.title,
      dueDate: row.dueDate,
    });
  }
  for (const row of assignedApprovals()) {
    const matterTitle = titles.get(row.matterId);
    if (!matterTitle) continue;
    actions.push({
      kind: "approval",
      matterId: row.matterId,
      matterTitle,
      draftId: row.draftId,
      versionId: row.versionId,
      versionNumber: row.versionNumber,
      title: row.title,
      requestedAt: row.requestedAt,
    });
  }
  for (const row of pendingDeposits([...titles.keys()])) {
    actions.push({
      kind: "deposit",
      id: row.id,
      matterId: row.matterId,
      matterTitle: titles.get(row.matterId)!,
      receipt: row.receipt,
      title: row.label + " · " + row.name,
      receivedAt: row.receivedAt,
    });
  }
  for (const [matterId, matterTitle] of titles)
    for (const step of pendingSteps(matterId))
      actions.push({ kind: "procedure", matterId, matterTitle, ...step });
  return actions;
}
