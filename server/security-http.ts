import type { RequestHandler } from "express";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { PublicError } from "./public-error";
import { UpstreamResponseTooLarge } from "./response-limits";
export const cspMode =
  process.env.PERITUMIA_CSP_MODE === "report" ? "report" : "enforce";
export function appHeaders(office?: string): RequestHandler {
  const url = office ? new URL(office) : null;
  if (url && !["http:", "https:"].includes(url.protocol))
    throw new Error("Origine de l’éditeur invalide.");
  const editor = url ? " " + url.origin : "";
  const policy = [
    "default-src 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self'" + editor,
    "script-src-attr 'none'",
    "connect-src 'self'" + editor,
    "frame-src 'self' blob:" + editor,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ].join("; ");
  return (req, res, next) => {
    res.setHeader(
      cspMode === "report"
        ? "Content-Security-Policy-Report-Only"
        : "Content-Security-Policy",
      policy,
    );
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), publickey-credentials-get=(self), publickey-credentials-create=(self)",
    );
    if (req.path.startsWith("/api/") || req.path.startsWith("/agenda/"))
      res.setHeader("Cache-Control", "no-store");
    next();
  };
}
export function clientError(err: unknown): {
  status: number;
  error: string;
  incident?: string;
} {
  if (err instanceof z.ZodError)
    return { status: 400, error: "Vérifiez les champs de la demande." };
  if (err instanceof UpstreamResponseTooLarge)
    return { status: 502, error: err.message };
  if (err instanceof Error) {
    const e = err as Error & {
      type?: string;
      code?: string;
    };
    if (e.code === "LIMIT_FILE_SIZE")
      return { status: 413, error: "Le fichier dépasse 20 Mo." };
    if (e.type === "entity.too.large")
      return { status: 413, error: "La demande est trop volumineuse." };
    if (e.type === "entity.parse.failed" || e instanceof URIError)
      return { status: 400, error: "Demande illisible." };
    // A status supplied by a parser or remote service never authorizes its text.
    if (err instanceof PublicError)
      return { status: err.status, error: err.message };
  }
  const incident = randomUUID();
  const status =
    err instanceof Error &&
    "status" in err &&
    [502, 503, 504].includes(Number(err.status))
      ? Number(err.status)
      : 500;
  return {
    status,
    error: "Opération interrompue. Référence de l’incident " + incident + ".",
    incident,
  };
}
