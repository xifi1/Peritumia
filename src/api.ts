import type { Piece } from "./types";
export async function api<T = any>(
  path: string,
  body?: unknown,
  method?: string,
  signal?: AbortSignal,
  retried = false,
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    signal,
    method: method || (body ? "POST" : "GET"),
    headers: {
      "x-peritumia-client": "local",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => {
    throw new Error(
      "Le serveur Peritumia ne répond pas. Réessayez dans quelques instants.",
    );
  });
  if (!response.ok) {
    if (
      !retried &&
      response.status === 428 &&
      result.code === "REAUTH_REQUIRED"
    ) {
      await (await import("./AccountSecurity")).confirmIdentity();
      signal?.throwIfAborted();
      return api<T>(path, body, method, signal, true);
    }
    if (response.status === 401 && !path.startsWith("/auth/"))
      window.dispatchEvent(new Event("peritumia-auth-expired"));
    throw Object.assign(new Error(result.error || "La demande a échoué."), {
      status: response.status,
      firstAccount: result.firstAccount,
      legacyClaimRequired: result.legacyClaimRequired,
      serverMode: result.serverMode,
      mailEnabled: result.mailEnabled,
      code: result.code,
    });
  }
  return result;
}
export async function uploadForm<T>(
  path: string,
  file: File,
  fields: Record<string, string>,
  signal?: AbortSignal,
): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  const response = await fetch(path, {
    method: "POST",
    headers: { "x-peritumia-client": "local" },
    body: form,
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
export function uploadPiece(
  file: File,
  matterId: string,
  temporary: boolean,
  ocrPages: number[] = [],
  ocrSourceId?: string,
) {
  return uploadForm<Piece>("/api/import", file, {
    matterId,
    ...(temporary && { temporary: "true" }),
    ocrPages: ocrPages.join(","),
    ...(ocrSourceId && { ocrSourceId }),
  });
}
export type PdfPagePreview = {
  contentHash: string;
  number: number;
  total: number;
  image: string;
  text: string;
  ocr: boolean;
  mixedPdf?: boolean;
};
export function previewPdfPage(
  file: File,
  matterId: string,
  page: number,
  ocr: boolean,
  signal: AbortSignal,
) {
  return uploadForm<PdfPagePreview>(
    "/api/import/page",
    file,
    { matterId, page: String(page), ocr: String(ocr) },
    signal,
  );
}
export async function chat(
  body: unknown,
  onEvent: (e: any) => void,
  signal?: AbortSignal,
) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-peritumia-client": "local",
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const result = await response.json();
    throw new Error(result.error);
  }
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let done = false;
  while (true) {
    const r = await reader.read();
    if (r.done) break;
    buffer += decoder.decode(r.value, { stream: true });
    let line;
    while ((line = buffer.indexOf("\n")) >= 0) {
      const event = JSON.parse(buffer.slice(0, line));
      buffer = buffer.slice(line + 1);
      if (event.type === "error") throw new Error(event.error);
      if (event.type === "done") done = true;
      onEvent(event);
    }
  }
  if (!done) throw new Error("La connexion a été interrompue. Réessayez.");
}
