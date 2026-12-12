import { PublicError } from "./public-error";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { protectedCompanyName } from "../shared/matter-companies";
import { currentAccess } from "./access";
import { limitedResponse, UpstreamResponseTooLarge } from "./response-limits";
import {
  companyPageSize,
  companyQuerySchema,
  sirenSchema,
  type CompanyHit,
  type CompanyResults,
} from "../shared/company-search";

const fail = (status: number, message: string) =>
  new PublicError(message, status);
const invalid = () =>
  fail(
    502,
    "La réponse de l’Annuaire des Entreprises est incomplète ou illisible. Relancez la recherche.",
  );
const text = z.string().max(2048).nullish();
const site = z.object({
  siret: z
    .string()
    .regex(/^\d{14}$/)
    .nullish(),
  adresse: text,
  statut_diffusion: text,
});
const amount = z.number().int().nullish();
const company = z.object({
  siren: sirenSchema,
  siren_conserve: sirenSchema.nullish(),
  nom_complet: text,
  nom_raison_sociale: text,
  statut_diffusion: text,
  nature_juridique: text,
  activite_principale: text,
  etat_administratif: text,
  siege: site.nullish(),
  matching_etablissements: z.array(site).max(100).nullish(),
  dirigeants: z
    .array(
      z.object({ nom: text, prenoms: text, denomination: text, qualite: text }),
    )
    .max(500)
    .nullish(),
  finances: z
    .record(
      z.string().regex(/^\d{4}$/),
      z.object({ ca: amount, resultat_net: amount }).nullable(),
    )
    .nullish(),
});
const responseSchema = z.object({
  results: z.array(company).max(companyPageSize),
  page: z.number().int().positive(),
  per_page: z.number().int().positive(),
  total_pages: z.number().int().nonnegative(),
  total_results: z.number().int().nonnegative(),
});
const protectedFields = /\[\s*(?:prot[ée]g[ée]\w*|non[- ]diffusible|nd)\s*\]/iu;
const tidy = (field: string | null | undefined) =>
  field?.replace(/[\p{Cc}\s]+/gu, " ").trim() || undefined;
function publicAddress(establishment: z.infer<typeof site> | null | undefined) {
  if (
    !establishment ||
    (establishment.statut_diffusion && establishment.statut_diffusion !== "O")
  )
    return;
  const address = tidy(establishment.adresse);
  if (address && !protectedFields.test(address)) return address;
}

