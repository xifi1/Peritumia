import { EventSourceParserStream } from "eventsource-parser/stream";

const quotaMessage =
  "Une limite d’usage ChatGPT est atteinte. Consultez la rubrique Utilisation de votre compte ChatGPT avant de réessayer.";
const unavailableMessage =
  "L’utilisation du forfait ChatGPT est temporairement indisponible. Réessayez plus tard.";
const permissionMessage =
  "ChatGPT n’autorise pas cette requête pour le compte ou l’espace connecté. Vérifiez les autorisations dans les paramètres.";
const signInMessage =
  "La connexion au compte ChatGPT doit être vérifiée. Reconnectez le compte dans les paramètres.";

export function chatGPTPlanError(code?: string, status?: number) {
  const messages: Record<string, string> = {
    subscription_sharing_usage_limit_exceeded: quotaMessage,
    subscription_sharing_usage_unavailable: unavailableMessage,
    subscription_sharing_user_unavailable: unavailableMessage,
    subscription_sharing_invalid_user: signInMessage,
    subscription_sharing_user_not_eligible:
      "Le forfait ou l’espace ChatGPT sélectionné ne permet pas cet usage.",
    subscription_sharing_unsupported_capability:
      "Le forfait ChatGPT ne prend pas en charge une fonctionnalité de cette demande. Vérifiez le modèle et les outils sélectionnés.",
    subscription_sharing_route_not_supported: permissionMessage,
    chatpass_v2_invalid_authorization_context: permissionMessage,
    chatpass_v2_scope_not_authorized: permissionMessage,
  };
  const statusMessages: Record<number, string> = {
    400: "ChatGPT a refusé la demande. Vérifiez le modèle et le contenu de l’envoi.",
    401: signInMessage,
    403: permissionMessage,
    404: "Le modèle demandé est introuvable. Actualisez la liste des modèles du compte ChatGPT.",
    429: quotaMessage,
    503: unavailableMessage,
  };
  // Provider diagnostics may contain case data. Return only known messages
  // and avoid a Peritumia 401 that would sign out the local session.
  const knownCode =
    typeof code === "string" && Object.hasOwn(messages, code)
      ? code
      : undefined;
  return Object.assign(
    new Error(
      (knownCode && messages[knownCode]) ||
        statusMessages[status ?? 0] ||
        "Le compte ChatGPT n’a pas pu traiter cette demande.",
    ),
    { providerCode: knownCode, providerStatus: status },
  );
}

export async function readChatGPTPlanStream(response: Response) {
  const interrupted = () =>
    new Error("ChatGPT a interrompu la réponse avant sa confirmation.");
  if (!response.body) throw interrupted();
  const events = response.body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream({ maxBufferSize: 16_000_000 }))
    .getReader();
  const outputItems = new Map<number, unknown>();
  const text: string[] = [];
  try {
    while (true) {
      const { done, value } = await events.read().catch(() => {
        throw interrupted();
      });
      if (done || value.data === "[DONE]") throw interrupted();
      let event;
      try {
        event = JSON.parse(value.data);
      } catch {
        throw interrupted();
      }
      switch (event?.type) {
        case "response.output_text.delta":
          if (typeof event.delta === "string") text.push(event.delta);
          break;
        case "response.output_item.done":
          outputItems.set(event.output_index, event.item);
          break;
        case "response.completed": {
          // Prefer the terminal snapshot, then completed items when the
          // provider only streams output. Never release partial tool calls.
          if (event.response?.status && event.response.status !== "completed")
            throw interrupted();
          const output = event.response?.output;
          if (Array.isArray(output) && output.length)
            return { output, status: "completed" };
          if (outputItems.size)
            return {
              output: [...outputItems]
                .sort(([a], [b]) => a - b)
                .map(([, item]) => item),
              status: "completed",
            };
          return {
            output: [
              {
                type: "message",
                content: [{ type: "output_text", text: text.join("") }],
              },
            ],
            status: "completed",
          };
        }
        case "response.incomplete":
          throw interrupted();
        case "response.failed":
        case "error":
          throw chatGPTPlanError(
            event.response?.error?.code ?? event.error?.code ?? event.code,
          );
      }
    }
  } finally {
    await events.cancel().catch(() => {});
  }
}
