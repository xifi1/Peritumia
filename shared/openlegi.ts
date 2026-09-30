export type OpenlegiConfig = { url: string; headers: Record<string, string> };
export type OpenlegiStatus = {
  configured: boolean;
  connected: boolean;
  tools: number;
};
const object = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

// Shared by the import form and API. Never include input values in error messages.
export function parseOpenlegiConfig(input: unknown): OpenlegiConfig {
  let config = object(input);
  if (!config)
    throw new Error("Configuration MCP invalide : un objet JSON est attendu.");
  const servers = object(config.mcpServers ?? config.mcp_servers);
  if (servers) {
    const entries = Object.entries(servers);
    const matching = entries.filter(([name]) => /openlegi/i.test(name));
    const candidates = matching.length ? matching : entries;
    if (candidates.length !== 1)
      throw new Error(
        "Le fichier doit identifier une seule connexion Openlegi. Importez uniquement cette connexion.",
      );
    config = object(candidates[0][1]);
  }
  if (
    !config ||
    config.command ||
    config.args ||
    config.env ||
    config.env_headers ||
    config.bearer_token_env_var
  )
    throw new Error(
      "Importez une connexion MCP HTTP avec une URL et des identifiants explicites, sans commande ni variable d’environnement.",
    );
  const raw = config.url;
  if (typeof raw !== "string" || raw.length > 4096 || /[\r\n\t]/.test(raw))
    throw new Error("Renseignez une URL MCP valide.");
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Renseignez une URL MCP valide.");
  }
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:"))
    throw new Error(
      "Utilisez une URL HTTPS. HTTP est accepté uniquement pour un serveur local.",
    );
  if (url.username || url.password || url.hash || raw.includes("${"))
    throw new Error(
      "L’URL ne doit contenir ni identifiants utilisateur, ni fragment, ni variable d’environnement.",
    );
  const supplied = config.headers ?? config.http_headers ?? {};
  const values = object(supplied);
  if (!values || Object.keys(values).length > 20)
    throw new Error(
      "Les en-têtes MCP doivent être un objet de 20 entrées au maximum.",
    );
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(values)) {
    const key = name.toLowerCase();
    if (
      !/^[a-z0-9!#$%&'*+.^_`|~-]+$/i.test(name) ||
      /^(host|cookie|set-cookie|origin|referer|connection|accept|content-.*|transfer-encoding|upgrade|te|trailer|mcp-.*|sec-.*|proxy-.*)$/.test(
        key,
      ) ||
      key === "__proto__" ||
      typeof value !== "string" ||
      value.length > 8192 ||
      /[\r\n\x00]/.test(value) ||
      value.includes("${") ||
      Object.hasOwn(headers, key)
    )
      throw new Error(
        "Un en-tête MCP est invalide, réservé ou défini plusieurs fois.",
      );
    headers[key] = value;
  }
  if (config.token !== undefined) {
    if (
      typeof config.token !== "string" ||
      config.token.length > 8192 ||
      /[\r\n\x00]/.test(config.token) ||
      config.token.includes("${")
    )
      throw new Error("Le token Openlegi est invalide.");
    if (config.token.trim()) {
      if (headers.authorization)
        throw new Error(
          "Utilisez soit le champ token, soit l’en-tête Authorization.",
        );
      headers.authorization = `Bearer ${config.token.trim().replace(/^Bearer\s+/i, "")}`;
    }
  }
  return { url: url.href, headers };
}

export function parseOpenlegiImport(text: string): OpenlegiConfig {
  if (text.length > 65536)
    throw new Error("La configuration JSON dépasse 64 Ko.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(
      "Le fichier doit contenir une configuration MCP JSON valide.",
    );
  }
  return parseOpenlegiConfig(value);
}