const legalForms: Record<string, string> = {
  "1000": "Entrepreneur individuel",
  "5499": "SARL",
  "5710": "SAS",
  "9220": "Association déclarée",
};
function mapCompany(
  row: z.infer<typeof company>,
  query: string,
  retrievedAt: string,
): CompanyHit | undefined {
  const { siren, siege } = row;
  if (row.statut_diffusion && !["O", "P"].includes(row.statut_diffusion))
    return;
  if (row.siren_conserve && row.siren_conserve !== siren) return;
  if (/^(?:\d{9}|\d{14})$/.test(query) && !query.startsWith(siren))
    throw invalid();
  const requested = /^\d{14}$/.test(query);
  const establishment =
    requested && siege?.siret !== query
      ? row.matching_etablissements?.find((s) => s.siret === query)
      : siege;
  if (requested && !establishment) throw invalid();
  if (
    [siege, establishment].some((s) => s?.siret && !s.siret.startsWith(siren))
  )
    throw invalid();

  // A restricted name must not be reconstructed from a second field.
  const restricted =
    row.statut_diffusion === "P" ||
    [row.nom_complet, row.nom_raison_sociale].some(
      (v) => v && protectedFields.test(v),
    );
  const name = restricted
    ? protectedCompanyName
    : (tidy(row.nom_complet) ?? tidy(row.nom_raison_sociale));
  if (!name) return;
  const leaders = restricted
    ? []
    : (row.dirigeants ?? []).flatMap((d) => {
        if (
          [d.prenoms, d.nom, d.denomination, d.qualite].some(
            (v) => v && protectedFields.test(v),
          )
        )
          return [];
        const person =
          tidy(d.denomination) ??
          [tidy(d.prenoms), tidy(d.nom)].filter(Boolean).join(" ");
        return person
          ? [[person, tidy(d.qualite)].filter(Boolean).join(" · ")]
          : [];
      });
  const finances = Object.entries(row.finances ?? {})
    .flatMap(([year, f]) =>
      f?.ca == null && f?.resultat_net == null
        ? []
        : [
            {
              year,
              revenue: f?.ca ?? undefined,
              profit: f?.resultat_net ?? undefined,
            },
          ],
    )
    .sort((a, b) => b.year.localeCompare(a.year));
  const code = tidy(row.nature_juridique);
  const state = tidy(row.etat_administratif);
  return {
    siren,
    name,
    siret: establishment?.siret ?? undefined,
    address: restricted ? "" : (publicAddress(establishment) ?? ""),
    headOffice: restricted ? undefined : publicAddress(siege),
    legalForm:
      code && Object.hasOwn(legalForms, code)
        ? legalForms[code] + " (" + code + ")"
        : code,
    activity: tidy(row.activite_principale),
    status: state === "A" ? "Active" : state === "C" ? "Cessée" : state,
    leaders: [...new Set(leaders)],
    finances: finances.length ? finances : undefined,
    url: "https://annuaire-entreprises.data.gouv.fr/entreprise/" + siren,
    retrievedAt,
    sourceToken: randomUUID(),
  };
}

type Entry = {
  userId: string;
  sessionId: string;
  workspaceId: string;
  company: CompanyHit;
  expires: number;
  size: number;
};
const cache = new Map<string, Entry>();
let bytes = 0;
const lifetime = 30 * 60_000;
function forget(token: string) {
  const old = cache.get(token);
  if (!old) return;
  bytes -= old.size;
  cache.delete(token);
}
function remember(result: CompanyHit) {
  const { userId, workspaceId, sessionId } = currentAccess();
  const size = Buffer.byteLength(JSON.stringify(result));
  for (const [key, item] of cache) {
    if (
      cache.size < 500 &&
      bytes + size <= 12 * 1024 * 1024 &&
      item.expires > Date.now()
    )
      break;
    forget(key);
  }
  cache.set(result.sourceToken, {
    userId,
    workspaceId,
    sessionId,
    expires: Date.now() + lifetime,
    size,
    company: structuredClone(result),
  });
  bytes += size;
  setTimeout(forget, lifetime, result.sourceToken).unref();
}

export function resolveCompanyHit(
  siren: string,
  sourceToken: string,
): CompanyHit {
  const { userId, workspaceId, sessionId } = currentAccess(true);
  const entry = cache.get(sourceToken);
  if (
    !entry ||
    entry.expires <= Date.now() ||
    entry.company.siren !== siren ||
    entry.userId !== userId ||
    entry.workspaceId !== workspaceId ||
    entry.sessionId !== sessionId
  )
    throw fail(
      409,
      "La fiche de l’entreprise a expiré ou ne correspond pas à cette session. Recherchez-la à nouveau.",
    );
  return structuredClone(entry.company);
}

// Respect the public endpoint's IP quota across this process. Do not retry
// queries or keep a copy of the user's terms in the rate limiter.
const starts: number[] = [];
let pausedUntil = 0;
function quota() {
  const seconds = Math.max(1, Math.ceil((pausedUntil - Date.now()) / 1000));
  return Object.assign(
    fail(
      429,
      "Limite de recherches atteinte. Réessayez dans " + seconds + " s.",
    ),
    { retryAfter: seconds },
  );
}
function beforeRequest() {
  const now = Date.now();
  while (starts.length && starts[0] <= now - 1000) starts.shift();
  if (now < pausedUntil || starts.length >= 7) throw quota();
  starts.push(now);
}

