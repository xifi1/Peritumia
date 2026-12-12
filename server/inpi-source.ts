import { PublicError } from "./public-error";
import { z } from "zod";
import { sirenSchema } from "../shared/company-search";
import type {
  InpiDocument,
  InpiKind,
  InpiEnvironment,
  InpiSettings,
  InpiStatus,
} from "../shared/inpi";
import { currentAccess, requireAdmin } from "./access";
import {
  credentialRevision,
  readInpiCredential,
  writeInpiCredential,
} from "./credentials";
import { limitedResponse, UpstreamResponseTooLarge } from "./response-limits";

export const inpiEnvironment = z.enum(["production", "sandbox"]);
export const inpiId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/);
export const inpiSiren = sirenSchema;
const settings = z.strictObject({
  environment: inpiEnvironment,
  username: z.email().max(254),
  password: z
    .string()
    .min(1)
    .max(2048)
    .refine((p) => !!p.trim() && !p.includes("\0")),
});
const host = {
  production: "https://registre-national-entreprises.inpi.fr/api/",
  sandbox: "https://registre-national-entreprises-pprod.inpi.fr/api/",
};
const route = { act: "actes", accounts: "bilans" } as const;
const MiB = 1024 * 1024;
const pdfLimit = 20 * MiB;
const responseLimits = {
  login: 128 * 1024,
  listing: 8 * MiB,
  metadata: MiB,
  pdf: 4 * Math.ceil(pdfLimit / 3) + 64, // includes a possible PDF data URI wrapper
};
const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const invalid = () =>
  fail("Réponse INPI incomplète ou illisible. Relancez la consultation.", 502);
const unavailable = () =>
  fail(
    "Ce document n’est plus disponible comme PDF public de cette entreprise. Actualisez la liste.",
    409,
  );
const changed = () =>
  fail(
    "La connexion INPI a changé. Actualisez la fiche avant de reprendre.",
    409,
  );
const tokens = new Map<
  string,
  { revision: string; token: string; expires: number }
>();

export function inpiStatus(): InpiStatus {
  const value = readInpiCredential();
  return {
    configured: !!value,
    environment: value?.environment ?? "production",
  };
}
function configure(value?: InpiSettings) {
  const { workspaceId } = requireAdmin();
  writeInpiCredential(value);
  tokens.delete(workspaceId);
  return inpiStatus();
}
export function configureInpi(input: unknown) {
  requireAdmin();
  const parsed = settings.safeParse(input);
  if (!parsed.success)
    throw fail(
      "Vérifiez l’environnement choisi, l’adresse électronique et le mot de passe de l’accès INPI.",
    );
  return configure(parsed.data);
}
export function removeInpi() {
  return configure();
}

function responseError(status: number, kind: keyof typeof responseLimits) {
  if (status === 429)
    return fail(
      "Le quota de l’INPI est atteint. Réessayez ultérieurement.",
      429,
    );
  if (status === 401 || status === 403 || (kind === "login" && status === 400))
    return fail(
      "L’INPI refuse cet accès. Vérifiez le compte, les droits API et l’environnement choisis.",
      502,
    );
  if (status === 404 && kind !== "login")
    return fail(
      "L’INPI ne trouve pas cette entreprise ou ce document dans l’environnement choisi.",
      404,
    );
  return fail("Le registre de l’INPI est temporairement indisponible.", 502);
}
function decodeJson(bytes: Buffer): unknown {
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    throw invalid();
  }
}
function decodePdf(bytes: Buffer) {
  const prefix = "data:application/pdf;base64,";
  if (bytes.subarray(0, prefix.length).toString("latin1") === prefix) {
    const encoded = bytes.subarray(prefix.length).toString("latin1").trim();
    if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
      throw invalid();
    bytes = Buffer.from(encoded, "base64");
  }
  if (bytes.length > pdfLimit)
    throw fail("Le PDF de l’INPI dépasse 20 Mo.", 413);
  if (!/^%PDF-\d\.\d/.test(bytes.subarray(0, 8).toString("latin1")))
    throw fail("L’INPI n’a pas transmis un PDF lisible.", 502);
  return bytes;
}

