import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateTurn,
  appendResults,
  providerRequest,
} from "../server/providers";
const tool = {
  name: "rechercher_code",
  description: "Rechercher",
  inputSchema: {
    type: "object",
    properties: { search: { type: "string" } },
    required: ["search"],
  },
};
test("OpenAI: Responses sans stockage et cycle appel/resultat", async () => {
  const original = globalThis.fetch;
  let sent: any;
  globalThis.fetch = async (_url, opts) => {
    sent = JSON.parse(opts!.body as string);
    return Response.json({
      output: [
        {
          type: "function_call",
          call_id: "call_1",
          name: tool.name,
          arguments: '{"search":"contrat"}',
        },
      ],
      status: "completed",
    });
  };
  try {
    const turn = await generateTurn(
      "openai",
      "test-only",
      "test-model",
      "system",
      [{ role: "user", content: "question" }],
      [tool],
    );
    assert.equal(sent.store, false);
    assert.equal(sent.tools[0].strict, false);
    assert.equal(turn.calls[0].arguments.search, "contrat");
    const history: any[] = [];
    appendResults("openai", history, turn, [
      { id: "call_1", name: tool.name, text: "result" },
    ]);
    assert.equal(history[1].type, "function_call_output");
    assert.equal(history[1].call_id, "call_1");
  } finally {
    globalThis.fetch = original;
  }
});
test("Anthropic: format tool_result et message system séparé", async () => {
  const original = globalThis.fetch;
  let sent: any;
  globalThis.fetch = async (_url, opts) => {
    sent = JSON.parse(opts!.body as string);
    return Response.json({
      content: [
        {
          type: "tool_use",
          id: "call_2",
          name: tool.name,
          input: { search: "contrat" },
        },
      ],
      stop_reason: "tool_use",
    });
  };
  try {
    const turn = await generateTurn(
      "anthropic",
      "test-only",
      "test-model",
      "system",
      [],
      [tool],
    );
    assert.equal(sent.system, "system");
    assert.deepEqual(sent.tools[0].input_schema, tool.inputSchema);
    const history: any[] = [];
    appendResults("anthropic", history, turn, [
      { id: "call_2", name: tool.name, text: "result" },
    ]);
    assert.equal(history[1].content[0].tool_use_id, "call_2");
    assert.equal(history[1].role, "user");
  } finally {
    globalThis.fetch = original;
  }
});
test("Mistral: arguments JSON et résultat avec tool_call_id", async () => {
  const original = globalThis.fetch;
  let sent: any;
  globalThis.fetch = async (_url, opts) => {
    sent = JSON.parse(opts!.body as string);
    return Response.json({
      choices: [
        {
          message: {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "call_3",
                function: {
                  name: tool.name,
                  arguments: '{"search":"contrat"}',
                },
              },
            ],
          },
          finish_reason: "tool_calls",
        },
      ],
    });
  };
  try {
    const turn = await generateTurn(
      "mistral",
      "test-only",
      "test-model",
      "system",
      [],
      [tool],
    );
    assert.equal(sent.messages[0].role, "system");
    const history: any[] = [];
    appendResults("mistral", history, turn, [
      { id: "call_3", name: tool.name, text: "result" },
    ]);
    assert.equal(history[1].tool_call_id, "call_3");
    assert.equal(history[1].role, "tool");
  } finally {
    globalThis.fetch = original;
  }
});
test("Les erreurs fournisseur ne renvoient jamais le corps distant ni une clé", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response("secret-token-reflected", { status: 401 });
  try {
    await assert.rejects(
      () => providerRequest("openai", "secret-token", "/models"),
      (e) => e instanceof Error && e.message === "Clé API invalide.",
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("Ollama et Open WebUI : URL, authentification, outils et troncature", async () => {
  const original = globalThis.fetch;
  try {
    for (const provider of ["ollama", "openwebui"] as const) {
      const key = provider === "ollama" ? "" : "fake-webui-key";
      const prefix = provider === "ollama" ? "/v1" : "/api";
      let request: any;
      globalThis.fetch = async (url, options) => {
        request = { url, ...options, body: JSON.parse(String(options!.body)) };
        return Response.json({
          choices: [
            {
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    function: {
                      name: tool.name,
                      arguments: { search: "contrat" },
                    },
                  },
                ],
              },
              finish_reason: "length",
            },
          ],
        });
      };
      const turn = await generateTurn(
        provider,
        key,
        "local-model",
        "system",
        [],
        [tool],
        "http://127.0.0.1:11434/prefix",
      );
      assert.equal(
        request.url,
        `http://127.0.0.1:11434/prefix${prefix}/chat/completions`,
      );
      assert.equal(
        request.headers.Authorization,
        key ? `Bearer ${key}` : undefined,
      );
      assert.equal(request.redirect, "error");
      assert.equal(request.body.stream, false);
      assert.deepEqual(
        request.body.tools[0].function.parameters,
        tool.inputSchema,
      );
      assert.equal(turn.calls[0].arguments.search, "contrat");
      assert.equal(turn.truncated, true);
      const history: any[] = [];
      appendResults(provider, history, turn, [
        { id: turn.calls[0].id, name: tool.name, text: "source" },
      ]);
      assert.equal(history[0].tool_calls[0].id, history[1].tool_call_id);
      assert.equal(
        history[0].tool_calls[0].function.arguments,
        '{"search":"contrat"}',
      );
    }
  } finally {
    globalThis.fetch = original;
  }
});

test("Serveurs personnalisés : erreurs sûres pour JSON, outils et réseau", async () => {
  const original = globalThis.fetch;
  try {
    for (const response of [
      new Response("data: secret-reflected\n\n", {
        headers: { "content-type": "text/event-stream" },
      }),
      Response.json({
        choices: [
          {
            message: {
              tool_calls: [{ function: { arguments: "secret-reflected" } }],
            },
          },
        ],
      }),
      Response.json({ error: "secret-reflected" }),
      new Response("secret-reflected", { status: 401 }),
    ]) {
      globalThis.fetch = async () => response;
      await assert.rejects(
        () =>
          generateTurn(
            "openwebui",
            "fake-key",
            "model",
            "system",
            [],
            [],
            "http://localhost:3000",
          ),
        (error: any) => !error.message.includes("secret-reflected"),
      );
    }
    globalThis.fetch = async () => {
      throw new Error("secret-reflected");
    };
    await assert.rejects(
      () =>
        providerRequest(
          "ollama",
          "",
          "/models",
          undefined,
          "http://localhost:11434",
        ),
      /ne répond pas/,
    );
  } finally {
    globalThis.fetch = original;
  }
});