async function retrieve(url: URL): Promise<unknown> {
  const signal = AbortSignal.timeout(15000);
  let response: Response;
  try {
    response = await fetch(url, {
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "Peritumia (recherche d'entreprises)",
      },
    });
  } catch {
    currentAccess();
    throw signal.aborted
      ? fail(504, "L’Annuaire des Entreprises n’a pas répondu à temps.")
      : fail(
          502,
          "Impossible de joindre l’Annuaire des Entreprises. Réessayez ultérieurement.",
        );
  }
  const limit = 4 * 1024 * 1024;
  try {
    currentAccess();
    if (response.status === 429) {
      const value = response.headers.get("retry-after") ?? "";
      const delay = /^\d+$/.test(value)
        ? Number(value) * 1000
        : Date.parse(value) - Date.now();
      pausedUntil = Math.max(
        pausedUntil,
        Date.now() + (Number.isFinite(delay) && delay > 0 ? delay : 1000),
      );
      throw quota();
    }
    if (response.status === 400)
      throw fail(
        400,
        "Le service a refusé la recherche. Vérifiez le nom ou le numéro saisi.",
      );
    if (response.status !== 200)
      throw fail(
        502,
        "L’Annuaire des Entreprises est indisponible. Réessayez ultérieurement.",
      );
    if (Number(response.headers.get("content-length")) > limit)
      throw fail(
        502,
        "La liste reçue est trop volumineuse. Précisez votre recherche.",
      );
  } catch (e) {
    void response.body?.cancel().catch(() => {});
    throw e;
  }
  try {
    return await limitedResponse(response, limit).json();
  } catch (e) {
    currentAccess();
    if (signal.aborted)
      throw fail(504, "L’Annuaire des Entreprises n’a pas répondu à temps.");
    if (e instanceof UpstreamResponseTooLarge)
      throw fail(
        502,
        "La liste reçue est trop volumineuse. Précisez votre recherche.",
      );
    throw invalid();
  }
}

export async function searchCompanies(input: unknown): Promise<CompanyResults> {
  currentAccess();
  const parsed = companyQuerySchema.safeParse(input);
  if (!parsed.success)
    throw fail(
      400,
      "Indiquez un nom, un SIREN ou un SIRET et une page valide.",
    );
  const { query, page } = parsed.data;
  const include =
    "siege,dirigeants,finances" +
    (/^\d{14}$/.test(query) ? ",matching_etablissements" : "");
  const url = new URL("https://recherche-entreprises.api.gouv.fr/search");
  url.search = new URLSearchParams({
    q: query,
    page: String(page),
    per_page: String(companyPageSize),
    minimal: "true",
    include,
  }).toString();
  beforeRequest();
  const payload = await retrieve(url);
  currentAccess();
  const parsedResponse = responseSchema.safeParse(payload);
  if (!parsedResponse.success) throw invalid();
  const data = parsedResponse.data;
  if (
    data.page !== page ||
    data.per_page !== companyPageSize ||
    new Set(data.results.map((c) => c.siren)).size !== data.results.length
  )
    throw invalid();
  const now = new Date().toISOString();
  const results = data.results
    .map((row) => mapCompany(row, query, now))
    .filter((v): v is CompanyHit => !!v);
  for (const item of results) remember(item);
  return {
    results,
    page,
    pageSize: companyPageSize,
    total: data.total_results,
    hasMore:
      page < data.total_pages && page * companyPageSize < data.total_results,
  };
}

export const companySearchApi = Router();
companySearchApi.post("/search", async (req, res) => {
  try {
    res.json(await searchCompanies(req.body));
  } catch (error) {
    if (error instanceof Error && "retryAfter" in error)
      res.set("Retry-After", String(error.retryAfter));
    throw error;
  }
});