const optionalDate = z.iso.date().nullish();
const publicMetadata = z.object({
  id: z.string().trim().pipe(inpiId),
  siren: inpiSiren,
  confidentiality: z.literal("Public"),
  deleted: z.literal(false),
  codeConfidentialite: z.union([z.literal("0"), z.literal(0)]).optional(),
  dateDepot: optionalDate,
  dateCloture: optionalDate,
  updatedAt: z.iso.datetime({ offset: true }).nullish(),
  createdAt: z.iso.datetime({ offset: true }).nullish(),
  typeRdd: z
    .array(z.object({ typeActe: z.string().max(512).nullish() }))
    .max(500)
    .nullish(),
});
function describe(
  raw: unknown,
  siren: string,
  kind: InpiKind,
): InpiDocument | undefined {
  const result = publicMetadata.safeParse(raw);
  if (!result.success || result.data.siren !== siren) return;
  const data = result.data;
  const types = (data.typeRdd ?? [])
    .map((t) =>
      t.typeActe
        ?.replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
  const title =
    kind === "accounts"
      ? "Comptes annuels"
      : Array.from(new Set(types)).join(" · ").slice(0, 160) ||
        "Acte ou statuts";
  return {
    id: data.id,
    siren,
    kind,
    title,
    date: data.dateDepot ?? undefined,
    closingDate: data.dateCloture ?? undefined,
    updatedAt: data.updatedAt ?? data.createdAt ?? undefined,
  };
}
function publicDocuments(body: unknown, siren: string) {
  const collection = z.array(z.unknown()).max(5000).optional();
  const parsed = z
    .object({ actes: collection, bilans: collection })
    .safeParse(body);
  if (!parsed.success || (!parsed.data.actes && !parsed.data.bilans))
    throw invalid();
  const documents: InpiDocument[] = [];
  for (const kind of ["act", "accounts"] as const) {
    const found = new Map<string, InpiDocument | undefined>();
    for (const entry of parsed.data[route[kind]] ?? []) {
      const key = z
        .object({ id: z.string().trim().pipe(inpiId) })
        .safeParse(entry);
      if (!key.success) continue;
      const id = key.data.id;
      // Ambiguous identifiers and entries outside the requested SIREN cannot
      // authorize a download, even if one of the conflicting rows says Public.
      found.set(id, found.has(id) ? undefined : describe(entry, siren, kind));
    }
    for (const doc of found.values()) if (doc) documents.push(doc);
  }
  return documents.sort(
    (a, b) =>
      (b.date ?? "").localeCompare(a.date ?? "") || a.id.localeCompare(b.id),
  );
}

export function inpiSource(
  expected: InpiEnvironment | undefined,
  authorize: () => void,
  signal?: AbortSignal,
) {
  const { workspaceId } = currentAccess();
  authorize();
  const config = readInpiCredential();
  const snapshot = credentialRevision("inpi");
  if (!config || !snapshot)
    throw fail(
      "Configurez l’accès INPI de cet espace avant la consultation.",
      409,
    );
  const revision = snapshot;
  if (expected && expected !== config.environment) throw changed();
  const origin = host[config.environment];
  function check() {
    authorize();
    if (
      currentAccess().workspaceId !== workspaceId ||
      credentialRevision("inpi") !== revision
    )
      throw changed();
    if (signal?.aborted) throw fail("Consultation INPI interrompue.", 408);
  }

  async function request(
    kind: keyof typeof responseLimits,
    path: string,
    init: RequestInit,
  ) {
    check();
    const limit = responseLimits[kind];
    const timeout = AbortSignal.timeout(kind === "pdf" ? 30_000 : 15_000);
    const active = signal ? AbortSignal.any([signal, timeout]) : timeout;
    let response: Response;
    try {
      response = await fetch(new URL(path, origin), {
        ...init,
        signal: active,
        redirect: "error",
        cache: "no-store",
        credentials: "omit",
      });
    } catch {
      check();
      if (timeout.aborted)
        throw fail("L’INPI n’a pas répondu dans le délai prévu.", 504);
      throw fail(
        "Impossible de joindre l’INPI. Vérifiez votre connexion et réessayez.",
        502,
      );
    }
    try {
      check();
      if (response.status !== 200) {
        if (response.status === 401 || response.status === 403)
          tokens.delete(workspaceId);
        throw responseError(response.status, kind);
      }
      if (Number(response.headers.get("content-length")) > limit)
        throw fail("La réponse de l’INPI dépasse la taille admise.", 413);
    } catch (error) {
      void response.body?.cancel().catch(() => {});
      throw error;
    }
    let bytes: Buffer;
    try {
      bytes = Buffer.from(await limitedResponse(response, limit).arrayBuffer());
    } catch (error) {
      check();
      if (timeout.aborted)
        throw fail("Le téléchargement INPI a dépassé le délai prévu.", 504);
      if (error instanceof UpstreamResponseTooLarge)
        throw fail("La réponse de l’INPI dépasse la taille admise.", 413);
      throw invalid();
    }
    check();
    return bytes;
  }
  const loginBody = JSON.stringify({
    username: config.username,
    password: config.password,
  });
  async function login(force = false) {
    check();
    const cached = tokens.get(workspaceId);
    if (!force && cached?.revision === revision && cached.expires > Date.now())
      return cached.token;
    tokens.delete(workspaceId);
    const data = await request("login", "sso/login", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: loginBody,
    });
    check();
    const result = z
      .object({
        token: z
          .string()
          .max(16384)
          .regex(/^[a-zA-Z0-9._~+\/-]+=*$/),
      })
      .safeParse(decodeJson(data));
    if (!result.success)
      throw fail("L’INPI n’a pas fourni de jeton valide.", 502);
    const expires = Date.now() + 5 * 60_000;
    tokens.set(workspaceId, { revision, token: result.data.token, expires });
    setTimeout(expire, 5 * 60_000, workspaceId, expires).unref();
    return result.data.token;
  }
  async function get(kind: "listing" | "metadata" | "pdf", path: string) {
    const token = await login();
    return request(kind, path, {
      method: "GET",
      headers: {
        Accept: kind === "pdf" ? "application/pdf" : "application/json",
        Authorization: "Bearer " + token,
      },
    });
  }
  async function documents(siren: string) {
    const safeSiren = inpiSiren.parse(siren);
    const payload = await get(
      "listing",
      "companies/" + safeSiren + "/attachments",
    );
    check();
    return publicDocuments(decodeJson(payload), safeSiren);
  }
  async function file(siren: string, kind: InpiKind, id: string) {
    inpiId.parse(id);
    const list = await documents(siren);
    const listed = list.find((doc) => doc.kind === kind && doc.id === id);
    if (!listed) throw unavailable();
    const path = route[kind] + "/" + id;
    const details = await get("metadata", path);
    check();
    const source = describe(decodeJson(details), siren, kind);
    if (
      !source ||
      source.id !== id ||
      (source.date && listed.date && source.date !== listed.date) ||
      (source.closingDate &&
        listed.closingDate &&
        source.closingDate !== listed.closingDate)
    )
      throw unavailable();
    const bytes = await get("pdf", path + "/download");
    check();
    return { source, bytes: decodePdf(bytes) };
  }
  return {
    check,
    documents,
    file,
    async test() {
      await login(true);
      check();
      return { ok: true };
    },
  };
}
function expire(workspaceId: string, expires: number) {
  if (tokens.get(workspaceId)?.expires === expires) tokens.delete(workspaceId);
}
