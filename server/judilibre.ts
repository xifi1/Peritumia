import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import { currentAccess, requireAdmin } from "./access";
import {
  credentialRevision,
  readJudilibreCredential,
  writeJudilibreCredential,
} from "./credentials";
import { limitedResponse, UpstreamResponseTooLarge } from "./response-limits";
import { rememberJudilibreDecision } from "./judilibre-sources";
import {
  judilibreChambers,
  judilibreIdSchema,
  judilibreJurisdictions,
  judilibrePageSizeMax,
  judilibreQuerySchema,
  judilibreResultLimit,
  judilibreSolutions,
  type JudilibreDecision,
  type JudilibreEnvironment,
  type JudilibreHit,
  type JudilibreQuery,
  type JudilibreResults,
  type JudilibreSettings,
  type JudilibreStatus,
} from "../shared/judilibre";

const destinations = {
  sandbox: {
    api: "https://sandbox-api.piste.gouv.fr/cassation/judilibre/v1.0/",
    oauth: "https://sandbox-oauth.piste.gouv.fr/api/oauth/token",
  },
  production: {
    api: "https://api.piste.gouv.fr/cassation/judilibre/v1.0/",
    oauth: "https://oauth.piste.gouv.fr/api/oauth/token",
  },
} as const;

const environment = z.enum(["sandbox", "production"]);
const secret = z
  .string()
  .min(1)
  .max(2048)
  .regex(/^[!-~]+$/);
const settings = z.discriminatedUnion("mode", [
  z.strictObject({ environment, mode: z.literal("key"), keyId: secret }),
  z.strictObject({
    environment,
    mode: z.literal("oauth"),
    clientId: secret,
    clientSecret: secret,
  }),
]);

const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const invalid = () =>
  fail(
    "La réponse de Judilibre est incomplète ou illisible. Relancez la demande.",
    502,
  );

export function judilibreRevision() {
  return credentialRevision("judilibre");
}
export function judilibreStatus(): JudilibreStatus {
  const config = readJudilibreCredential();
  return {
    configured: !!config,
    environment: config?.environment ?? "sandbox",
    mode: config?.mode ?? "key",
  };
}

function check(revision: string | undefined) {
  if (judilibreRevision() !== revision)
    throw fail(
      "Les paramètres Judilibre ont changé. Relancez votre demande.",
      409,
    );
}

// A PISTE bearer token stays in this process only, scoped to the exact sealed
// credential. Replacing even an identical key invalidates the previous revision.
const tokens = new Map<
  string,
  { revision: string; value: string; expires: number }
>();
function configure(value?: JudilibreSettings) {
  const { workspaceId } = requireAdmin();
  writeJudilibreCredential(value);
  tokens.delete(workspaceId);
  return judilibreStatus();
}

function responseError(
  status: number,
  kind: "oauth" | "decision" | "search" | "taxonomy",
) {
  if (status === 429)
    return fail("Le quota PISTE est atteint. Réessayez plus tard.", 429);
  if (
    status === 401 ||
    status === 403 ||
    status === 423 ||
    (kind === "oauth" && status === 400)
  )
    return fail(
      "Accès PISTE refusé. Vérifiez l’environnement, les identifiants et l’abonnement à Judilibre.",
      502,
    );
  if (status === 404 && kind === "decision")
    return fail(
      "Cette décision est introuvable dans cet environnement Judilibre.",
      404,
    );
  if (status === 400 || status === 416)
    return fail(
      "Judilibre a refusé la requête. Vérifiez les critères et la page demandée.",
    );
  return fail("Judilibre est indisponible. Réessayez ultérieurement.", 502);
}

// Never return an upstream error body, a token, a request URL or a transport
// exception to the browser. Check session and revision after every network hop.
async function request(
  kind: "oauth" | "decision" | "search" | "taxonomy",
  url: URL,
  init: RequestInit,
  revision: string,
): Promise<unknown> {
  const limit =
    kind === "oauth"
      ? 64 * 1024
      : kind === "taxonomy"
        ? 128 * 1024
        : 4 * 1024 * 1024;
  const signal = AbortSignal.timeout(kind === "oauth" ? 10_000 : 20_000);
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal,
      redirect: "error",
      cache: "no-store",
      credentials: "omit",
    });
  } catch {
    check(revision);
    if (signal.aborted)
      throw fail("PISTE n’a pas répondu dans le délai prévu.", 504);
    throw fail(
      "Impossible de joindre PISTE. Vérifiez la connexion et réessayez.",
      502,
    );
  }
  try {
    check(revision);
    if (response.status !== 200) {
      if (response.status === 401) tokens.delete(currentAccess().workspaceId);
      throw responseError(response.status, kind);
    }
    if (Number(response.headers.get("content-length")) > limit)
      throw fail("La réponse de Judilibre dépasse la taille autorisée.", 502);
  } catch (error) {
    void response.body?.cancel().catch(() => {});
    throw error;
  }
  let payload: unknown;
  try {
    payload = await limitedResponse(response, limit).json();
  } catch (error) {
    check(revision);
    if (signal.aborted)
      throw fail("PISTE n’a pas répondu dans le délai prévu.", 504);
    if (error instanceof UpstreamResponseTooLarge)
      throw fail("La réponse de Judilibre dépasse la taille autorisée.", 502);
    throw invalid();
  }
  check(revision);
  return payload;
}

