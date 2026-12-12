import { AsyncLocalStorage } from "node:async_hooks";
export type Role = "admin" | "editor" | "reader";
export type Access = {
  userId: string;
  workspaceId: string;
  role: Role;
  sessionId: string;
  validate: () => boolean;
};
// Changes invalidate in-flight operations and refresh existing tabs for affected users.
const epochs = new Map<string, number>();
export const memberEpoch = (workspace: string, user: string) =>
  epochs.get(workspace + "/" + user) ?? 0;
export function revokeMatterAccess(workspace: string, user: string) {
  epochs.set(workspace + "/" + user, memberEpoch(workspace, user) + 1);
}
const context = new AsyncLocalStorage<Access>();
export const runWithAccess = <T>(access: Access, work: () => T): T =>
  context.run(access, work);
export function currentAccess(write = false) {
  const access = context.getStore();
  if (
    !access ||
    !["admin", "editor", "reader"].includes(access.role) ||
    !access.validate()
  )
    throw Object.assign(
      new Error("Votre session ou vos droits ont changé. Reconnectez-vous."),
      { status: 401 },
    );
  if (write && access.role === "reader")
    throw Object.assign(
      new Error("Cet espace est accessible en lecture seule."),
      { status: 403 },
    );
  return access;
}
export function requireAdmin() {
  const access = currentAccess();
  if (access.role !== "admin")
    throw Object.assign(
      new Error(
        "Seul un administrateur peut gérer cet espace et ses connexions.",
      ),
      { status: 403 },
    );
  return access;
}
