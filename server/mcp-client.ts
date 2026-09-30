import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StreamableHTTPClientTransport,
  StreamableHTTPError,
} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import {
  ErrorCode,
  McpError,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";

type Connection = { client: Client; tools: Tool[]; expired: boolean };
const unavailable = (message: string) =>
  Object.assign(new Error(message), { status: 503 });
function expiredSession(error: unknown) {
  if (error instanceof StreamableHTTPError && error.code === 404) return true;
  // Some servers return HTTP 400 / JSON-RPC -32600 for a vanished session.
  return (
    (error instanceof StreamableHTTPError || error instanceof McpError) &&
    [400, ErrorCode.InvalidRequest].includes(error.code ?? 0) &&
    /session (?:not found|expired|does not exist|is (?:invalid|expired))/i.test(
      error.message,
    )
  );
}
const closedConnection = (error: unknown) =>
  error instanceof McpError && error.code === ErrorCode.ConnectionClosed;

export function createMcpConnection(
  url: string | undefined,
  headers: Record<string, string> = {},
) {
  let connection: Connection | undefined;
  let pending: Promise<Connection> | undefined;
  const status = () => ({
    configured: !!url,
    connected: !!connection,
    tools: connection?.tools.length ?? 0,
  });

  async function discard(stale: Connection) {
    if (connection === stale) connection = undefined;
    await stale.client.close().catch(() => {});
  }

  async function connect(): Promise<Connection> {
    if (connection) return connection;
    if (pending) return pending;
    if (!url)
      throw new Error(
        "Openlegi n’est pas configuré. Renseignez OPENLEGI_URL côté serveur.",
      );
    pending = (async () => {
      for (const mode of ["http", "sse"]) {
        const next = new Client(
          { name: "peritumia", version: "0.1.0" },
          { capabilities: {} },
        );
        const current: Connection = { client: next, tools: [], expired: false };
        // A delayed close from an old session must not invalidate its replacement.
        next.onclose = () => {
          if (connection === current) connection = undefined;
        };
        const transport =
          mode === "http"
            ? new StreamableHTTPClientTransport(new URL(url), {
                requestInit: { headers },
              })
            : new SSEClientTransport(new URL(url), {
                requestInit: { headers },
                eventSourceInit: {
                  fetch: (input, init) =>
                    fetch(input, {
                      ...init,
                      headers: {
                        ...headers,
                        ...Object.fromEntries(new Headers(init?.headers)),
                      },
                    }),
                },
              });
        try {
          await next.connect(transport, { timeout: 15000 });
          const result = await next.listTools(undefined, { timeout: 15000 });
          current.tools = result.tools.filter((t) =>
            /^(recherch|lister_|get_decision_|dernier_journal_officiel)/.test(
              t.name,
            ),
          );
          connection = current;
          return current;
        } catch {
          await next.close().catch(() => {});
        }
      }
      throw unavailable(
        "Connexion Openlegi impossible. Vérifiez l’adresse et les identifiants du serveur.",
      );
    })();
    try {
      return await pending;
    } finally {
      pending = undefined;
    }
  }

  async function callTool(name: string, args: Record<string, unknown>) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = await connect();
      // Recheck the newly advertised tools after every reconnection.
      if (!current.tools.some((t) => t.name === name))
        throw new Error("Outil non autorisé.");
      let result;
      try {
        result = await current.client.callTool(
          { name, arguments: args },
          undefined,
          { timeout: 45000 },
        );
      } catch (error) {
        if (
          expiredSession(error) ||
          (current.expired && closedConnection(error))
        ) {
          current.expired = true;
          await discard(current);
          if (attempt === 0) continue; // Retry only read-only tools, once, with a new initialized session.
          throw unavailable(
            "La session Openlegi reste indisponible après reconnexion. Réessayez dans un instant.",
          );
        }
        if (
          error instanceof StreamableHTTPError &&
          [401, 403].includes(error.code ?? 0)
        )
          throw unavailable(
            "Accès Openlegi refusé. Vérifiez les identifiants du serveur.",
          );
        throw unavailable(
          "La recherche Openlegi est indisponible. Réessayez dans un instant ou vérifiez les filtres.",
        );
      }
      if (result.isError)
        throw new Error(
          "La recherche Openlegi a échoué. Essayez d’autres termes ou vérifiez les filtres.",
        );
      return ((result.content as { type: string; text?: string }[]) || [])
        .filter((p) => p.type === "text")
        .map((p) => p.text)
        .join("\n")
        .slice(0, 55000);
    }
    throw unavailable("La recherche Openlegi est indisponible.");
  }

  return {
    status,
    connect: async () => (await connect()).client,
    getTools: async () => (await connect()).tools,
    callTool,
    close: async () => {
      const current = connection ?? (await pending);
      if (current) await discard(current);
    },
  };
}
