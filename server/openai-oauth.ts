import {
  createHash,
  createPublicKey,
  randomBytes,
  randomUUID,
} from "node:crypto";
import express from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { currentAccess, runWithAccess, type Access } from "./access";
import {
  personalCredentialForRotation,
  readPersonalCredential,
  writePersonalCredential,
} from "./credentials";
import { allowedOrigins, serverMode } from "./runtime";
import { db } from "./store";
import { limitedResponse } from "./response-limits";

const issuer = "https://auth.openai.com";
const resource = "https://api.openai.com/v1";
const planScope = "chatgpt.tokens.use.direct";
const scopes =
  "openid profile email offline_access resource.invoke " + planScope;
const credential = "openai-oauth";
const callbackPath = "/auth/callback";
const attemptTtl = 10 * 60_000;
const unavailable =
  "La connexion au forfait ChatGPT est disponible sur une installation locale de Peritumia.";
const reauthorize =
  "Reconnectez votre compte ChatGPT pour autoriser l’utilisation de votre forfait.";
const noPlan =
  "L’utilisation du forfait ChatGPT n’a pas été autorisée. Reconnectez le compte et accordez cette permission.";
const expired =
  "La demande de connexion a expiré. Recommencez depuis Peritumia.";
class OAuthError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
const random = () => randomBytes(32).toString("base64url");
type Tokens = {
  access: string;
  refresh: string;
  expiresAt: number;
  scope: string;
};
type Account = {
  clientId: string;
  subject: string;
  email?: string;
  binding: string;
  tokens?: Tokens;
  // An identity-only grant can still include a renewable session to revoke.
  disabledRefresh?: string;
  error?: string;
};
type Attempt = {
  access: Access;
  state: string;
  browser: string;
  nonce: string;
  verifier: string;
  origin: string;
  redirectUri: string;
  expiresAt: number;
  existing?: Pick<Account, "clientId" | "subject">;
  used?: boolean;
  error?: string;
};
const attempts = new Map<string, Attempt>();
function owner(access = currentAccess()) {
  return JSON.stringify([access.userId, access.workspaceId]);
}
function account() {
  return readPersonalCredential<Account>(credential);
}
function save(value?: Account) {
  writePersonalCredential(credential, value);
}

function hostId() {
  db.exec(
    "CREATE TABLE IF NOT EXISTS openai_oauth_host (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)",
  );
  db.prepare("INSERT OR IGNORE INTO openai_oauth_host VALUES(1,?)").run(
    "urn:uuid:" + randomUUID(),
  );
  return String(
    db.prepare("SELECT value FROM openai_oauth_host WHERE id=1").get()!.value,
  );
}

export function openaiOAuthStatus() {
  const access = currentAccess(),
    a = account(),
    attempt = attempts.get(owner(access));
  const pending = !!attempt && !attempt.error && attempt.expiresAt > Date.now();
  return {
    available: !serverMode,
    ...(serverMode ? { unavailableReason: unavailable } : {}),
    connected: !serverMode && !!a?.tokens,
    registered: !!a,
    accountId: !serverMode && a?.tokens ? a.binding : undefined,
    email: a?.email,
    error: attempt?.error || (attempt && !pending ? expired : a?.error),
    pending,
  };
}
export function openaiOAuthAccountId() {
  const a = account();
  return !serverMode && a?.tokens ? a.binding : undefined;
}
function makeAttempt(origin: string) {
  if (serverMode || !allowedOrigins.has(origin))
    throw new OAuthError(unavailable, 403);
  const access = currentAccess(true);
  for (const [k, item] of attempts)
    if (item.expiresAt + attemptTtl < Date.now()) attempts.delete(k);
  const redirect = new URL(callbackPath, origin);
  redirect.hostname = "127.0.0.1";
  const a = account();
  const attempt: Attempt = {
    access,
    state: random(),
    browser: random(),
    nonce: random(),
    verifier: random(),
    origin,
    redirectUri: redirect.href,
    expiresAt: Date.now() + attemptTtl,
    // Keep only the identity needed to validate a returning registration.
    existing: a && {
      clientId: a.clientId,
      subject: a.subject,
    },
  };
  const url = new URL("/api/accounts/authorize", issuer);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: a?.clientId ?? "dynamic_agent_client",
    ...(a ? {} : { agent_name_hint: "Peritumia" }),
    ...(a?.error === noPlan ? { prompt: "consent" } : {}),
    ext_agent_host_id: hostId(),
    scope: scopes,
    resource,
    redirect_uri: redirect.href,
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256")
      .update(attempt.verifier)
      .digest("base64url"),
  }).toString();
  attempts.set(owner(access), attempt);
  return { attempt, url: url.href };
}

