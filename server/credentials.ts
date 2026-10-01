import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { readFileSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { db, dataDir } from "./store";
import { currentAccess, requireAdmin } from "./access";
import { createPersonalOpenlegi } from "./mcp";
import { parseOpenlegiConfig, type OpenlegiConfig } from "../shared/openlegi";
import type { Provider } from "../src/types";
import { customProvider, type ProviderConnection } from "../shared/providers";
import { validateProviderUrl } from "./provider-endpoints";
db.exec(
  "CREATE TABLE IF NOT EXISTS credentials (workspace_id TEXT NOT NULL, kind TEXT NOT NULL, sealed TEXT NOT NULL, PRIMARY KEY(workspace_id,kind))",
);
const keyPath = resolve(dataDir, "credentials.key");
if (
  !existsSync(keyPath) &&
  db.prepare("SELECT 1 FROM credentials LIMIT 1").get()
)
  throw new Error(
    "La clé de chiffrement est absente. Restaurez credentials.key depuis la sauvegarde de cette installation.",
  );
try {
  writeFileSync(keyPath, randomBytes(32), { flag: "wx", mode: 0o600 });
} catch (error: any) {
  if (error.code !== "EEXIST") throw error;
}
chmodSync(keyPath, 0o600);
const key = readFileSync(keyPath);
if (key.length !== 32)
  throw new Error("La clé de chiffrement locale est invalide.");
function read<T>(workspace: string, kind: string): T | undefined {
  const row = db
    .prepare("SELECT sealed FROM credentials WHERE workspace_id=? AND kind=?")
    .get(workspace, kind);
  if (!row) return;
  const [iv, tag, content] = String(row.sealed)
    .split(".")
    .map((s) => Buffer.from(s, "base64"));
  const cipher = createDecipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`${workspace}:${kind}`));
  cipher.setAuthTag(tag);
  return JSON.parse(
    Buffer.concat([cipher.update(content), cipher.final()]).toString(),
  );
}
function write(workspace: string, kind: string, value: unknown) {
  if (value === undefined) {
    db.prepare("DELETE FROM credentials WHERE workspace_id=? AND kind=?").run(
      workspace,
      kind,
    );
    return;
  }
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`${workspace}:${kind}`));
  const content = Buffer.concat([
    cipher.update(JSON.stringify(value)),
    cipher.final(),
  ]);
  const sealed = [iv, cipher.getAuthTag(), content]
    .map((v) => v.toString("base64"))
    .join(".");
  db.prepare(
    "INSERT INTO credentials VALUES(?,?,?) ON CONFLICT(workspace_id,kind) DO UPDATE SET sealed=excluded.sealed",
  ).run(workspace, kind, sealed);
}
export function getProviderConnection(
  provider: Provider,
): ProviderConnection | undefined {
  const value = read<string | ProviderConnection>(
    currentAccess().workspaceId,
    provider,
  );
  return typeof value === "string" ? { key: value } : value;
}
export const getProviderKey = (provider: Provider) =>
  getProviderConnection(provider)?.key;
export function setProviderKey(provider: Provider, value: string) {
  write(requireAdmin().workspaceId, provider, value || undefined);
}
export function configureProvider(
  provider: Provider,
  input: { key?: string; baseUrl?: string; remove?: boolean },
) {
  const workspace = requireAdmin().workspaceId;
  if (input.remove) return write(workspace, provider, undefined);
  if (!customProvider(provider)) {
    if (input.key === undefined) throw new Error("Renseignez la clé API.");
    return setProviderKey(provider, input.key);
  }
  const baseUrl = validateProviderUrl(provider, input.baseUrl || "");
  const previous = getProviderConnection(provider);
  // Never forward an existing secret to a newly entered destination.
  if (previous?.key && previous.baseUrl !== baseUrl && input.key === undefined)
    throw new Error(
      "L’adresse a changé. Saisissez à nouveau la clé pour cette destination, ou retirez la connexion pour repartir sans clé.",
    );
  const key = input.key ?? (previous?.baseUrl === baseUrl ? previous.key : "");
  if (
    (provider === "openwebui" || new URL(baseUrl).hostname === "ollama.com") &&
    !key
  )
    throw new Error("Une clé API est nécessaire pour cette connexion.");
  write(workspace, provider, { key, baseUrl });
}
const connections = new Map<
  string,
  {
    controller: ReturnType<typeof createPersonalOpenlegi>;
    loading?: Promise<unknown>;
  }
>();
const revisions = new Map<string, number>();
function advance(workspace: string) {
  const next = (revisions.get(workspace) || 0) + 1;
  revisions.set(workspace, next);
  return next;
}
function entry(workspace: string) {
  let value = connections.get(workspace);
  if (!value) {
    value = { controller: createPersonalOpenlegi() };
    connections.set(workspace, value);
  }
  return value;
}
export function openlegiStatus() {
  const workspace = currentAccess().workspaceId;
  const status = connections.get(workspace)?.controller.status();
  return {
    configured: !!read(workspace, "openlegi"),
    connected: !!status?.connected,
    tools: status?.tools || 0,
  };
}
export async function workspaceOpenlegi() {
  const access = currentAccess();
  const config = read<OpenlegiConfig>(access.workspaceId, "openlegi");
  if (!config) return undefined;
  const value = entry(access.workspaceId);
  if (!value.controller.current()) {
    value.loading ??= value.controller.configure(config).finally(() => {
      value.loading = undefined;
    });
    await value.loading;
  }
  currentAccess();
  if (connections.get(access.workspaceId) !== value)
    throw Object.assign(
      new Error("La connexion a changé. Relancez votre demande."),
      { status: 409 },
    );
  return value.controller.require();
}
export async function configureOpenlegi(input: unknown) {
  const access = requireAdmin();
  const config = parseOpenlegiConfig(input);
  const value = entry(access.workspaceId);
  const revision = advance(access.workspaceId);
  // Controller validates and swaps atomically; reject revoked administrators after I/O.
  const next = createPersonalOpenlegi();
  await next.configure(config);
  try {
    requireAdmin();
    if (revisions.get(access.workspaceId) !== revision)
      throw Object.assign(
        new Error("La configuration a changé. Relancez votre demande."),
        { status: 409 },
      );
  } catch (error) {
    await next.dispose();
    throw error;
  }
  connections.set(access.workspaceId, { controller: next });
  write(access.workspaceId, "openlegi", config);
  await value.controller.dispose();
  return openlegiStatus();
}
export async function removeOpenlegi() {
  const workspace = requireAdmin().workspaceId;
  advance(workspace);
  const old = connections.get(workspace);
  connections.delete(workspace);
  write(workspace, "openlegi", undefined);
  await old?.controller.dispose();
  return openlegiStatus();
}
