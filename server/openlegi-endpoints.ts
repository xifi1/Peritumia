import { PublicError } from "./public-error";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { Readable } from "node:stream";

// A server operator pins both the TLS origin and its actual network destination.
// Dial the configured address directly, preserving the original TLS and HTTP identity.
export function openlegiNetworkAddress(url: URL, env = process.env) {
  const policy = env.OPENLEGI_ALLOWED_ENDPOINTS?.trim();
  if (!policy && env.DEPLOYMENT_MODE !== "server") return undefined;
  for (const entry of (policy || "").split(",")) {
    const [origin, address, ...extra] = entry.trim().split("=");
    if (
      origin !== url.origin ||
      url.protocol !== "https:" ||
      extra.length ||
      !address ||
      !isIP(address)
    )
      continue;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (!isIP(host) || host === address) return address;
  }
  throw new PublicError(
    "Cette destination Openlegi n’est pas autorisée par l’installation. Vérifiez OPENLEGI_ALLOWED_ENDPOINTS avec l’exploitant.",
    403,
  );
}

export const fetchOpenlegi: typeof fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const address = openlegiNetworkAddress(url);
  if (!address) return fetch(request, { redirect: "error" });
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const headers = Object.fromEntries(request.headers);
  headers.host = url.host;
  headers["accept-encoding"] = "identity";
  return new Promise<Response>((resolve, reject) => {
    const outgoing = httpsRequest(
      url,
      {
        agent: false,
        rejectUnauthorized: true,
        method: request.method,
        headers,
        signal: request.signal,
        family: isIP(address),
        lookup: (_name, _options, callback) =>
          callback(null, address, isIP(address)),
        ...(isIP(hostname) ? {} : { servername: hostname }),
      },
      (incoming) => {
        const status = incoming.statusCode || 500;
        if (
          status < 200 ||
          status > 599 ||
          (status >= 300 && status < 400) ||
          ![undefined, "identity"].includes(
            incoming.headers["content-encoding"],
          )
        ) {
          incoming.destroy();
          reject(
            new Error(
              "Réponse HTTP Openlegi non prise en charge : vérifiez le statut, les redirections et l’encodage du serveur.",
            ),
          );
          return;
        }
        const responseHeaders = new Headers();
        for (let i = 0; i < incoming.rawHeaders.length; i += 2)
          responseHeaders.append(
            incoming.rawHeaders[i],
            incoming.rawHeaders[i + 1],
          );
        const noBody = [204, 205].includes(status) || request.method === "HEAD";
        if (noBody) incoming.destroy();
        const response = new Response(
          noBody
            ? null
            : (Readable.toWeb(incoming) as ReadableStream<Uint8Array>),
          { status, headers: responseHeaders },
        );
        Object.defineProperty(response, "url", { value: url.href });
        resolve(response);
      },
    );
    outgoing.on("error", reject);
    if (request.body) {
      const body = Readable.fromWeb(
        request.body as import("node:stream/web").ReadableStream<Uint8Array>,
      );
      body.on("error", (error) => outgoing.destroy(error));
      outgoing.on("close", () => body.destroy());
      body.pipe(outgoing);
    } else outgoing.end();
  });
};
