import { PublicError } from "./public-error";
import { normalizeProviderUrl, type Provider } from "../shared/providers";

export function validateProviderUrl(
  provider: Provider,
  value: string,
  env = process.env,
) {
  const base = normalizeProviderUrl(provider, value);
  const url = new URL(base);
  const allowed = (env.AI_ALLOWED_ORIGINS || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  // On a shared server, only the operator can grant outbound access to custom
  // endpoints. Workspace administrators cannot probe arbitrary internal services.
  if (env.DEPLOYMENT_MODE === "server") {
    if (!allowed.includes(url.origin))
      throw new PublicError(
        "Cette adresse IA n’est pas autorisée par l’installation. Demandez à l’exploitant de renseigner AI_ALLOWED_ORIGINS.",
      );
  } else if (
    url.protocol === "http:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    !allowed.includes(url.origin)
  ) {
    throw new PublicError(
      "Utilisez HTTPS, une adresse de boucle locale, ou une origine autorisée par AI_ALLOWED_ORIGINS pour le réseau privé.",
    );
  }
  return base;
}
