import assert from "node:assert/strict";
// Test process only. This file is never imported by application code.
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url === "https://api.openai.com/v1/responses") {
    const body = JSON.parse(init?.body as string);
    if (body.store !== false)
      throw new Error("Test: provider storage must be disabled");
    if (body.model === "workflow-test") {
      assert.match(body.instructions, /PARCOURS MÉTIER : Note juridique/);
      assert.match(body.instructions, /Fiche \(JSON\)/);
      assert.match(
        body.instructions,
        body.input.length > 1 ? /ÉTAPE PRODUCTION/ : /ÉTAPE PRÉPARATION/,
      );
      assert.ok(
        body.instructions.includes(
          body.input.length > 1
            ? "Faits de test conservés"
            : body.input[0].content === "SECRET TEMPORAIRE"
              ? "FICHE TEMPORAIRE"
              : "Faits de test conservés",
        ),
      );
    }
    return Response.json({
      status: "completed",
      output: [
        {
          type: "message",
          role: "assistant",
          content: [
            {
              type: "output_text",
              text: "Réponse simulée pour vérifier la conservation. Aucune analyse juridique.",
            },
          ],
        },
      ],
    });
  }
  return originalFetch(input, init);
};
