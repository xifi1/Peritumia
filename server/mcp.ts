import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { dataDir } from "./store";
const configPath = resolve(dataDir, "openlegi.json");
const local = existsSync(configPath)
  ? JSON.parse(readFileSync(configPath, "utf8"))
  : {};
const url = process.env.OPENLEGI_URL || local.url;
const headers: Record<string, string> = process.env.OPENLEGI_TOKEN
  ? { Authorization: `Bearer ${process.env.OPENLEGI_TOKEN}` }
  : local.headers || {};
let client: Client | undefined;
let pending: Promise<Client> | undefined;
let available: any[] = [];
export const mcpStatus = () => ({
  configured: !!url,
  connected: !!client,
  tools: available.length,
});
export async function connectMcp(): Promise<Client> {
  if (client) return client;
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
        const result = await next.listTools();
        available = result.tools.filter((t) =>
          /^(recherch|lister_|get_decision_|dernier_journal_officiel)/.test(
            t.name,
          ),
        );
        client = next;
        next.onclose = () => {
          client = undefined;
          available = [];
        };
        return next;
      } catch {
        await next.close().catch(() => {});
      }
    }
    throw new Error(
      "Connexion Openlegi impossible. Vérifiez l’adresse et les identifiants du serveur.",
    );
  })();
  try {
    return await pending;
  } finally {
    pending = undefined;
  }
}
export async function getTools() {
  await connectMcp();
  return available;
}
export async function callTool(name: string, args: Record<string, unknown>) {
  const c = await connectMcp();
  if (!available.some((t) => t.name === name))
    throw new Error("Outil non autorisé.");
  const result = await c.callTool({ name, arguments: args }, undefined, {
    timeout: 45000,
  });
  if (result.isError)
    throw new Error(
      "La recherche Openlegi a échoué. Essayez d’autres termes ou vérifiez les filtres.",
    );
  return ((result.content as any[]) || [])
    .filter((p) => p.type === "text")
    .map((p) => p.text)
    .join("\n")
    .slice(0, 55000);
}
