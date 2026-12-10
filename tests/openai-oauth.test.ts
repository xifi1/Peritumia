import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import jwt from "jsonwebtoken";
import { runWithAccess, type Access } from "../server/access";

test("OAuth ChatGPT local lie le navigateur et la session, vérifie les autorisations et renouvelle le quota personnel", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-oauth-"));
  const app = express(),
    server = createServer(app);
  t.after(() => {
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await new Promise<void>((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const port = (server.address() as AddressInfo).port;
  const origin = "http://127.0.0.1:" + port,
    localhost = "http://localhost:" + port;
  process.env.DATA_DIR = dir;
  process.env.PORT = String(port);
  const oauth = await import("../server/openai-oauth");
  const { db } = await import("../server/store");
  t.after(() => db.close());
  let valid = true;
  const identity: Access = {
    userId: "member",
    workspaceId: "team",
    role: "editor",
    sessionId: "session",
    validate: () => valid,
  };
  app.get("/auth/callback", oauth.openaiOAuthCallback);
  app.use(
    "/api/openai/oauth",
    (_req, _res, next) => runWithAccess(identity, next),
    oauth.openaiOAuthApi,
  );
  const realFetch = globalThis.fetch;
  const api = (path: string, method: string, headers: HeadersInit = {}) =>
    realFetch(origin + "/api/openai/oauth" + path, { method, headers });
  const start = async (browserOrigin = origin) => {
    const reply = await api("/start", "POST", { origin: browserOrigin });
    assert.equal(reply.status, 200);
    const cookie = reply.headers.get("set-cookie")!;
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    const { url } = await reply.json();
    return { params: new URL(url).searchParams, cookie: cookie.split(";")[0] };
  };
  const kid = "fixture-rsa",
    client = "oaiapp_fixture";
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const scope =
    "openid chatgpt.tokens.use.direct offline_access resource.invoke";
  let login = await start(),
    grantScope = scope,
    invalidNonce = false,
    refreshFailure = false;
  let exchanged = 0,
    refreshed = 0,
    expiresIn = 30;
  const revoked: string[] = [];
  let pauseRefresh = false;
  let releaseRefresh: (() => void) | undefined;
  const hostId = login.params.get("ext_agent_host_id");
  assert.match(hostId!, /^urn:uuid:/);
  assert.equal(login.params.get("client_id"), "dynamic_agent_client");
  assert.equal(login.params.get("agent_name_hint"), "Peritumia");
  assert.equal(login.params.get("redirect_uri"), origin + "/auth/callback");
  assert.equal(login.params.get("code_challenge_method"), "S256");
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string | URL, init?: RequestInit) => {
      const url = new URL(input);
      assert.equal(url.origin, "https://auth.openai.com");
      if (url.pathname === "/.well-known/jwks.json")
        return Response.json({
          keys: [{ ...publicKey.export({ format: "jwk" }), kid }],
        });
      if (url.pathname === "/.well-known/openid-configuration")
        return Response.json({
          issuer: url.origin,
          revocation_endpoint: url.origin + "/revoke",
        });
      const data = init!.body as URLSearchParams;
      assert.equal(data.get("client_id"), client);
      if (url.pathname === "/revoke") {
        assert.equal(data.get("token_type_hint"), "refresh_token");
        revoked.push(data.get("token")!);
        return new Response(null);
      }
      assert.equal(url.pathname, "/api/accounts/oauth/token");
      assert.equal(data.get("resource"), "https://api.openai.com/v1");
      if (data.get("grant_type") === "refresh_token") {
        refreshed++;
        assert.equal(data.has("scope"), false);
        if (refreshFailure)
          return Response.json({ error: "invalid_grant" }, { status: 400 });
        assert.equal(data.get("refresh_token"), "refresh-fixture");
        if (pauseRefresh)
          await new Promise<void>((resolve) => {
            releaseRefresh = resolve;
          });
        return Response.json({
          token_type: "Bearer",
          expires_in: 3600,
          access_token: "renewed-access",
          refresh_token: "rotated-refresh",
        });
      }
      assert.equal(data.get("redirect_uri"), login.params.get("redirect_uri"));
      assert.equal(
        createHash("sha256")
          .update(data.get("code_verifier")!)
          .digest("base64url"),
        login.params.get("code_challenge"),
      );
      exchanged++;
      const token = jwt.sign(
        {
          sub: "subject",
          email: "fixture@example.org",
          nonce: invalidNonce ? "wrong-nonce" : login.params.get("nonce"),
        },
        privateKey,
        {
          algorithm: "RS256",
          keyid: kid,
          expiresIn: 300,
          issuer: url.origin,
          audience: client,
        },
      );
      return Response.json({
        token_type: "Bearer",
        expires_in: expiresIn,
        id_token: token,
        access_token: "fixture-access",
        refresh_token: "refresh-fixture",
        scope: grantScope,
      });
    },
  );
  const callback = (
    options: {
      state?: string;
      cookie?: string;
      clientId?: string;
      denied?: boolean;
      origin?: string;
    } = {},
  ) => {
    const params = new URLSearchParams({
      state: options.state ?? login.params.get("state")!,
      client_id: options.clientId ?? client,
      code: "authorization-code",
    });
    if (options.denied) params.set("error", "access_denied");
    return realFetch((options.origin || origin) + "/auth/callback?" + params, {
      redirect: "manual",
      headers: {
        cookie: options.cookie ?? login.cookie,
      },
    });
  };
  const asMember = <T>(fn: () => T) => runWithAccess(identity, fn);
  assert.equal((await callback({ state: "wrong" })).status, 400);
  assert.equal((await callback({ cookie: "" })).status, 400);
  assert.equal(exchanged, 0);
  assert.equal((await callback({ denied: true })).status, 400);
  assert.match(asMember(oauth.openaiOAuthStatus).error!, /refusée/);
  assert.equal((await callback()).status, 400);
  assert.equal(exchanged, 0);
  login = await start();
  valid = false;
  assert.equal((await callback()).status, 400);
  valid = true;
  assert.equal(exchanged, 0);

  login = await start();
  const later = Date.now() + 11 * 60_000;
  const time = t.mock.method(Date, "now", () => later);
  try {
    assert.equal((await callback()).status, 400);
    assert.match(asMember(oauth.openaiOAuthStatus).error!, /expiré/);
    assert.equal(exchanged, 0);
  } finally {
    time.mock.restore();
  }

  login = await start();
  invalidNonce = true;
  assert.equal((await callback()).status, 400);
  assert.equal(asMember(oauth.openaiOAuthAccountId), undefined);
  invalidNonce = false;
  login = await start();
  grantScope = "openid email";
  assert.equal((await callback()).status, 400);
  assert.match(asMember(oauth.openaiOAuthStatus).error!, /forfait/);
  assert.equal(asMember(oauth.openaiOAuthStatus).connected, false);

  grantScope = scope;
  login = await start(localhost);
  assert.equal(login.params.get("ext_agent_host_id"), hostId);
  assert.equal(login.params.get("client_id"), client);
  assert.equal(login.params.get("agent_name_hint"), null);
  assert.equal(login.params.get("prompt"), "consent");
  const loopback = await callback();
  assert.equal(loopback.status, 303);
  assert.equal(new URL(loopback.headers.get("location")!).origin, localhost);
  assert.equal((await callback({ origin: localhost })).status, 200);
  assert.equal((await callback({ origin: localhost })).status, 400);
  const binding = asMember(oauth.openaiOAuthAccountId)!;
  assert.ok(binding);
  assert.equal(asMember(oauth.openaiOAuthStatus).email, "fixture@example.org");
  assert.equal(
    runWithAccess(
      { ...identity, userId: "colleague" },
      oauth.openaiOAuthAccountId,
    ),
    undefined,
  );
  assert.equal(
    runWithAccess(
      { ...identity, workspaceId: "another" },
      oauth.openaiOAuthAccountId,
    ),
    undefined,
  );
  await assert.rejects(
    runWithAccess({ ...identity, role: "reader" }, () =>
      oauth.getOpenaiOAuthToken(binding),
    ),
    { status: 403 },
  );
  await assert.rejects(
    asMember(() => oauth.getOpenaiOAuthToken("different-account")),
    { status: 409 },
  );
  const renewed = await asMember(() =>
    Promise.all([
      oauth.getOpenaiOAuthToken(binding),
      oauth.getOpenaiOAuthToken(binding),
    ]),
  );
  assert.deepEqual(renewed, ["renewed-access", "renewed-access"]);
  assert.equal(refreshed, 1);
  assert.doesNotMatch(
    JSON.stringify(db.prepare("SELECT * FROM credentials").all()),
    /fixture-access|refresh-fixture|renewed-access|rotated-refresh|fixture@example.org/,
  );

  login = await start();
  assert.equal((await callback({ clientId: "oaiapp_swapped" })).status, 400);
  assert.equal(asMember(oauth.openaiOAuthAccountId), binding);
  login = await start();
  assert.equal((await callback()).status, 200);
  const replacement = asMember(oauth.openaiOAuthAccountId)!;
  assert.notEqual(replacement, binding);
  refreshFailure = true;
  await assert.rejects(
    asMember(() => oauth.getOpenaiOAuthToken(replacement)),
    { status: 409 },
  );
  assert.equal(asMember(oauth.openaiOAuthStatus).connected, false);
  assert.equal(asMember(oauth.openaiOAuthAccountId), undefined);

  expiresIn = 3600;
  login = await start();
  assert.equal(login.params.get("client_id"), client);
  assert.equal((await callback()).status, 200);
  login = await start();
  assert.deepEqual(await (await api("", "DELETE")).json(), { revoked: true });
  assert.deepEqual(revoked, ["refresh-fixture"]);
  assert.equal((await callback()).status, 400);
  assert.equal(asMember(oauth.openaiOAuthStatus).connected, false);

  refreshFailure = false;
  pauseRefresh = true;
  expiresIn = 30;
  login = await start();
  assert.equal((await callback()).status, 200);
  const beforeLogout = asMember(oauth.openaiOAuthAccountId)!;
  const staleSession = asMember(() => oauth.getOpenaiOAuthToken(beforeLogout));
  assert.ok(releaseRefresh);
  valid = false;
  releaseRefresh();
  await assert.rejects(staleSession, { status: 401 });
  valid = true;
  const numberOfRefreshes = refreshed;
  assert.equal(
    await asMember(() => oauth.getOpenaiOAuthToken(beforeLogout)),
    "renewed-access",
  );
  assert.equal(refreshed, numberOfRefreshes);

  login = await start();
  assert.equal((await callback()).status, 200);
  const beforeDisconnect = asMember(oauth.openaiOAuthAccountId)!;
  const duringDisconnect = asMember(() =>
    oauth.getOpenaiOAuthToken(beforeDisconnect),
  );
  const removal = api("", "DELETE");
  for (let i = 0; i < 100 && asMember(oauth.openaiOAuthAccountId); i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(asMember(oauth.openaiOAuthAccountId), undefined);
  releaseRefresh();
  await assert.rejects(duringDisconnect, { status: 409 });
  assert.deepEqual(await (await removal).json(), { revoked: true });
  assert.deepEqual(revoked, ["refresh-fixture", "rotated-refresh"]);
  assert.equal(asMember(oauth.openaiOAuthAccountId), undefined);
});
