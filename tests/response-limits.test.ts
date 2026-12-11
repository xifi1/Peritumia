import { readChatGPTPlanStream } from "../server/chatgpt-plan";
import { providerRequest } from "../server/providers";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  limitedResponse,
  UpstreamResponseTooLarge,
} from "../server/response-limits";

test("La lecture JSON conserve les en-têtes et accepte une réponse à la limite exacte", async () => {
  const response = new Response('{"ok":true}', {
    status: 201,
    headers: { "mcp-session-id": "test-session" },
  });
  const result = limitedResponse(response, 11);
  assert.equal(result.status, 201);
  assert.equal(result.headers.get("mcp-session-id"), "test-session");
  assert.deepEqual(await result.json(), { ok: true });
});

test("Le plafond cumule les fragments décodés et annule le flux amont", async () => {
  let onCancel!: () => void;
  const cancelled = new Promise<void>((resolve) => {
    onCancel = resolve;
  });
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(new TextEncoder().encode("é"));
    },
    cancel() {
      onCancel();
    },
  });
  const response = limitedResponse(new Response(body), 3);
  await assert.rejects(response.text(), UpstreamResponseTooLarge);
  await cancelled;
});

test(
  "Le flux ChatGPT annule la lecture sur chaque plafond, y compris le texte de la réponse terminale",
  { timeout: 3000 },
  async () => {
    const limits = { bytes: 2048, events: 3, items: 2, textBytes: 4 };
    const message = (text: string) => ({
      type: "message",
      content: [{ type: "output_text", text }],
    });
    const done = (output: unknown[]) => ({
      type: "response.completed",
      response: { status: "completed", output },
    });
    const delta = (text: string) => ({
      type: "response.output_text.delta",
      delta: text,
    });
    const item = (text: string) => ({
      type: "response.output_item.done",
      output_index: 0,
      item: message(text),
    });
    const cases = [
      [delta("éé"), delta("a")],
      [item("éé"), item("a")],
      [done([message("ééa")])],
      [item(""), item(""), item("")],
      [done([message(""), message(""), message("")])],
      [delta(""), delta(""), delta(""), delta("")],
    ];
    for (const events of cases) {
      let notify!: () => void;
      const cancelled = new Promise<void>((resolve) => {
        notify = resolve;
      });
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const event of events)
            controller.enqueue(
              new TextEncoder().encode(
                "data: " + JSON.stringify(event) + "\n\n",
              ),
            );
        },
        cancel: () => notify(),
      });
      await assert.rejects(
        readChatGPTPlanStream(new Response(body), limits),
        UpstreamResponseTooLarge,
      );
      await cancelled;
      assert.equal(body.locked, false);
    }
    const exact = done([message("éé")]);
    const response = new Response("data: " + JSON.stringify(exact) + "\n\n");
    assert.deepEqual(
      (await readChatGPTPlanStream(response, limits)).output,
      exact.response.output,
    );
  },
);

test("Le fournisseur annule les catalogues et erreurs surdimensionnés sur le transport réellement utilisé", async (t) => {
  for (const status of [200, 429]) {
    let notify!: () => void;
    const cancelled = new Promise<void>((resolve) => {
      notify = resolve;
    });
    let reads = 0;
    const chunk = new Uint8Array(64 * 1024);
    const mocked = t.mock.method(
      globalThis,
      "fetch",
      () =>
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              reads++;
              controller.enqueue(chunk);
            },
            cancel: () => notify(),
          }),
          { status },
        ),
    );
    try {
      const reading = providerRequest(
        "openai",
        "test-key",
        "/models",
        undefined,
        undefined,
        status === 429 ? "oauth" : "apiKey",
      );
      await assert.rejects(
        reading,
        status === 429 ? /limite/ : UpstreamResponseTooLarge,
      );
      await cancelled;
      assert.ok(reads <= (status === 429 ? 6 : 134));
    } finally {
      mocked.mock.restore();
    }
  }
});
