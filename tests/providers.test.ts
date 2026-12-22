import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateTurn,
  appendResults,
  listProviderModels,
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
    assert.equal(sent.model, "test-model");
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
test("Sol par clé API utilise un effort moyen et conserve le raisonnement chiffré pendant l’appel d’outil", async (t) => {
  const sent: any[] = [];
  const reasoning = { type: "reasoning", encrypted_content: "opaque-fictif" };
  const call = {
    type: "function_call",
    call_id: "call_1",
    name: tool.name,
    arguments: '{"search":"contrat"}',
  };
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, opts: RequestInit) => {
      sent.push(JSON.parse(opts.body as string));
      return Response.json({
        output: sent.length === 1 ? [reasoning, call] : [],
        status: "completed",
      });
    },
  );
  const question = { role: "user", content: "Question fictive" };
  const history: any[] = [question];
  const send = (model: string) =>
    generateTurn("openai", "test-only", model, "Consignes", history, [tool]);
  const first = await send("gpt-6.2-sol");
  appendResults("openai", history, first, [
    { id: call.call_id, name: tool.name, text: "Résultat fictif" },
  ]);
  await send("gpt-6.2-sol");
  for (const body of sent) {
    assert.equal(body.model, "gpt-6.2-sol");
    assert.equal(body.store, false);
    assert.equal(body.max_output_tokens, 7000);
    assert.deepEqual(body.reasoning, { effort: "medium" });
    assert.deepEqual(body.prompt_cache_options, {
      mode: "explicit",
      ttl: "30m",
    });
    assert.deepEqual(body.include, ["reasoning.encrypted_content"]);
    assert.equal(body.instructions, "Consignes");
  }
  assert.deepEqual(sent[0].input, [question]);
  assert.deepEqual(sent[1].input.slice(0, 3), [question, reasoning, call]);
  assert.equal(sent[1].input[3].call_id, call.call_id);
  await send("gpt-5.4");
  assert.equal(sent[2].model, "gpt-5.4");
  assert.equal(sent[2].reasoning, undefined);
  assert.equal(sent[2].prompt_cache_options, undefined);
  assert.equal(sent[2].include, undefined);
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

function eventsResponse(...events: unknown[]) {
  const bytes = new TextEncoder().encode(
    events.map((event) => `data: ${JSON.stringify(event)}\r\n\r\n`).join(""),
  );
  return new Response(
    new ReadableStream({
      start(controller) {
        // Split lines, CRLFs and UTF-8 characters across the network chunks.
        for (let i = 0; i < bytes.length; i += 3)
          controller.enqueue(bytes.subarray(i, i + 3));
        controller.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

test("ChatGPT OAuth utilise le catalogue du compte et conserve l’ordre et la visibilité", async (t) => {
  const accountToken = "fake-account-token";
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async (...[url, init]: Parameters<typeof fetch>) => {
      assert.equal(url, "https://api.openai.com/v1/models");
      assert.equal(init?.method, "GET");
      assert.equal(
        new Headers(init?.headers).get("authorization"),
        `Bearer ${accountToken}`,
      );
      return Response.json({
        models: [
          { slug: "z", display_name: "Modèle recommandé", visibility: "list" },
          { slug: "internal", visibility: "hide" },
          { slug: "a", visibility: "list" },
        ],
      });
    },
  );
  assert.deepEqual(
    await listProviderModels("openai", accountToken, undefined, "oauth"),
    [
      { id: "z", name: "Modèle recommandé" },
      { id: "a", name: "a" },
    ],
  );
  await assert.rejects(
    () =>
      listProviderModels(
        "ollama",
        accountToken,
        "http://localhost:9000",
        "oauth",
      ),
    /réservée/,
  );
  assert.equal(mock.mock.callCount(), 1);
});

test("ChatGPT OAuth termine le flux, exécute un outil et envoie son résultat au tour suivant", async (t) => {
  const output = {
    type: "function_call",
    namespace: "peritumia",
    name: tool.name,
    call_id: "call_plan",
    arguments: '{"search":"contrat"}',
  };
  const history: any[] = [{ role: "user", content: "question" }];
  const requests: any[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (...[url, init]: Parameters<typeof fetch>) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      assert.equal(
        new Headers(init?.headers).get("authorization"),
        "Bearer plan-token",
      );
      requests.push(JSON.parse(String(init?.body)));
      if (requests.length === 1)
        return eventsResponse(
          { type: "response.output_item.done", output_index: 0, item: output },
          {
            type: "response.completed",
            response: { status: "completed", output: [] },
          },
        );
      return eventsResponse(
        { type: "response.output_text.delta", delta: "Réponse " },
        { type: "response.output_text.delta", delta: "motivée." },
        { type: "response.completed", response: { status: "completed" } },
      );
    },
  );
  const turn = await generateTurn(
    "openai",
    "plan-token",
    "account-model",
    "consignes",
    history,
    [tool],
    undefined,
    "oauth",
  );
  assert.deepEqual(requests[0], {
    model: "account-model",
    instructions: "consignes",
    input: history,
    store: false,
    stream: true,
    tools: [
      {
        type: "namespace",
        name: "peritumia",
        description: "Recherche juridique dans les sources autorisées.",
        tools: [
          {
            type: "function",
            name: tool.name,
            description: tool.description,
            parameters: tool.inputSchema,
            strict: false,
          },
        ],
      },
    ],
  });
  assert.deepEqual(turn.calls, [
    { id: "call_plan", name: tool.name, arguments: { search: "contrat" } },
  ]);
  appendResults("openai", history, turn, [
    { id: "call_plan", name: tool.name, text: "article lu" },
  ]);
  const next = await generateTurn(
    "openai",
    "plan-token",
    "account-model",
    "consignes",
    history,
    [],
    undefined,
    "oauth",
  );
  assert.equal(next.text, "Réponse motivée.");
  assert.deepEqual(requests[1].input, [
    { role: "user", content: "question" },
    output,
    {
      type: "function_call_output",
      call_id: "call_plan",
      output: "article lu",
    },
  ]);
});

test("ChatGPT OAuth interrompt les réponses incomplètes ou refusées sans appel supplémentaire", async (t) => {
  const partial = {
    type: "response.output_text.delta",
    delta: "texte provisoire",
  };
  const denied = {
    type: "response.failed",
    response: {
      error: {
        code: "subscription_sharing_usage_limit_exceeded",
        message: "private-message",
      },
    },
  };
  const cases: [Response, RegExp][] = [
    [eventsResponse(partial), /interrompu/],
    [eventsResponse(partial, { type: "response.incomplete" }), /interrompu/],
    [eventsResponse(partial, denied), /limite d’usage ChatGPT/],
    [
      Response.json({ error: denied.response.error }, { status: 429 }),
      /limite d’usage ChatGPT/,
    ],
    [
      Response.json({ detail: "private-message" }, { status: 401 }),
      /Reconnectez le compte/,
    ],
  ];
  const mock = t.mock.method(globalThis, "fetch", async () => cases[0][0]);
  for (const [response, expected] of cases) {
    mock.mock.mockImplementation(async () => response);
    await assert.rejects(
      () =>
        generateTurn(
          "openai",
          "plan-token",
          "model",
          "",
          [],
          [],
          undefined,
          "oauth",
        ),
      expected,
    );
  }
  assert.equal(mock.mock.callCount(), cases.length);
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
