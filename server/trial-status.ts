import { db } from "./store";

// The creator's shortcut and the classification of an active workspace are
// distinct. A colleague in the same trial must get the same safeguards.
export function isTrialWorkspace(workspaceId: string): boolean {
  return (
    !!db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='trial_workspaces'",
      )
      .get() &&
    !!db
      .prepare("SELECT 1 FROM trial_workspaces WHERE workspace_id=?")
      .get(workspaceId)
  );
}
