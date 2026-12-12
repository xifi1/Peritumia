import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import { runWithAccess, type Access } from "../server/access";
import { judilibreIdSchema, judilibreQuerySchema } from "../shared/judilibre";

const decisionId = "5fca7d162a251e6bf9c78514";
const fixture = {
  id: decisionId,
  decision_date: "2025-01-30",
  jurisdiction: "cc",
  chamber: "civ3",
  solution: "rejet",
  number: "23-15.987",
  numbers: ["23-15.987", "21-11.204"],
  ecli: "ECLI:FR:CCASS:2025:C300999",
  highlights: { text: ["L’<em>obligation</em> contractuelle."] },
  url: "https://incorrect.invalid/liens",
  sourceToken: "invalide",
  environment: "production",
  text: "Décision fictive\r\nSecond paragraphe.",
};
const page = {
  results: [fixture],
  page: 0,
  page_size: 10,
  total: 12,
  next_page: "https://incorrect.invalid/turn",
};
const exampleKey = {
  environment: "sandbox",
  mode: "key",
  keyId: "identifiant-de-test-uniquement",
} as const;
const exampleOAuth = {
  environment: "production",
  mode: "oauth",
  clientId: "application-fictive",
  clientSecret: "secret-fictif-+&=",
} as const;
const token = {
  access_token: "jeton.fictif.123",
  token_type: "Bearer",
  expires_in: "3600",
};

test("Les identifiants, dates, filtres et bornes de pagination suivent le contrat Judilibre", () => {
  assert.equal(judilibreIdSchema.parse(decisionId.toUpperCase()), decisionId);
  assert.equal(judilibreIdSchema.safeParse("../decision").success, false);
  for (const query of [fixture.number, fixture.ecli]) {
    assert.equal(judilibreQuerySchema.parse({ query }).query, query);
  }
  assert.equal(
    judilibreQuerySchema.safeParse({ query: "droit", page: 199, pageSize: 50 })
      .success,
    true,
  );
  for (const invalid of [
    { query: " " },
    { query: "a".repeat(501) },
    { pageSize: 51 },
    { pageSize: 0 },
    { page: -1 },
    { page: 200, pageSize: 50 },
    { dateStart: "2026-02-29" },
    { dateStart: "2026-01-02", dateEnd: "2026-01-01" },
    { jurisdiction: "constructor" },
    { chamber: "__proto__" },
    { solution: "inconnue" },
    { url: "https://incorrect.invalid/" },
    { matterId: "dossier" },
  ]) {
    assert.equal(
      judilibreQuerySchema.safeParse({ query: "droit", ...invalid }).success,
      false,
    );
  }
});

