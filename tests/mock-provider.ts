// Test process only. This file is never imported by application code.
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url === "https://api.openai.com/v1/responses") {
    const body = JSON.parse(init?.body as string);
    if (body.store !== false)
      throw new Error("Test: provider storage must be disabled");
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
