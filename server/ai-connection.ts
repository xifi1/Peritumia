import { PublicError } from "./public-error";
import { credentialRevision, getProviderConnection } from "./credentials";
import { currentAccess } from "./access";
import { getOpenaiOAuthToken, openaiOAuthAccountId } from "./openai-oauth";
import type {
  OpenAIAuthMode,
  Provider,
  ProviderConnection,
} from "../shared/providers";

type SelectedConnection =
  | {
      authMode: "apiKey";
      provider: Provider;
      revision: string;
      connection: ProviderConnection;
    }
  | { authMode: "oauth"; accountId: string };

export function selectConnection(
  provider: Provider,
  mode: OpenAIAuthMode = "apiKey",
  expectedAccountId?: string,
): SelectedConnection | undefined {
  if (mode === "oauth") {
    if (provider !== "openai")
      throw new PublicError(
        "La connexion au compte ChatGPT est réservée à OpenAI.",
      );
    currentAccess(true);
    const accountId = openaiOAuthAccountId();
    if (expectedAccountId && accountId !== expectedAccountId)
      throw accountChanged();
    return accountId ? { authMode: "oauth", accountId } : undefined;
  }
  const connection = getProviderConnection(provider);
  return connection
    ? {
        authMode: "apiKey",
        provider,
        revision: credentialRevision(provider)!,
        connection,
      }
    : undefined;
}

export async function resolveConnection(
  selected: SelectedConnection,
): Promise<ProviderConnection> {
  if (selected.authMode === "apiKey") {
    checkConnectionAfterRequest(selected);
    return selected.connection;
  }
  return { key: await getOpenaiOAuthToken(selected.accountId) };
}

const accountChanged = () =>
  new PublicError("Le compte ChatGPT a changé. Relancez la demande.", 409);
export function checkConnectionAfterRequest(selected: SelectedConnection) {
  if (
    selected.authMode === "apiKey" &&
    credentialRevision(selected.provider) !== selected.revision
  )
    throw new PublicError(
      "La connexion IA a changé. Rouvrez l’aperçu avant l’envoi.",
      409,
    );
  if (
    selected.authMode === "oauth" &&
    openaiOAuthAccountId() !== selected.accountId
  )
    throw accountChanged();
}
