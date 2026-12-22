import { PublicError } from "./public-error";
import { randomUUID } from "node:crypto";
import type { Provider } from "../src/types";
import { customProvider, type OpenAIAuthMode } from "../shared/providers";
import { validateProviderUrl } from "./provider-endpoints";
import { chatGPTPlanError, readChatGPTPlanStream } from "./chatgpt-plan";
import { limitedResponse, UpstreamResponseTooLarge } from "./response-limits";
import { type CallMeter, openAIOutputLimit, receipt } from "./ai-meter";
export type ToolDef = { name: string; description?: string; inputSchema: any };
export type Turn = {
  text: string;
  calls: { id: string; name: string; arguments: Record<string, unknown> }[];
  raw: any;
  truncated: boolean;
};
export const providerBases: Partial<Record<Provider, string>> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  mistral: "https://api.mistral.ai/v1",
};
export async function providerRequest(
  provider: Provider,
  key: string,
  path: string,
  body?: unknown,
  baseUrl?: string,
  authMode?: OpenAIAuthMode,
  meter?: CallMeter,
) {
  if (authMode === "oauth" && provider !== "openai")
    throw new PublicError("La connexion ChatGPT est réservée à OpenAI.");
  const base = customProvider(provider)
    ? validateProviderUrl(provider, baseUrl || "")
    : providerBases[provider];
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (authMode === "oauth" && path === "/responses")
    headers.Accept = "text/event-stream";
  if (provider === "anthropic") {
    headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
  } else if (key) headers.Authorization = `Bearer ${key}`;
  const payload = body ? JSON.stringify(body) : undefined;
  let response: Response;
  meter?.start(Buffer.byteLength(payload ?? ""));
  try {
    response = await fetch(`${base}${path}`, {
      method: body ? "POST" : "GET",
      headers,
      body: payload,
      signal: AbortSignal.timeout(150000),
      redirect: "error",
    });
  } catch {
    throw new PublicError(
      "Le fournisseur IA ne répond pas. Réessayez dans un instant.",
    );
  }
  if (!response.ok) {
    if (authMode === "oauth" || meter) {
      const problem = await limitedResponse(response)
        .json()
        .catch(() => undefined);
      if (problem?.usage) meter?.receive(receipt(provider, problem));
      if (authMode === "oauth")
        throw chatGPTPlanError(problem?.error?.code, response.status);
    } else await response.body?.cancel().catch(() => {});
    const messages: Record<number, string> = {
      401: "Clé API invalide.",
      403: "Ce compte n’a pas accès au modèle demandé.",
      404: "Modèle ou endpoint introuvable. Vérifiez le modèle et l’URL de l’API dans les paramètres.",
      429: "Quota ou limite de requêtes atteint chez le fournisseur.",
      400: "Requête refusée : vérifiez le modèle choisi et réduisez la taille des pièces si nécessaire.",
    };
    throw new PublicError(
      messages[response.status] ||
        `Le fournisseur IA a renvoyé une erreur (${response.status}).`,
    );
  }
  if (authMode === "oauth" && path === "/responses")
    return readChatGPTPlanStream(response, undefined, meter);
  try {
    const data = await limitedResponse(response).json();
    meter?.receive(receipt(provider, data));
    return data;
  } catch (error) {
    if (error instanceof UpstreamResponseTooLarge) throw error;
    if (authMode === "oauth")
      throw new PublicError(
        "ChatGPT n’a pas renvoyé un catalogue de modèles lisible.",
      );
    throw new PublicError(
      "Réponse IA incompatible : une réponse JSON est attendue. Pour Open WebUI, désactivez le streaming forcé du modèle.",
    );
  }
}
export async function listProviderModels(
  provider: Provider,
  key: string,
  baseUrl?: string,
  authMode?: OpenAIAuthMode,
): Promise<{ id: string; name: string }[]> {
  const data = await providerRequest(
    provider,
    key,
    "/models",
    undefined,
    baseUrl,
    authMode,
  );
  const plan = authMode === "oauth";
  const catalog = plan ? data?.models : data?.data;
  if (!Array.isArray(catalog))
    throw new PublicError(
      "Le serveur IA n’a pas renvoyé une liste de modèles compatible.",
    );
  if (plan)
    return catalog
      .filter((m) => m?.visibility === "list" && typeof m.slug === "string")
      .map((m) => ({
        id: m.slug,
        name: typeof m.display_name === "string" ? m.display_name : m.slug,
      }));
  return catalog
    .filter((m) => typeof m?.id === "string")
    .map((m) => ({
      id: m.id,
      name:
        typeof m.display_name === "string"
          ? m.display_name
          : typeof m.name === "string"
            ? m.name
            : m.id,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
export async function generateTurn(
  provider: Provider,
  key: string,
  model: string,
  system: string,
  history: any[],
  tools: ToolDef[],
  baseUrl?: string,
  authMode?: OpenAIAuthMode,
  meter?: CallMeter,
): Promise<Turn> {
  if (authMode === "oauth" && provider !== "openai")
    throw new PublicError("La connexion ChatGPT est réservée à OpenAI.");
  if (provider === "openai") {
    const plan = authMode === "oauth";
    const functions = tools.map((t) => ({
      type: "function",
      name: t.name,
      description: t.description,
      parameters: t.inputSchema,
      strict: false,
    }));
    const r = await providerRequest(
      provider,
      key,
      "/responses",
      {
        model,
        instructions: system,
        input: history,
        store: false,
        ...(plan ? { stream: true } : { max_output_tokens: openAIOutputLimit }),
        ...(!plan &&
          model === "gpt-6.2-sol" && {
            reasoning: { effort: "medium" },
            // No cache breakpoints on case content. Only replay encrypted
            // reasoning in memory when the same request needs a tool result.
            prompt_cache_options: { mode: "explicit", ttl: "30m" },
            ...(tools.length && { include: ["reasoning.encrypted_content"] }),
          }),
        ...(tools.length
          ? {
              tools: plan
                ? [
                    {
                      type: "namespace",
                      name: "peritumia",
                      description:
                        "Recherche juridique dans les sources autorisées.",
                      tools: functions,
                    },
                  ]
                : functions,
            }
          : {}),
      },
      undefined,
      authMode,
      meter,
    );
    return {
      text: (r.output || [])
        .filter((p: any) => p.type === "message")
        .flatMap((p: any) => p.content || [])
        .filter((p: any) => p.type === "output_text")
        .map((p: any) => p.text)
        .join("\n"),
      calls: (r.output || [])
        .filter((p: any) => p.type === "function_call")
        .map((p: any) => {
          try {
            const args = JSON.parse(p.arguments);
            if (
              !args ||
              typeof args !== "object" ||
              Array.isArray(args) ||
              typeof p.name !== "string" ||
              typeof p.call_id !== "string" ||
              (plan && p.namespace && p.namespace !== "peritumia")
            )
              throw new Error();
            return { id: p.call_id, name: p.name, arguments: args };
          } catch {
            throw new PublicError(
              "OpenAI a renvoyé un appel d’outil invalide.",
            );
          }
        }),
      raw: r.output || [],
      truncated: r.status === "incomplete",
    };
  }
  if (provider === "anthropic") {
    const r = await providerRequest(
      provider,
      key,
      "/messages",
      {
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
      },
      undefined,
      authMode,
      meter,
    );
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
  const r = await providerRequest(
    provider,
    key,
    "/chat/completions",
    {
      model,
      stream: false,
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
    },
    baseUrl,
    authMode,
    meter,
  );
  const message = r?.choices?.[0]?.message;
  if (!message || typeof message !== "object")
    throw new PublicError(
      "Le serveur IA n’a pas renvoyé de message compatible. Vérifiez le modèle et l’URL de l’API.",
    );
  const calls: Turn["calls"] = [];
  try {
    for (const call of message.tool_calls || []) {
      const args =
        typeof call.function.arguments === "string"
          ? JSON.parse(call.function.arguments)
          : call.function.arguments;
      if (
        !args ||
        typeof args !== "object" ||
        Array.isArray(args) ||
        typeof call.function.name !== "string"
      )
        throw new Error();
      // Older compatible servers may omit IDs or return arguments as objects.
      call.id ||= `call_${randomUUID()}`;
      call.type = "function";
      call.function.arguments = JSON.stringify(args);
      calls.push({ id: call.id, name: call.function.name, arguments: args });
    }
  } catch {
    throw new PublicError(
      "Le modèle a renvoyé un appel d’outil invalide. Choisissez un modèle compatible avec les appels d’outils.",
    );
  }
  return {
    text: typeof message.content === "string" ? message.content : "",
    calls,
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