const secret = z.string().min(1).max(64_000);
const responseSchema = z.object({
  access_token: secret,
  refresh_token: secret.optional(),
  id_token: secret.optional(),
  token_type: z.string().regex(/^Bearer$/i),
  expires_in: z.number().int().positive(),
  scope: z.string().optional(),
});
class TokenError extends OAuthError {
  constructor(readonly code?: string) {
    super(
      "OpenAI n’a pas renouvelé ou délivré l’autorisation. Réessayez la connexion.",
      502,
    );
  }
}
async function requestTokens(params: Record<string, string>) {
  let res: Response;
  try {
    res = await fetch(issuer + "/api/accounts/oauth/token", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
      body: new URLSearchParams({ ...params, resource }),
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new OAuthError(
      "Le service de connexion OpenAI est inaccessible. Réessayez.",
      502,
    );
  }
  const body = await limitedResponse(res, 256 * 1024)
    .json()
    .catch(() => undefined);
  if (!res.ok)
    throw new TokenError(
      typeof body?.error === "string" ? body.error : body?.error?.code,
    );
  const result = responseSchema.safeParse(body);
  if (!result.success) throw new TokenError();
  return result.data;
}
async function identity(
  idToken: string | undefined,
  a: Attempt,
  clientId: string,
) {
  try {
    if (!idToken) throw new Error();
    const header = jwt.decode(idToken, { complete: true })?.header;
    if (
      header?.alg !== "RS256" ||
      typeof header.kid !== "string" ||
      !header.kid
    )
      throw new Error();
    const res = await fetch(issuer + "/.well-known/jwks.json", {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error();
    }
    const { keys } = await limitedResponse(res, 256 * 1024).json();
    const key = keys.find(
      (k: JsonWebKey & { kid?: string }) =>
        k.kid === header.kid && k.kty === "RSA" && (!k.use || k.use === "sig"),
    );
    const claims = jwt.verify(
      idToken,
      createPublicKey({ format: "jwk", key }),
      {
        algorithms: ["RS256"],
        issuer,
        audience: clientId,
        nonce: a.nonce,
      },
    );
    if (
      typeof claims === "string" ||
      typeof claims.exp !== "number" ||
      typeof claims.iat !== "number" ||
      claims.iat > Date.now() / 1000 + 5 ||
      typeof claims.sub !== "string" ||
      !claims.sub.trim() ||
      (a.existing && a.existing.subject !== claims.sub) ||
      (claims.azp !== undefined && claims.azp !== clientId) ||
      (Array.isArray(claims.aud) &&
        claims.aud.length > 1 &&
        claims.azp !== clientId)
    )
      throw new Error();
    return {
      subject: claims.sub,
      email: typeof claims.email === "string" ? claims.email : undefined,
    };
  } catch {
    throw new OAuthError(
      "L’identité du compte ChatGPT n’a pas pu être vérifiée.",
    );
  }
}
function usableTokens(
  response: z.infer<typeof responseSchema>,
  previous?: Tokens,
): Tokens {
  const scope = response.scope ?? previous?.scope ?? "";
  if (!scope.split(/\s+/).includes(planScope)) throw new OAuthError(noPlan);
  const refresh = response.refresh_token ?? previous?.refresh;
  if (!refresh) throw new OAuthError(reauthorize);
  return {
    access: response.access_token,
    refresh,
    scope,
    expiresAt: Date.now() + response.expires_in * 1000,
  };
}
function active(a: Attempt) {
  currentAccess(true);
  if (a.expiresAt <= Date.now() || attempts.get(owner(a.access)) !== a)
    throw new OAuthError(expired);
}
async function exchange(a: Attempt, params: URLSearchParams) {
  active(a);
  if (params.has("error"))
    throw new OAuthError("La connexion a été refusée ou annulée dans ChatGPT.");
  const code = params.get("code"),
    clientId = params.get("client_id") ?? a.existing?.clientId;
  if (
    !code ||
    code.length > 8192 ||
    !clientId ||
    !/^[\w.-]{1,256}$/.test(clientId) ||
    clientId === "dynamic_agent_client" ||
    (a.existing && a.existing.clientId !== clientId)
  )
    throw new OAuthError(
      "La réponse de connexion OpenAI est incomplète ou invalide.",
    );
  const tokens = await requestTokens({
    grant_type: "authorization_code",
    code,
    client_id: clientId,
    code_verifier: a.verifier,
    redirect_uri: a.redirectUri,
  });
  const verified = await identity(tokens.id_token, a, clientId);
  active(a);
  const record: Account = { clientId, ...verified, binding: randomUUID() };
  try {
    record.tokens = usableTokens(tokens);
  } catch (err) {
    // The verified registration's latest grant governs its plan permission.
    save({
      ...record,
      disabledRefresh: tokens.refresh_token,
      error: err instanceof OAuthError ? err.message : reauthorize,
    });
    throw err;
  }
  save(record);
}

const refreshes = new Map<string, Promise<Tokens>>();
const terminal = new Set([
  "invalid_grant",
  "invalid_refresh_token",
  "token_expired",
  "refresh_token_expired",
  "refresh_token_invalidated",
  "refresh_token_reused",
]);
export async function getOpenaiOAuthToken(
  expectedAccountId: string,
): Promise<string> {
  const access = currentAccess(true),
    snapshot = personalCredentialForRotation<Account>(credential),
    a = snapshot?.value;
  if (serverMode || !snapshot || !a?.tokens || a.binding !== expectedAccountId)
    throw new OAuthError(reauthorize, 409);
  if (a.tokens.expiresAt > Date.now() + 60_000) return a.tokens.access;
  const key = owner(access) + a.binding;
  let operation = refreshes.get(key);
  if (!operation) {
    operation = requestTokens({
      grant_type: "refresh_token",
      client_id: a.clientId,
      refresh_token: a.tokens.refresh,
    })
      .then((reply) => {
        let next: Tokens;
        try {
          next = usableTokens(reply, a.tokens);
        } catch (err) {
          snapshot.replace({
            ...a,
            tokens: undefined,
            disabledRefresh: reply.refresh_token ?? a.tokens?.refresh,
            error: noPlan,
          });
          throw err;
        }
        snapshot.replace({ ...a, tokens: next });
        return next;
      })
      .catch((err) => {
        if (err instanceof TokenError && terminal.has(err.code ?? "")) {
          snapshot.replace({ ...a, tokens: undefined, error: reauthorize });
          throw new OAuthError(reauthorize, 409);
        }
        throw err;
      })
      .finally(() => refreshes.delete(key));
    refreshes.set(key, operation);
  }
  try {
    await operation;
  } finally {
    currentAccess(true);
  }
  const latest = account();
  if (!latest?.tokens || latest.binding !== expectedAccountId)
    throw new OAuthError(reauthorize, 409);
  return latest.tokens.access;
}

async function revoke(clientId: string, token: string) {
  // Resolve only the provider-advertised HTTPS endpoint on the trusted issuer.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const options = {
        redirect: "error" as const,
        signal: AbortSignal.timeout(5000),
      };
      const doc = await fetch(
        issuer + "/.well-known/openid-configuration",
        options,
      );
      if (!doc.ok) {
        await doc.body?.cancel();
        throw new Error();
      }
      const discovery = await limitedResponse(doc, 256 * 1024).json();
      const endpoint = new URL(discovery.revocation_endpoint);
      if (
        discovery.issuer !== issuer ||
        endpoint.origin !== issuer ||
        endpoint.username ||
        endpoint.password
      )
        return false;
      const res = await fetch(endpoint, {
        ...options,
        method: "POST",
        body: new URLSearchParams({
          token,
          token_type_hint: "refresh_token",
          client_id: clientId,
        }),
      });
      await res.body?.cancel();
      if (res.status < 500) return res.status === 200;
    } catch {
      /* Retry once while the refresh token is still in memory. */
    }
    if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return false;
}
async function disconnect() {
  const access = currentAccess(true),
    a = account();
  attempts.delete(owner(access));
  save();
  if (!a) return true;
  if (!a.tokens)
    return a.disabledRefresh ? revoke(a.clientId, a.disabledRefresh) : true;
  const refreshed = await refreshes
    .get(owner(access) + a.binding)
    ?.catch(() => undefined);
  return revoke(a.clientId, refreshed?.refresh ?? a.tokens.refresh);
}

