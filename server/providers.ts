import type { Provider } from "../src/types";
export type ToolDef = { name: string; description?: string; inputSchema: any };
export type Turn = {
  text: string;
  calls: { id: string; name: string; arguments: Record<string, unknown> }[];
  raw: any;
  truncated: boolean;
};
const bases = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  mistral: "https://api.mistral.ai/v1",
};
export async function providerRequest(
  provider: Provider,
  key: string,
  path: string,
  body?: unknown,
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (provider === "anthropic") {
    headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
  } else headers.Authorization = `Bearer ${key}`;
  let response: Response;
  try {
    response = await fetch(`${bases[provider]}${path}`, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(150000),
    });
  } catch {
    throw new Error(
      "Le fournisseur IA ne répond pas. Réessayez dans un instant.",
    );
  }
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: "Clé API invalide.",
      403: "Ce compte n’a pas accès au modèle demandé.",
      404: "Modèle introuvable. Vérifiez son identifiant dans les paramètres.",
      429: "Quota ou limite de requêtes atteint chez le fournisseur.",
      400: "Requête refusée : vérifiez le modèle choisi et réduisez la taille des pièces si nécessaire.",
    };
    throw new Error(
      messages[response.status] ||
        `Le fournisseur IA a renvoyé une erreur (${response.status}).`,
    );
  }
  return response.json();
}
export async function generateTurn(
  provider: Provider,
  key: string,
  model: string,
  system: string,
  history: any[],
  tools: ToolDef[],
): Promise<Turn> {
  if (provider === "openai") {
    const r = await providerRequest(provider, key, "/responses", {
      model,
      instructions: system,
      input: history,
      store: false,
      max_output_tokens: 7000,
      ...(tools.length
        ? {
            tools: tools.map((t) => ({
              type: "function",
              name: t.name,
              description: t.description,
              parameters: t.inputSchema,
              strict: false,
            })),
          }
        : {}),
    });
    return {
      text: (r.output || [])
        .filter((p: any) => p.type === "message")
        .flatMap((p: any) => p.content || [])
        .filter((p: any) => p.type === "output_text")
        .map((p: any) => p.text)
        .join("\n"),
      calls: (r.output || [])
        .filter((p: any) => p.type === "function_call")
        .map((p: any) => ({
          id: p.call_id,
          name: p.name,
          arguments: JSON.parse(p.arguments),
        })),
      raw: r.output || [],
      truncated: r.status === "incomplete",
    };
  }
  if (provider === "anthropic") {
    const r = await providerRequest(provider, key, "/messages", {
      model,
      system,
      messages: history,
      max_tokens: 7000,
      ...(tools.length
        ? {
            tools: tools.map((t) => ({
              name: t.name,
              description: t.description,
              input_schema: t.inputSchema,
            })),
          }
        : {}),
    });
    return {
      text: r.content
        .filter((p: any) => p.type === "text")
        .map((p: any) => p.text)
        .join("\n"),
      calls: r.content
        .filter((p: any) => p.type === "tool_use")
        .map((p: any) => ({ id: p.id, name: p.name, arguments: p.input })),
      raw: r.content,
      truncated: r.stop_reason === "max_tokens",
    };
  }
  const r = await providerRequest(provider, key, "/chat/completions", {
    model,
    messages: [{ role: "system", content: system }, ...history],
    max_tokens: 7000,
    ...(tools.length
      ? {
          tools: tools.map((t) => ({
            type: "function",
            function: {
              name: t.name,
              description: t.description,
              parameters: t.inputSchema,
            },
          })),
        }
      : {}),
  });
  const message = r.choices[0].message;
  return {
    text: typeof message.content === "string" ? message.content : "",
    calls: (message.tool_calls || []).map((p: any) => ({
      id: p.id,
      name: p.function.name,
      arguments: JSON.parse(p.function.arguments),
    })),
    raw: message,
    truncated: r.choices[0].finish_reason === "length",
  };
}
export function appendResults(
  provider: Provider,
  history: any[],
  turn: Turn,
  results: { id: string; name: string; text: string }[],
) {
  if (provider === "openai")
    history.push(
      ...turn.raw,
      ...results.map((r) => ({
        type: "function_call_output",
        call_id: r.id,
        output: r.text,
      })),
    );
  else if (provider === "anthropic")
    history.push(
      { role: "assistant", content: turn.raw },
      {
        role: "user",
        content: results.map((r) => ({
          type: "tool_result",
          tool_use_id: r.id,
          content: r.text,
        })),
      },
    );
  else
    history.push(
      turn.raw,
      ...results.map((r) => ({
        role: "tool",
        tool_call_id: r.id,
        name: r.name,
        content: r.text,
      })),
    );
}