const bearerSchema = z.object({
  access_token: z
    .string()
    .min(1)
    .max(16384)
    .regex(/^[a-zA-Z0-9._~+\/-]+=*$/),
  token_type: z.string().regex(/^bearer$/i),
  expires_in: z.union([z.number(), z.string().regex(/^\d+$/)]).optional(),
});

async function authorization(
  config: JudilibreSettings,
  revision: string,
): Promise<Record<string, string>> {
  if (config.mode === "key") return { KeyId: config.keyId };
  const { workspaceId } = currentAccess();
  const cached = tokens.get(workspaceId);
  if (cached?.revision === revision && cached.expires > Date.now())
    return { Authorization: "Bearer " + cached.value };
  tokens.delete(workspaceId);
  const started = Date.now();
  const response = await request(
    "oauth",
    new URL(destinations[config.environment].oauth),
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: config.clientId,
        client_secret: config.clientSecret,
        scope: "openid",
      }),
    },
    revision,
  );
  check(revision);
  const parsed = bearerSchema.safeParse(response);
  if (!parsed.success)
    throw fail("PISTE n’a pas fourni de jeton OAuth valide.", 502);
  const { access_token: value, expires_in: ttl } = parsed.data;
  const expires = started + (Math.min(Number(ttl ?? 0), 3600) - 30) * 1000;
  if (expires > Date.now()) {
    tokens.set(workspaceId, { revision, value, expires });
    setTimeout(
      (workspace: string, deadline: number) => {
        if (tokens.get(workspace)?.expires === deadline)
          tokens.delete(workspace);
      },
      expires - Date.now(),
      workspaceId,
      expires,
    ).unref();
  }
  return { Authorization: "Bearer " + value };
}

async function remote(
  path: "search" | "decision" | "taxonomy",
  params: URLSearchParams,
) {
  const config = readJudilibreCredential();
  const revision = judilibreRevision();
  if (!config || !revision)
    throw fail(
      "Configurez Judilibre dans les paramètres de cet espace avant la recherche.",
      409,
    );
  const auth = await authorization(config, revision);
  check(revision);
  const url = new URL(path, destinations[config.environment].api);
  url.search = params.toString();
  const data = await request(
    path,
    url,
    { method: "GET", headers: { Accept: "application/json", ...auth } },
    revision,
  );
  check(revision);
  return { data, environment: config.environment, revision };
}

const optionalLabel = z.string().max(512).nullish();
const record = z.object({
  id: judilibreIdSchema,
  decision_date: z.iso.date(),
  number: optionalLabel,
  numbers: z.array(z.string().max(512).nullable()).max(500).nullish(),
  ecli: optionalLabel,
  chamber: optionalLabel,
  solution: optionalLabel,
  jurisdiction: optionalLabel,
  location: optionalLabel,
  summary: z.string().nullish(),
  highlights: z.record(z.string(), z.array(z.string())).nullish(),
});
const searchResponse = z.object({
  page: z.number().int().nonnegative(),
  page_size: z.number().int().min(1).max(judilibrePageSizeMax),
  total: z.number().int().nonnegative(),
  results: z.array(record).max(judilibrePageSizeMax),
  next_page: z.string().nullable().optional(),
});
const decisionResponse = record.extend({
  text: z
    .string()
    .min(1)
    .refine((t) => !!t.trim() && !t.includes("\x00")),
});
const tidy = (value?: string | null) =>
  value
    ?.replace(/<\/?em>/gi, "")
    .replace(/\s+/g, " ")
    .trim() || undefined;
