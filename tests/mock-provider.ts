import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import jwt from "jsonwebtoken";
// Test process only. This file is never imported by application code.
const originalFetch = globalThis.fetch;
const traceFile = process.env.TEST_OPENAI_TRACE;
let signingKeys: ReturnType<typeof makeSigningKeys> | undefined;
const makeSigningKeys = () =>
  generateKeyPairSync("rsa", { modulusLength: 2048 });
const planToken = "Bearer fake-chatgpt-access";
function trace(path: string, header: string | null) {
  if (traceFile) {
    const account =
      header === planToken
        ? "forfait"
        : header === "Bearer cabinet-test-key"
          ? "cabinet"
          : "autre";
    appendFileSync(traceFile, path + " " + account + "\n");
  }
}
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith("https://auth.openai.com/")) {
    assert.ok(traceFile, "Unconfigured OAuth mock");
    signingKeys ??= makeSigningKeys();
    switch (new URL(url).pathname) {
      case "/.well-known/jwks.json":
        return Response.json({
          keys: [
            {
              ...signingKeys.publicKey.export({ format: "jwk" }),
              kid: "test-rsa",
              use: "sig",
            },
          ],
        });
      case "/api/accounts/oauth/token": {
        const body = new URLSearchParams(String(init?.body));
        assert.equal(body.get("grant_type"), "authorization_code");
        const id_token = jwt.sign(
          {
            email: "abonne@example.test",
            nonce: body.get("code"),
          },
          signingKeys.privateKey,
          {
            algorithm: "RS256",
            keyid: "test-rsa",
            issuer: "https://auth.openai.com",
            subject: "test-subscriber",
            audience: body.get("client_id")!,
            expiresIn: "1h",
          },
        );
        return Response.json({
          access_token: planToken.slice(7),
          refresh_token: "mock-refresh-token",
          expires_in: 3600,
          token_type: "Bearer",
          scope:
            "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
          id_token,
        });
      }
      default:
        throw new Error("Unmocked OpenAI authorization endpoint");
    }
  }
  if (url === "https://api.openai.com/v1/models") {
    const header = new Headers(init?.headers).get("authorization");
    trace("models", header);
    if (header === planToken)
      return Response.json({
        models: [
          {
            slug: "model-for-subscriber",
            display_name: "Modèle du forfait",
            visibility: "list",
          },
        ],
      });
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
    const header = new Headers(init?.headers).get("authorization");
    trace("responses", header);
    if (body.store !== false)
      throw new Error("Test: provider storage must be disabled");
    if (body.model === "billing-test" || body.model === "limited-plan-test") {
      const plan = header === planToken;
      assert.ok(plan || header === "Bearer cabinet-test-key");
      assert.equal(body.stream === true, plan);
      if (body.model === "limited-plan-test" && plan)
        return Response.json(
          { error: { code: "subscription_sharing_usage_limit_exceeded" } },
          { status: 429 },
        );
      const result = {
        status: "completed",
        output: [
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: plan ? "Réponse du forfait" : "Réponse de la clé cabinet",
              },
            ],
          },
        ],
      };
      return plan
        ? new Response(
            "data: " +
              JSON.stringify({ type: "response.completed", response: result }) +
              "\n\n",
            { headers: { "Content-Type": "text/event-stream" } },
          )
        : Response.json(result);
    }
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
      const context = body.input[0];
      assert.equal(context.role, "user");
      const data = JSON.parse(context.content);
      const workflow = data.documents_et_contexte.find(
        (item: { rubrique: string }) =>
          item.rubrique.startsWith("Fiche du modèle"),
      ).contenu;
      assert.doesNotMatch(
        body.instructions,
        /PARCOURS MÉTIER|Faits de test|FICHE TEMPORAIRE/,
      );
      assert.match(workflow, /PARCOURS MÉTIER : Note juridique/);
      assert.match(workflow, /Fiche \(JSON\)/);
      assert.match(
        workflow,
        body.input.length > 2 ? /ÉTAPE PRODUCTION/ : /ÉTAPE PRÉPARATION/,
      );
      assert.ok(
        workflow.includes(
          body.input.at(-1).content === "SECRET TEMPORAIRE"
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
