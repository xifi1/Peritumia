import { PublicError } from "./public-error";
const failure = (message: string, status = 400) =>
  new PublicError(message, status);

// URLs returned by the editor are untrusted input. Only its own cache is downloadable, without redirects.
export function officeDownloadUrl(
  value: string,
  base: string,
  key: string,
  internalBase = base,
) {
  const u = new URL(value);
  const b = new URL(base);
  if (
    ![b.origin, new URL(internalBase).origin].includes(u.origin) ||
    u.username ||
    u.password ||
    !u.pathname.startsWith("/cache/files/")
  )
    throw failure("Adresse de document Euro-Office non autorisée.");
  const path = decodeURIComponent(u.pathname);
  const folder = path.match(/^\/cache\/files\/(?:data\/)?([^/]+)\//)?.[1];
  // Euro-Office uses the session key alone, a conversion number (0–10000),
  // or, since 9.3.10, a 64-digit lowercase hex suffix for multipart saves.
  if (
    !folder ||
    !key ||
    !folder.startsWith(key) ||
    !/^(?:_(?:0|[1-9][0-9]{0,3}|10000|[0-9a-f]{64}))?$/.test(
      folder.slice(key.length),
    ) ||
    /%2f|%5c|%25/i.test(u.pathname) ||
    path.includes("\\") ||
    path.split("/").some((part) => part === "." || part === "..")
  )
    throw failure(
      "Ce fichier n’appartient pas à cette session Euro-Office.",
      403,
    );
  const internal = new URL(internalBase);
  u.protocol = internal.protocol;
  u.hostname = internal.hostname;
  u.port = internal.port;
  return u;
}
