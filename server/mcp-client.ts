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
  options: { connectTimeoutMs?: number } = {},
) {
  let disposed = false;
  const clients = new Set<Client>();
  const assertActive = () => {
    if (disposed)
      throw unavailable(
        "La connexion Openlegi a été supprimée ou remplacée. Reconnectez-la dans les paramètres.",
      );
  };
  const endpoint = url ? new URL(url) : undefined;
  const privateFetch: typeof fetch = (input, init) => {
    assertActive();
    const target = new URL(
      input instanceof Request ? input.url : String(input),
    );
    if (!endpoint || target.origin !== endpoint.origin)
      throw unavailable(
        "Le serveur MCP a proposé une adresse externe non autorisée.",
      );
    return fetch(input, { ...init, redirect: "error" });
  };
  let connection: Connection | undefined;
  let pending: Promise<Connection> | undefined;
  const status = () => ({
    configured: !!url && !disposed,
    connected: !!connection,
    tools: connection?.tools.length ?? 0,
  });

  async function discard(stale: Connection) {
    if (connection === stale) connection = undefined;
    await stale.client.close().catch(() => {});
  }

  async function connect(): Promise<Connection> {
    assertActive();
    if (connection) return connection;
    if (pending) return pending;
    if (!url)
      throw new Error("Ajoutez votre connexion Openlegi dans les paramètres.");
    pending = (async () => {
      for (const mode of ["http", "sse"]) {
        assertActive();
        const next = new Client(
          { name: "peritumia", version: "0.1.0" },
          { capabilities: {} },
        );
        clients.add(next);
        const current: Connection = { client: next, tools: [], expired: false };
        // A delayed close from an old session must not invalidate its replacement.
        next.onclose = () => {
          clients.delete(next);
          if (connection === current) connection = undefined;
        };
        const transport =
          mode === "http"
            ? new StreamableHTTPClientTransport(new URL(url), {
                requestInit: { headers },
                fetch: privateFetch,
              })
            : new SSEClientTransport(new URL(url), {
                requestInit: { headers },
                fetch: privateFetch,
                eventSourceInit: {
                  fetch: (input, init) =>
                    privateFetch(input, {
                      ...init,
                      headers: {
                        ...headers,
                        ...Object.fromEntries(new Headers(init?.headers)),
                      },
                    }),
                },
              });
        let deadline: ReturnType<typeof setTimeout> | undefined;
        try {
          const result = await Promise.race([
            (async () => {
              await next.connect(transport, { timeout: 15000 });
              return next.listTools(undefined, { timeout: 15000 });
            })(),
            new Promise<never>((_, reject) => {
              deadline = setTimeout(
                () => reject(unavailable("Le serveur Openlegi ne répond pas.")),
                options.connectTimeoutMs ?? 15000,
              );
            }),
          ]);
          current.tools = result.tools.filter((t) =>
            /^(recherch|lister_|get_decision_|dernier_journal_officiel)/.test(
              t.name,
            ),
          );
          assertActive();
          connection = current;
          return current;
        } catch {
          clients.delete(next);
          await next.close().catch(() => {});
        } finally {
          clearTimeout(deadline);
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
      assertActive();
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
      disposed = true;
      connection = undefined;
      await Promise.allSettled([...clients].map((client) => client.close()));
      clients.clear();
    },
  };
}
