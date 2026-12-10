export const providerIds = [
  "openai",
  "anthropic",
  "mistral",
  "ollama",
  "openwebui",
] as const;
export type Provider = (typeof providerIds)[number];
export const openaiAuthModes = ["apiKey", "oauth"] as const;
export type OpenAIAuthMode = (typeof openaiAuthModes)[number];
export const providerNames: Record<Provider, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  mistral: "Mistral",
  ollama: "Ollama",
  openwebui: "Open WebUI",
};
export const customProvider = (provider: Provider) =>
  provider === "ollama" || provider === "openwebui";
export const defaultProviderUrls = {
  ollama: "http://localhost:11434/v1",
  openwebui: "http://localhost:3000/api",
};
export type ProviderConnection = { key: string; baseUrl?: string };

// Accept an origin or an API prefix; never accept credentials in the URL.
export function normalizeProviderUrl(provider: Provider, value: string) {
  let url: URL;
  try {
    if (value.length > 2048 || /[\s\\]/.test(value.trim())) throw new Error();
    url = new URL(value.trim());
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error();
  } catch {
    throw new Error(
      "Renseignez une URL HTTP ou HTTPS sans identifiants, paramètres ni fragment.",
    );
  }
  const suffix = provider === "ollama" ? "/v1" : "/api";
  const path = url.pathname.replace(/\/+$/, "");
  if (/\/(models|chat\/completions)$/.test(path))
    throw new Error(
      "Indiquez l’URL de base de l’API, sans /models ni /chat/completions.",
    );
  url.pathname = path.endsWith(suffix) ? path : path + suffix;
  return url.href.replace(/\/$/, "");
}
