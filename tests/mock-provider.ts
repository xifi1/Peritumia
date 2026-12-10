import assert from "node:assert/strict";
// Test process only. This file is never imported by application code.
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url === "https://api.openai.com/v1/models") {
    const header = new Headers(init?.headers).get("authorization");
    assert.ok(
      ["Bearer personal-test-key", "Bearer cabinet-test-key"].includes(
        header || "",
      ),
    );
    return Response.json({
      data: [
        {
          id:
            header === "Bearer cabinet-test-key"
              ? "test-cabinet-model"
              : "test-personal-model",
        },
      ],
    });
  }
  if (url === "https://api.openai.com/v1/responses") {
    const body = JSON.parse(init?.body as string);
    if (body.store !== false)
      throw new Error("Test: provider storage must be disabled");
    if (body.model === "privacy-review-test") {
      // Return the actual provider payload for an equality check in the isolated API test.
      return Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  system: body.instructions,
                  history: body.input,
                  tools: body.tools,
                }),
              },
            ],
          },
        ],
      });
    }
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
    if (body.model === "personal-openlegi-test") {
      const serialized = JSON.stringify(body);
      for (const secret of [
        "owner-credential-test",
        "personal-a-credential-test",
        "personal-b-credential-test",
      ])
        assert.ok(
          !serialized.includes(secret),
          "MCP credentials never reach the AI provider",
        );
      const result = body.input.find(
        (item: any) => item.type === "function_call_output",
      );
      if (body.tools?.length && !result)
        return Response.json({
          status: "completed",
          output: [
            {
              type: "function_call",
              call_id: "personal-search",
              name: "rechercher_code",
              arguments: JSON.stringify({ search: "preuve" }),
            },
          ],
        });
      if (!body.tools?.length)
        assert.match(
          body.instructions,
          /Aucune connexion Openlegi personnelle/,
        );
      return Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            role: "assistant",
            content: [
              {
                type: "output_text",
                text: result?.output || "Aucun outil Openlegi personnel",
              },
            ],
          },
        ],
      });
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