const cookieName = (a: Attempt) => "pt_openai_" + a.state.slice(0, 16);
const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: callbackPath,
};
export const openaiOAuthApi = express.Router();
openaiOAuthApi.get("/", (_req, res) => res.json(openaiOAuthStatus()));
openaiOAuthApi.post("/start", (req, res) => {
  const origin = req.get("origin") || `${req.protocol}://${req.get("host")}`;
  const { url, attempt } = makeAttempt(origin);
  res.cookie(cookieName(attempt), attempt.browser, {
    ...cookieOptions,
    maxAge: attemptTtl,
  });
  res.json({ url });
});
openaiOAuthApi.delete("/", async (_req, res) =>
  res.json({ revoked: await disconnect() }),
);

export async function openaiOAuthCallback(
  req: express.Request,
  res: express.Response,
) {
  res.set({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy":
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  });
  const params = new URL(req.originalUrl, "http://127.0.0.1").searchParams;
  const a = [...attempts.values()].find(
    (item) => item.state === params.get("state"),
  );
  const message = (text: string, status = 400) =>
    res
      .status(status)
      .type("text/plain")
      .send(text + " Vous pouvez fermer cet onglet et revenir à Peritumia.");
  if (!a || a.used || a.expiresAt <= Date.now()) return message(expired);
  const host = req.get("host");
  if (host !== new URL(a.origin).host) {
    // Registration requires 127.0.0.1. Return to the originating localhost cookie jar.
    if (host !== new URL(a.redirectUri).host)
      return message("Adresse de retour invalide.");
    return res.redirect(
      303,
      new URL(callbackPath + "?" + params, a.origin).href,
    );
  }
  if (
    !(req.headers.cookie ?? "")
      .split(/;\s*/)
      .includes(cookieName(a) + "=" + a.browser)
  )
    return message(
      "Ouvrez la connexion dans le navigateur où votre session Peritumia est active.",
    );
  a.used = true;
  res.clearCookie(cookieName(a), cookieOptions);
  try {
    await runWithAccess(a.access, () => exchange(a, params));
    if (attempts.get(owner(a.access)) === a) attempts.delete(owner(a.access));
    return message("Votre compte ChatGPT est connecté.", 200);
  } catch (err) {
    a.error =
      err instanceof OAuthError
        ? err.message
        : "La connexion a échoué. Vérifiez votre session Peritumia et réessayez.";
    return message(a.error);
  }
}
