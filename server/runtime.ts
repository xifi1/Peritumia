// Local development remains opt-in and separate from the HTTPS server deployment.
export function runtimeConfig(env = process.env) {
  const mode = env.DEPLOYMENT_MODE || "local";
  if (!["local", "server"].includes(mode))
    throw new Error("DEPLOYMENT_MODE invalide.");
  const server = mode === "server";
  function origin(value: string, https: boolean) {
    const url = new URL(value);
    if (
      url.protocol !== (https ? "https:" : "http:") ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      (!https && !["127.0.0.1", "localhost"].includes(url.hostname))
    )
      throw new Error(
        https
          ? "Une origine HTTPS sans chemin est requise."
          : "PUBLIC_APP_URL doit être une origine HTTP locale.",
      );
    return url.origin;
  }
  const publicUrl = env.PUBLIC_APP_URL
    ? origin(env.PUBLIC_APP_URL, server)
    : "";
  if (server) {
    if (
      !publicUrl ||
      !env.EURO_OFFICE_URL ||
      origin(env.EURO_OFFICE_URL, true) === publicUrl
    )
      throw new Error(
        "Configurez deux origines HTTPS distinctes pour l’application et Euro-Office.",
      );
    if (!env.SETUP_TOKEN || env.SETUP_TOKEN.length < 32)
      throw new Error("SETUP_TOKEN doit contenir au moins 32 caractères.");
  }
  const origins = new Set(
    server
      ? [publicUrl]
      : [
          `http://127.0.0.1:${env.PORT || 3001}`,
          `http://localhost:${env.PORT || 3001}`,
          `http://127.0.0.1:${env.WEB_PORT || 5173}`,
          `http://localhost:${env.WEB_PORT || 5173}`,
          ...(publicUrl ? [publicUrl] : []),
        ],
  );
  return { server, publicUrl, origins };
}
export function browserOrigins(env = process.env) {
  return runtimeConfig(env).origins;
}
const config = runtimeConfig();
export const serverMode = config.server;
export const publicAppUrl = config.publicUrl;
export const allowedOrigins = config.origins;
export const allowedHosts = new Set(
  [...allowedOrigins].map((origin) => new URL(origin).host),
);
export const bindHost = process.env.BIND_HOST || "127.0.0.1";
if (!["127.0.0.1", "0.0.0.0"].includes(bindHost))
  throw new Error("BIND_HOST doit valoir 127.0.0.1 ou 0.0.0.0.");
