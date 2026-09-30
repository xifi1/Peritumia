// Public browser origins remain restricted to loopback, including in Docker.
export function browserOrigins(env = process.env) {
  const origins = new Set([
    `http://127.0.0.1:${env.PORT || 3001}`,
    `http://localhost:${env.PORT || 3001}`,
    `http://127.0.0.1:${env.WEB_PORT || 5173}`,
    `http://localhost:${env.WEB_PORT || 5173}`,
  ]);
  if (env.PUBLIC_APP_URL) {
    const url = new URL(env.PUBLIC_APP_URL);
    if (
      url.protocol !== "http:" ||
      !["127.0.0.1", "localhost"].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    )
      throw new Error("PUBLIC_APP_URL doit être une origine HTTP locale.");
    origins.add(url.origin);
  }
  return origins;
}

export const allowedOrigins = browserOrigins();
export const allowedHosts = new Set(
  [...allowedOrigins].map((origin) => new URL(origin).host),
);
export const bindHost = process.env.BIND_HOST || "127.0.0.1";
if (!["127.0.0.1", "0.0.0.0"].includes(bindHost))
  throw new Error("BIND_HOST doit valoir 127.0.0.1 ou 0.0.0.0.");
