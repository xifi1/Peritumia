import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { ServerResponse } from "node:http";
import { createMcpConnection } from "../server/mcp-client";

type Mode =
  | "once"
  | "always"
  | "concurrent"
  | "rpc"
  | "auth"
  | "reconnect-denied"
  | "validation"
  | "params"
  | "limited"
  | "unavailable"
  | "bounded"
  | "tool-error"
  | "removed";
async function fixture(
  mode: Mode,
  run: (context: {
    connection: ReturnType<typeof createMcpConnection>;
    counts: { initializes: number; calls: number; freshCalls: number };
  }) => Promise<void>,
  maxResponseBytes?: number,
) {
  const counts = { initializes: 0, calls: 0, freshCalls: 0 };
  const initialHeaders: (string | string[] | undefined)[] = [];
  const held: { response: ServerResponse; id: unknown }[] = [];
  const send = (response: ServerResponse, status: number, value: unknown) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(value));
  };
  const expired = (response: ServerResponse, id: unknown) =>
    send(response, mode === "rpc" ? 200 : mode === "always" ? 404 : 400, {
      jsonrpc: "2.0",
      id: mode === "rpc" ? id : "server-error",
      error: { code: -32600, message: "Session not found" },
    });
  const server = createServer(async (request, response) => {
    if (request.method !== "POST") {
      response.writeHead(405).end();
      return;
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const message = JSON.parse(Buffer.concat(chunks).toString());
    const result = (value: unknown) =>
      send(response, 200, { jsonrpc: "2.0", id: message.id, result: value });
    if (message.method === "initialize") {
      counts.initializes++;
      if (mode === "reconnect-denied" && counts.initializes > 1) {
        response.writeHead(403).end("diagnostic-privé");
        return;
      }
      initialHeaders.push(request.headers["mcp-session-id"]);
      response.setHeader("mcp-session-id", `session-${counts.initializes}`);
      result({
        protocolVersion: message.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "mock-openlegi", version: "1" },
      });
    } else if (message.method === "notifications/initialized") {
      response.writeHead(202).end();
    } else if (message.method === "tools/list") {
      result({
        tools:
          mode === "removed" && counts.initializes > 1
            ? []
            : [{ name: "rechercher_code", inputSchema: { type: "object" } }],
      });
    } else if (message.method === "tools/call") {
      counts.calls++;
      if (mode === "limited" || mode === "unavailable") {
        response
          .writeHead(mode === "limited" ? 429 : 503)
          .end("diagnostic-privé");
      } else if (mode === "params") {
        send(response, 200, {
          jsonrpc: "2.0",
          id: message.id,
          error: { code: -32602, message: "diagnostic-privé" },
        });
      } else if (mode === "auth" || mode === "validation") {
        send(response, mode === "auth" ? 401 : 400, {
          jsonrpc: "2.0",
          id: "server-error",
          error: {
            code: -32600,
            message: mode === "auth" ? "Session not found" : "Invalid filter",
          },
        });
      } else if (mode === "bounded") {
        result({
          content: [
            { type: "text", text: "une ligne de catalogue ".repeat(35) },
          ],
        });
      } else if (mode === "tool-error") {
        result({
          isError: true,
          content: [
            { type: "text", text: "Session not found in supplied document" },
          ],
        });
      } else if (
        request.headers["mcp-session-id"] === "session-1" ||
        mode === "always"
      ) {
        if (mode === "concurrent") {
          held.push({ response, id: message.id });
          if (held.length === 2)
            for (const h of held) expired(h.response, h.id);
        } else expired(response, message.id);
      } else {
        counts.freshCalls++;
        result({
          content: [
            {
              type: "text",
              text: `Source retrouvée : ${message.params.arguments.search}`,
            },
          ],
        });
      }
    } else response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  const connection = createMcpConnection(
    `http://127.0.0.1:${address.port}/mcp`,
    { Authorization: "Bearer test-only" },
    { maxResponseBytes },
  );
  try {
    await run({ connection, counts });
    assert.ok(
      initialHeaders.every((h) => h === undefined),
      "Each initialize starts without the stale session ID",
    );
  } finally {
    await connection.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("Openlegi : session HTTP 400 expirée, nouvelle initialisation et reprise de la recherche", async () => {
  await fixture("once", async ({ connection, counts }) => {
    assert.equal((await connection.getTools()).length, 1);
    assert.match(
      await connection.callTool("rechercher_code", {
        search: "responsabilité",
      }),
      /Source retrouvée : responsabilité/,
    );
    assert.equal(counts.initializes, 2);
    assert.equal(counts.calls, 2);
    assert.equal(connection.status().connected, true);
    await connection.callTool("rechercher_code", { search: "contrat" });
    assert.equal(counts.initializes, 2);
  });
});
test("Openlegi · une révocation pendant la reconnexion empêche le second envoi", async () => {
  await fixture("once", async ({ connection, counts }) => {
    await assert.rejects(
      connection.callTool("rechercher_code", { search: "preuve" }, () => {
        if (counts.initializes > 1) throw new Error("Accès retiré");
      }),
      /Accès retiré/,
    );
    assert.equal(counts.initializes, 2);
    assert.equal(counts.calls, 1);
    assert.equal(counts.freshCalls, 0);
  });
});
test("Openlegi : erreur JSON-RPC de session traitée comme une expiration", async () => {
  await fixture("rpc", async ({ connection, counts }) => {
    assert.match(
      await connection.callTool("rechercher_code", { search: "preuve" }),
      /Source retrouvée/,
    );
    assert.equal(counts.initializes, 2);
  });
});
test("Openlegi : recherches simultanées, une seule reconnexion, fermeture obsolète ignorée", async () => {
  await fixture("concurrent", async ({ connection, counts }) => {
    const oldClient = await connection.connect();
    const results = await Promise.all(
      ["contrat", "preuve"].map((search) =>
        connection.callTool("rechercher_code", { search }),
      ),
    );
    assert.deepEqual(results, [
      "Source retrouvée : contrat",
      "Source retrouvée : preuve",
    ]);
    assert.equal(counts.initializes, 2);
    assert.equal(counts.freshCalls, 2);
    oldClient.onclose?.();
    assert.equal(connection.status().connected, true);
    assert.equal(connection.status().tools, 1);
  });
});
test("Openlegi : deux expirations HTTP 404, arrêt sans boucle ni erreur technique exposée", async () => {
  await fixture("always", async ({ connection, counts }) => {
    await assert.rejects(
      connection.callTool("rechercher_code", { search: "preuve" }),
      /indisponible après reconnexion/,
    );
    assert.equal(counts.initializes, 2);
    assert.equal(counts.calls, 2);
    assert.equal(connection.status().connected, false);
    assert.equal(connection.status().tools, 0);
  });
});
test("Openlegi distingue les refus, limites et indisponibilités sans nouvelle tentative ni diagnostic distant", async () => {
  for (const [mode, pattern] of [
    ["auth", /Accès Openlegi refusé/],
    ["validation", /Openlegi a refusé la requête/],
    ["params", /Openlegi a refusé la requête/],
    ["limited", /Openlegi limite/],
    ["unavailable", /Openlegi est indisponible/],
    ["tool-error", /Openlegi a signalé un échec/],
  ] as const)
    await fixture(mode, async ({ connection, counts }) => {
      await assert.rejects(
        connection.callTool("rechercher_code", { search: "preuve" }),
        (error: Error) => {
          assert.match(error.message, pattern);
          assert.doesNotMatch(
            error.message,
            /diagnostic-privé|Invalid filter|Session not found/,
          );
          return true;
        },
      );
      assert.equal(counts.initializes, 1);
      assert.equal(counts.calls, 1);
    });
});
test("Un refus d’accès lors de la reconnexion garde sa catégorie sans le texte du serveur", async () => {
  await fixture("reconnect-denied", async ({ connection, counts }) => {
    await assert.rejects(
      connection.callTool("rechercher_code", { search: "preuve" }),
      (error: Error & { reason?: string }) => {
        assert.equal(error.reason, "denied");
        assert.match(
          error.message,
          /Connexion Openlegi impossible.*Accès Openlegi refusé/,
        );
        assert.doesNotMatch(error.message, /diagnostic-privé/);
        return true;
      },
    );
    assert.equal(counts.initializes, 2);
    assert.equal(counts.calls, 1);
  });
});
test("Openlegi : autorisations des outils revérifiées après reconnexion", async () => {
  await fixture("removed", async ({ connection, counts }) => {
    await assert.rejects(
      connection.callTool("rechercher_code", { search: "preuve" }),
      /Outil non autorisé/,
    );
    assert.equal(counts.initializes, 2);
    assert.equal(counts.calls, 1);
  });
});

test("Openlegi SSE : en-têtes personnels transmis sur le flux et les messages", async () => {
  let stream: ServerResponse | undefined;
  const seen: string[] = [];
  const server = createServer(async (request, response) => {
    seen.push(String(request.headers.authorization));
    if (request.url === "/sse" && request.method === "GET") {
      stream = response;
      response.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      response.write("event: endpoint\ndata: /messages\n\n");
      return;
    }
    if (request.url !== "/messages" || request.method !== "POST") {
      response.writeHead(405).end();
      return;
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const msg = JSON.parse(Buffer.concat(chunks).toString());
    response.writeHead(202).end();
    if (msg.id === undefined) return;
    const result =
      msg.method === "initialize"
        ? {
            protocolVersion: msg.params.protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: "test-sse", version: "1" },
          }
        : msg.method === "tools/list"
          ? {
              tools: [
                { name: "rechercher_code", inputSchema: { type: "object" } },
              ],
            }
          : { content: [{ type: "text", text: "Résultat SSE personnel" }] };
    stream!.write(
      `event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result })}\n\n`,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const client = createMcpConnection(
    `http://127.0.0.1:${(server.address() as { port: number }).port}/sse`,
    { authorization: "Bearer sse-personal-test" },
  );
  try {
    assert.equal((await client.getTools()).length, 1);
    assert.equal(
      await client.callTool("rechercher_code", { search: "preuve" }),
      "Résultat SSE personnel",
    );
    assert.ok(seen.length >= 5);
    assert.ok(seen.every((header) => header === "Bearer sse-personal-test"));
  } finally {
    await client.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Openlegi : un flux SSE sans endpoint expire au lieu de bloquer l’import", async () => {
  let opened = false;
  const server = createServer((request, response) => {
    if (request.method !== "GET") {
      response.writeHead(405).end();
      return;
    }
    opened = true;
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.write(": stream deliberately missing an endpoint\n\n");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const client = createMcpConnection(
    `http://127.0.0.1:${(server.address() as { port: number }).port}/sse`,
    {},
    { connectTimeoutMs: 100 },
  );
  try {
    await assert.rejects(client.getTools(), /Connexion Openlegi impossible/);
    assert.equal(opened, true);
    assert.equal(client.status().connected, false);
  } finally {
    await client.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Openlegi borne la réponse de l’outil avant que le SDK interprète le JSON", async () => {
  await fixture(
    "bounded",
    async ({ connection, counts }) => {
      assert.equal((await connection.getTools()).length, 1);
      await assert.rejects(
        connection.callTool("rechercher_code", { search: "preuve" }),
        /indisponible/,
      );
      assert.equal(counts.calls, 1);
    },
    512,
  );
});