function label(
  value: string | null | undefined,
  labels: Record<string, string>,
) {
  const key = tidy(value);
  return key && Object.hasOwn(labels, key) ? labels[key] : key;
}
function asHit(
  data: z.infer<typeof record>,
  environment: JudilibreEnvironment,
): JudilibreHit {
  const id = data.id;
  const date = data.decision_date;
  const number = Array.from(
    new Set([data.number, ...(data.numbers ?? [])].map(tidy).filter(Boolean)),
  )
    .join(", ")
    .slice(0, 512);
  const ecli = tidy(data.ecli);
  const chamber = label(data.chamber, judilibreChambers);
  const jurisdiction = label(data.jurisdiction, judilibreJurisdictions);
  const solution = label(data.solution, judilibreSolutions);
  const court = [jurisdiction, tidy(data.location)].filter(Boolean).join(" ");
  const title = [
    court || "Décision",
    chamber,
    date.split("-").reverse().join("/"),
    number ? "n° " + number : ecli,
  ]
    .filter(Boolean)
    .join(", ");
  const snippet = tidy(
    data.highlights?.text?.[0] ??
      Object.values(data.highlights ?? {})[0]?.[0] ??
      data.summary,
  )?.slice(0, 800);
  return {
    id,
    title,
    environment,
    date,
    number,
    ecli,
    chamber,
    jurisdiction,
    solution,
    snippet,
    url: "https://www.courdecassation.fr/decision/" + id,
  };
}

export async function searchJudilibre(
  input: JudilibreQuery,
): Promise<JudilibreResults> {
  currentAccess();
  const parsed = judilibreQuerySchema.safeParse(input);
  if (!parsed.success)
    throw fail(
      "Vérifiez les mots-clés, les filtres, les dates et la pagination de votre recherche Judilibre.",
    );
  const query = parsed.data;
  const page = query.page ?? 0,
    pageSize = query.pageSize ?? 10;
  const params = new URLSearchParams({
    query: query.query,
    page: String(page),
    page_size: String(pageSize),
    resolve_references: "true",
    jurisdiction: query.jurisdiction ?? "cc",
  });
  for (const key of ["chamber", "solution", "sort", "order"] as const)
    if (query[key]) params.set(key, query[key]);
  if (query.dateStart) params.set("date_start", query.dateStart);
  if (query.dateEnd) params.set("date_end", query.dateEnd);
  const connection = await remote("search", params);
  check(connection.revision);
  const response = searchResponse.safeParse(connection.data);
  if (!response.success) throw invalid();
  const data = response.data;
  if (
    data.page !== page ||
    data.page_size !== pageSize ||
    data.results.length > pageSize ||
    new Set(data.results.map((item) => item.id)).size !== data.results.length
  )
    throw invalid();
  const results = data.results.map((row) => asHit(row, connection.environment));
  const hasMore =
    results.length > 0 &&
    data.next_page !== null &&
    (page + 1) * pageSize < data.total &&
    (page + 2) * pageSize <= judilibreResultLimit;
  return { results, page, pageSize, total: data.total, hasMore };
}

export async function getJudilibre(id: string): Promise<JudilibreDecision> {
  currentAccess();
  const parsed = judilibreIdSchema.safeParse(id);
  if (!parsed.success) throw fail("Identifiant Judilibre invalide.");
  const connection = await remote(
    "decision",
    new URLSearchParams({ id: parsed.data, resolve_references: "true" }),
  );
  check(connection.revision);
  const response = decisionResponse.safeParse(connection.data);
  if (!response.success || response.data.id !== parsed.data) throw invalid();
  if (response.data.text.length > 1_000_000)
    throw fail(
      "Cette décision dépasse la limite d’un million de caractères. Consultez la source officielle.",
      502,
    );
  return {
    ...asHit(response.data, connection.environment),
    text: response.data.text.replace(/\r\n?/g, "\n"),
  };
}

export const judilibreApi = Router();
judilibreApi.use((_req, res, next) => {
  currentAccess();
  res.set("Cache-Control", "private, no-store");
  next();
});
judilibreApi.get("/status", (_req, res) => res.json(judilibreStatus()));
judilibreApi.post("/settings", (req, res) => {
  requireAdmin();
  const parsed = settings.safeParse(req.body);
  if (!parsed.success)
    throw fail(
      "Vérifiez l’environnement et les identifiants PISTE. Utilisez les champs du mode d’accès choisi, sans espaces.",
    );
  res.json(configure(parsed.data));
});
judilibreApi.delete("/settings", (_req, res) => res.json(configure()));
judilibreApi.post("/test", async (_req, res) => {
  requireAdmin();
  const connection = await remote(
    "taxonomy",
    new URLSearchParams({ id: "jurisdiction", key: "cc" }),
  );
  requireAdmin();
  check(connection.revision);
  if (
    !z
      .object({ result: z.object({ value: z.string().min(1) }) })
      .safeParse(connection.data).success
  )
    throw invalid();
  res.json({ ok: true });
});
judilibreApi.post("/search", async (req, res) => {
  const revision = judilibreRevision();
  const results = await searchJudilibre(req.body);
  check(revision);
  res.json(results);
});
judilibreApi.get("/decisions/:id", async (req, res) => {
  const revision = judilibreRevision();
  const decision = await getJudilibre(req.params.id);
  check(revision);
  res.json({
    ...decision,
    sourceToken: rememberJudilibreDecision(decision, revision),
  });
});
