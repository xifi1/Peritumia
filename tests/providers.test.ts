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