test("Connecteur local PISTE avec fournisseur entièrement simulé", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "judilibre-fictif-"));
  process.env.DATA_DIR = dir;
  const api = await import("../server/judilibre");
  const { resolveJudilibreSelections } =
    await import("../server/judilibre-sources");
  const { writeJudilibreCredential } = await import("../server/credentials");
  const { db } = await import("../server/store");
  const admin: Access = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    sessionId: randomUUID(),
    role: "admin",
    validate: () => true,
  };
  const editor: Access = { ...admin, userId: randomUUID(), role: "editor" };
  const reader: Access = { ...editor, role: "reader" };
  const another: Access = { ...admin, workspaceId: randomUUID() };
  let identity = admin;
  const app = express();
  app.use(
    express.json(),
    (_req, _res, next) => runWithAccess(identity, next),
    api.judilibreApi,
  );
  app.use(((error, _req, res, _next) =>
    res
      .status(error.status ?? 400)
      .json({ error: error.message })) as express.ErrorRequestHandler);
  const server = createServer(app);
  t.after(() => {
    server.closeAllConnections();
    server.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await new Promise<void>((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const loopback = globalThis.fetch;
  async function call(
    path: string,
    body?: unknown,
    expected = 200,
    method = body ? "POST" : "GET",
  ) {
    const response = await loopback(origin + path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    assert.equal(response.status, expected, JSON.stringify(data));
    for (const secret of [
      exampleKey.keyId,
      exampleOAuth.clientSecret,
      exampleOAuth.clientId,
      token.access_token,
    ]) {
      assert.ok(
        !JSON.stringify(data).includes(secret),
        "Un identifiant est apparu dans la réponse",
      );
    }
    if (response.ok)
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    return data;
  }
  type Outbound = { url: URL; headers: Headers; init: RequestInit };
  const requests: Outbound[] = [];
  let respond: (url: URL) => Response | Promise<Response> = () =>
    Response.json(page);
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string | URL, init: RequestInit = {}) => {
      const url = new URL(input);
      requests.push({ url, headers: new Headers(init.headers), init });
      return respond(url);
    },
  );
  await t.test(
    "L’administration est locale, protégée et chiffrée par espace",
    async () => {
      const initial = {
        configured: false,
        environment: "sandbox",
        mode: "key",
      };
      assert.deepEqual(await call("/status"), initial);
      await call("/search", { query: "contrat" }, 409);
      for (const user of [editor, reader]) {
        identity = user;
        await call("/settings", exampleKey, 403);
        await call("/settings", undefined, 403, "DELETE");
        await call("/test", {}, 403);
      }
      identity = admin;
      await call("/settings", { ...exampleKey, environment: "autre" }, 400);
      await call(
        "/settings",
        { ...exampleKey, url: "https://incorrect.invalid/" },
        400,
      );
      await call("/settings", { ...exampleKey, keyId: "abc\nx" }, 400);
      await call("/settings", { ...exampleOAuth, clientSecret: "" }, 400);
      await call(
        "/settings",
        { ...exampleOAuth, keyId: exampleKey.keyId },
        400,
      );
      assert.deepEqual(await call("/settings", exampleKey), {
        ...initial,
        configured: true,
      });
      const sealed = JSON.stringify(
        db.prepare("SELECT * FROM credentials").all(),
      );
      assert.doesNotMatch(sealed, /identifiant-de-test|sandbox/);
      identity = another;
      assert.deepEqual(await call("/status"), initial);
      await call("/decisions/" + decisionId, undefined, 409);
      assert.equal(requests.length, 0);
      identity = admin;
    },
  );
  await t.test(
    "Le test explicite, la recherche et la lecture utilisent les seules destinations prévues",
    async () => {
      respond = () =>
        Response.json({
          id: "jurisdiction",
          key: "cc",
          result: { value: "Cour de cassation" },
        });
      assert.deepEqual(await call("/test", {}), { ok: true });
      assert.equal(
        requests[0].url.href,
        "https://sandbox-api.piste.gouv.fr/cassation/judilibre/v1.0/taxonomy?id=jurisdiction&key=cc",
      );
      identity = reader;
      await call("/search", { query: "droit", pageSize: 100 }, 400);
      await call("/decisions/not-an-id", undefined, 400);
      assert.equal(requests.length, 1);
      respond = () => Response.json({ ...page, page: 1, total: 23 });
      const criteria = {
        query: "droit & liberté",
        dateStart: "2020-02-29",
        dateEnd: "2025-01-30",
        chamber: "civ3",
        solution: "rejet",
        jurisdiction: "cc",
        sort: "date",
        order: "desc",
        page: 1,
      };
      const data = await call("/search", criteria);
      assert.equal(requests[1].url.origin, "https://sandbox-api.piste.gouv.fr");
      assert.equal(
        requests[1].url.pathname,
        "/cassation/judilibre/v1.0/search",
      );
      assert.deepEqual(Object.fromEntries(requests[1].url.searchParams), {
        query: criteria.query,
        page: "1",
        page_size: "10",
        resolve_references: "true",
        jurisdiction: "cc",
        date_start: criteria.dateStart,
        date_end: criteria.dateEnd,
        chamber: "civ3",
        solution: "rejet",
        sort: "date",
        order: "desc",
      });
      assert.equal(data.hasMore, true);
      const item = data.results[0];
      assert.equal(item.snippet, "L’obligation contractuelle.");
      assert.equal(item.chamber, "Troisième chambre civile");
      assert.equal(item.solution, "Rejet");
      assert.equal(item.environment, "sandbox");
      assert.equal(item.ecli, fixture.ecli);
      assert.equal(
        item.url,
        "https://www.courdecassation.fr/decision/" + decisionId,
      );
      assert.match(item.title, /23-15.987, 21-11.204/);
      assert.ok(!item.text && !item.sourceToken);
      respond = () => Response.json(fixture);
      identity = editor;
      const decision = await call("/decisions/" + decisionId);
      assert.equal(decision.text, "Décision fictive\nSecond paragraphe.");
      assert.equal(decision.environment, "sandbox");
      assert.equal(
        requests[2].url.href,
        "https://sandbox-api.piste.gouv.fr/cassation/judilibre/v1.0/decision?id=" +
          decisionId +
          "&resolve_references=true",
      );
      assert.ok(
        decision.sourceToken && decision.sourceToken !== fixture.sourceToken,
      );
      const direct = await runWithAccess(editor, () =>
        api.getJudilibre(decisionId),
      );
      assert.equal(direct.sourceToken, undefined);
      const selection = [
        {
          sourceToken: decision.sourceToken,
          id: decisionId,
          text: "Second paragraphe.",
        },
      ];
      const resolve = () =>
        resolveJudilibreSelections(selection, api.judilibreRevision());
      assert.equal(runWithAccess(editor, resolve).length, 1);
      assert.throws(() => runWithAccess(admin, resolve));
      const previous = runWithAccess(editor, () => api.judilibreRevision());
      identity = admin;
      await call("/settings", exampleKey);
      assert.notEqual(
        previous,
        runWithAccess(editor, () => api.judilibreRevision()),
      );
      assert.throws(() => runWithAccess(editor, resolve));
      for (const { url, headers, init } of requests) {
        assert.equal(headers.get("KeyId"), exampleKey.keyId);
        assert.equal(headers.get("Authorization"), null);
        assert.equal(url.href.includes(exampleKey.keyId), false);
        assert.equal(init.redirect, "error");
        assert.equal(init.method, "GET");
        assert.ok(init.signal);
      }
    },
  );
  await t.test(
    "Aucune erreur distante ni donnée inattendue n’est relayée",
    async () => {
      const probe = () => call("/search", { query: fixture.ecli }, 502);
      for (const status of [301, 401, 403, 429, 500]) {
        respond = () =>
          new Response(exampleKey.keyId, {
            status,
            headers: { Location: "https://incorrect.invalid/" },
          });
        await call("/search", { query: "droit" }, status === 429 ? 429 : 502);
      }
      respond = () => {
        throw new Error(exampleKey.keyId);
      };
      await probe();
      respond = () => new Response("non-json");
      await probe();
      respond = () =>
        Response.json({
          ...page,
          results: [{ ...fixture, id: "../interdit" }],
        });
      await probe();
      respond = () => Response.json({ ...page, results: [fixture, fixture] });
      await probe();
      respond = () => Response.json({ ...fixture, id: "f".repeat(24) });
      await call("/decisions/" + decisionId, undefined, 502);
      respond = () => Response.json({ ...fixture, text: "x".repeat(1000001) });
      await call("/decisions/" + decisionId, undefined, 502);
      respond = () => new Response(new Uint8Array(4 * 1024 * 1024 + 1));
      assert.match((await probe()).error, /taille/);
      respond = () => new Response(null, { status: 404 });
      await call("/decisions/" + decisionId, undefined, 404);
    },
  );
  await t.test(
    "Une révocation et une rotation interrompent l’opération sans réutiliser le secret",
    async () => {
      let allowed = true;
      const transient = { ...editor, validate: () => allowed };
      respond = () => {
        allowed = false;
        return Response.json(page);
      };
      await assert.rejects(
        runWithAccess(transient, () => api.searchJudilibre({ query: "droit" })),
        { status: 401 },
      );
      respond = () => {
        runWithAccess(admin, () => writeJudilibreCredential(exampleKey));
        return Response.json(fixture);
      };
      await call("/decisions/" + decisionId, undefined, 409);
      await call("/settings", exampleOAuth);
      const previous = requests.length;
      respond = () => {
        runWithAccess(admin, () => writeJudilibreCredential());
        return Response.json(token);
      };
      await call("/search", { query: fixture.number }, 409);
      assert.equal(requests.length, previous + 1);
      assert.equal(requests.at(-1)?.url.origin, "https://oauth.piste.gouv.fr");
      assert.equal(
        runWithAccess(admin, () => api.judilibreRevision()),
        undefined,
      );
    },
  );
  await t.test(
    "OAuth reste lié au bon espace, au bon environnement et à la révision active",
    async () => {
      const before = requests.length;
      await call("/settings", exampleOAuth);
      respond = (url) =>
        Response.json(url.pathname === "/api/oauth/token" ? token : page);
      await call("/search", { query: fixture.ecli });
      await call("/search", { query: fixture.number });
      assert.equal(requests.length, before + 3);
      const oauth = requests[before];
      assert.equal(
        oauth.url.href,
        "https://oauth.piste.gouv.fr/api/oauth/token",
      );
      assert.equal(oauth.init.method, "POST");
      assert.equal(
        oauth.headers.get("Content-Type"),
        "application/x-www-form-urlencoded",
      );
      assert.deepEqual(
        Object.fromEntries(new URLSearchParams(String(oauth.init.body))),
        {
          grant_type: "client_credentials",
          scope: "openid",
          client_id: exampleOAuth.clientId,
          client_secret: exampleOAuth.clientSecret,
        },
      );
      const search = requests[before + 1];
      assert.equal(
        search.headers.get("Authorization"),
        "Bearer " + token.access_token,
      );
      assert.equal(search.headers.has("KeyId"), false);
      assert.equal(search.url.origin, "https://api.piste.gouv.fr");
      assert.equal(search.url.searchParams.get("query"), fixture.ecli);
      const sandbox = { ...exampleOAuth, environment: "sandbox" };
      await call("/settings", sandbox);
      await call("/search", { query: "contrat" });
      assert.equal(
        requests.at(-2)?.url.href,
        "https://sandbox-oauth.piste.gouv.fr/api/oauth/token",
      );
      assert.equal(
        requests.at(-1)?.url.origin,
        "https://sandbox-api.piste.gouv.fr",
      );
      identity = another;
      await call("/settings", sandbox);
      await call("/search", { query: "contrat" });
      assert.equal(requests.length, before + 7);
      assert.equal(
        requests.at(-2)?.url.href,
        "https://sandbox-oauth.piste.gouv.fr/api/oauth/token",
      );
      const sealed = JSON.stringify(
        db.prepare("SELECT * FROM credentials").all(),
      );
      assert.equal(sealed.includes(exampleOAuth.clientSecret), false);
      assert.equal(sealed.includes(token.access_token), false);
      await call("/settings", undefined, 200, "DELETE");
      identity = admin;
      assert.equal((await call("/status")).configured, true);
      await call("/settings", undefined, 200, "DELETE");
      assert.equal(
        db.prepare("SELECT * FROM credentials WHERE kind='judilibre'").get(),
        undefined,
      );
    },
  );
});
