import { createServer, type ServerResponse } from "node:http";

export async function mockOpenlegi() {
  const requests: { token: string; method: string; path: string }[] = [];
  const labels = new Map<string, string>();
  const held: (() => void)[] = [];
  let hold = false;
  let holdCall = false;
  const expired = new Map<string, 403 | 429>();
  let initialized = 0;
  const server = createServer(async (req, res) => {
    const token = String(
      req.headers.authorization || req.headers["x-api-key"] || "",
    ).replace(/^Bearer /, "");
    const path = new URL(req.url!, "http://localhost").pathname;
    requests.push({ token, method: req.method!, path });
    const refusal = expired.get(token);
    if (refusal) {
      res
        .writeHead(req.headers["mcp-session-id"] ? 404 : refusal)
        .end("diagnostic-privé");
      return;
    }
    if (path === "/redirect") {
      res.writeHead(307, { location: "/unexpected" }).end();
      return;
    }
    if (path === "/reject" || !labels.has(token)) {
      res.writeHead(403).end(`Rejected credential ${token}`);
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const msg = JSON.parse(Buffer.concat(chunks).toString());
    requests[requests.length - 1].method = msg.method;
    const reply = (value: unknown, response: ServerResponse = res) => {
      if (response.destroyed) return;
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: value }),
      );
    };
    if (msg.method === "initialize") {
      res.setHeader("mcp-session-id", `personal-${++initialized}`);
      reply({
        protocolVersion: msg.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "openlegi-test", version: "1" },
      });
    } else if (msg.method === "notifications/initialized")
      res.writeHead(202).end();
    else if (msg.method === "tools/list") {
      const send = () =>
        reply({
          tools:
            path === "/empty"
              ? []
              : [
                  {
                    name: "rechercher_code",
                    description: "Recherche simulée",
                    inputSchema: {
                      type: "object",
                      properties: { search: { type: "string" } },
                    },
                  },
                ],
        });
      if (hold) {
        hold = false;
        held.push(send);
      } else send();
    } else if (msg.method === "tools/call") {
      const send = () =>
        reply({
          content: [
            { type: "text", text: `Source simulée du ${labels.get(token)}` },
          ],
        });
      if (holdCall) {
        holdCall = false;
        held.push(send);
      } else send();
    } else res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}/mcp`,
    requests,
    labels,
    expired,
    holdNextCall() {
      holdCall = true;
    },
    holdNextList() {
      hold = true;
    },
    heldCount: () => held.length,
    release() {
      for (const send of held.splice(0)) send();
    },
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
