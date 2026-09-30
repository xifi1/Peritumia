import { createMcpConnection } from "./mcp-client";
import { parseOpenlegiConfig, type OpenlegiStatus } from "../shared/openlegi";
const missing = () =>
  Object.assign(
    new Error(
      "Ajoutez votre connexion Openlegi dans Paramètres → Données & Openlegi.",
    ),
    { status: 400 },
  );

// One controller per workspace. No environment or owner configuration fallback.
export function createPersonalOpenlegi() {
  let active: ReturnType<typeof createMcpConnection> | undefined;
  let pending: ReturnType<typeof createMcpConnection> | undefined;
  let disposed = false;
  const status = (): OpenlegiStatus =>
    active?.status() ?? { configured: false, connected: false, tools: 0 };
  async function clear() {
    const connections = [active, pending];
    active = undefined;
    pending = undefined;
    await Promise.allSettled(
      connections.map((connection) => connection?.close()),
    );
  }
  return {
    status,
    current: () => active,
    require: () => {
      if (!active || disposed) throw missing();
      return active;
    },
    async configure(input: unknown) {
      if (disposed) throw missing();
      const config = parseOpenlegiConfig(input);
      const candidate = createMcpConnection(config.url, config.headers);
      const previousPending = pending;
      pending = candidate;
      await previousPending?.close();
      try {
        const tools = await candidate.getTools();
        if (pending !== candidate || disposed)
          throw Object.assign(
            new Error("La configuration a été annulée ou remplacée."),
            { status: 409 },
          );
        if (!tools.length)
          throw new Error(
            "Ce serveur ne propose aucun outil Openlegi compatible.",
          );
        const previous = active;
        active = candidate;
        pending = undefined;
        await previous?.close();
        return status();
      } catch (error) {
        if (pending === candidate) pending = undefined;
        await candidate.close();
        throw error;
      }
    },
    clear,
    async dispose() {
      disposed = true;
      await clear();
    },
  };
}
