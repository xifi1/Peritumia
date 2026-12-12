import type { PendingAction } from "../shared/pending-actions";
import type { Matter } from "../src/types";
import { currentAccess } from "./access";
import { pendingDeposits } from "./client-deposits";
import { listDeadlines } from "./deadlines";
import { list } from "./store";
import { pendingSteps } from "./procedures";
import { assignedApprovals } from "./version-approvals";

export function pendingActions(): PendingAction[] {
  const { role, userId } = currentAccess();
  if (role === "reader") return [];
  const titles = new Map(list<Matter>("matters").map((m) => [m.id, m.title]));
  const actions: PendingAction[] = [];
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
