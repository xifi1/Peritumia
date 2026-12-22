import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseOpenlegiConfig, parseOpenlegiImport } from "../shared/openlegi";
import { createPersonalOpenlegi } from "../server/mcp";
import { mockOpenlegi } from "./helpers/mock-openlegi";
import { importLegi } from "../server/legi-import";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await sleep(10);
  }
  assert.fail("Condition did not occur");
}

test("Import MCP : formats personnels, validation et erreurs sans identifiants", () => {
  const url = "https://mcp.example.test/mcp?key=url-test-secret";
  assert.deepEqual(
    parseOpenlegiConfig({ url, token: "Bearer private-test-token" }),
    { url, headers: { authorization: "Bearer private-test-token" } },
  );
  assert.equal(
    parseOpenlegiImport(
      JSON.stringify({
        mcpServers: {
          irrelevant: { command: "bad" },
          openlegi: {
            url,
            headers: { Authorization: "Bearer private-test-token" },
          },
        },
      }),
    ).headers.authorization,
    "Bearer private-test-token",
  );
  assert.equal(
    parseOpenlegiConfig({
      mcp_servers: {
        openlegi: { url, http_headers: { "X-API-Key": "private-test-token" } },
      },
    }).headers["x-api-key"],
    "private-test-token",
  );
  for (const value of [
    { url: "http://remote.test/mcp" },
    { url: "file:///secret" },
    { url: "https://user:private-test-token@remote.test" },
    { url, headers: { Host: "elsewhere.test" } },
    { url, headers: { Authorization: "private-test-token\r\nHost: bad" } },
    { url, headers: { Authorization: "one", authorization: "two" } },
    {
      url,
      token: "private-test-token",
      headers: { authorization: "duplicate" },
    },
    { mcpServers: { a: { url }, b: { url } } },
    { url, command: "private-test-token" },
    { url, bearer_token_env_var: "PRIVATE" },
    { url, token: "${PRIVATE}" },
  ])
    assert.throws(
      () => parseOpenlegiConfig(value),
      (error: Error) => !error.message.includes("private-test-token"),
    );
  assert.throws(
    () => parseOpenlegiImport('{"token":"private-test-token"'),
    /JSON valide/,
  );
  assert.throws(() => parseOpenlegiImport("x".repeat(65537)), /64 Ko/);
});

test("Connexions MCP : remplacement atomique, annulation, redirections et fermeture", async () => {
  const mock = await mockOpenlegi();
  mock.labels.set("test-a", "Compte A");
  mock.labels.set("test-b", "Compte B");
  const value = { openlegi: createPersonalOpenlegi() };
  const config = (token: string, path = "/mcp") => ({
    url: mock.url.replace("/mcp", path),
    token,
  });
  try {
    await value.openlegi.configure(config("test-a"));
    const previous = value.openlegi.require();
    await assert.rejects(
      value.openlegi.configure(config("test-b", "/reject")),
      /Connexion Openlegi impossible/,
    );
    assert.equal(value.openlegi.require(), previous);
    await assert.rejects(
      value.openlegi.configure(config("test-b", "/redirect")),
    );
    assert.equal(
      mock.requests.filter((r) => r.path === "/unexpected").length,
      0,
    );
    await assert.rejects(
      value.openlegi.configure(config("test-b", "/empty")),
      /aucun outil/,
    );
    mock.holdNextList();
    const pending = value.openlegi.configure(config("test-b")).then(
      () => "success",
      () => "cancelled",
    );
    await until(() => mock.heldCount() > 0);
    await value.openlegi.clear();
    mock.release();
    assert.equal(await pending, "cancelled");
    assert.equal(value.openlegi.status().configured, false);
    await assert.rejects(
      previous.callTool("rechercher_code", {}),
      /supprimée ou remplacée/,
    );
    await value.openlegi.configure(config("test-b"));
    const final = value.openlegi.require();
    await value.openlegi.dispose();
    assert.equal(value.openlegi.status().configured, false);
    await assert.rejects(final.getTools(), /supprimée ou remplacée/);
    await assert.rejects(
      value.openlegi.configure(config("test-a")),
      /Ajoutez votre connexion/,
    );
  } finally {
    await value.openlegi.dispose();
    await mock.close();
  }
});

test(
  "API Openlegi : deux sessions isolées, aucune reprise du token global, IA et suppression",
  { timeout: 30000 },
  async (t) => {
    const mock = await mockOpenlegi();
    const dir = mkdtempSync(join(tmpdir(), "peritumia-personal-mcp-"));
    const port = 3407;
    const secrets = [
      "owner-credential-test",
      "personal-a-credential-test",
      "personal-b-credential-test",
    ];
    secrets.forEach((secret, index) =>
      mock.labels.set(secret, ["Propriétaire", "Compte A", "Compte B"][index]),
    );
    writeFileSync(
      join(dir, "openlegi.json"),
      JSON.stringify({
        url: mock.url,
        headers: { Authorization: `Bearer ${secrets[0]}` },
      }),
    );
    const child = spawn(
      process.execPath,
      [
        "--import",
        "tsx",
        "--import",
        "./tests/mock-provider.ts",
        "server/index.ts",
      ],
      {
        env: {
          ...process.env,
          DATA_DIR: dir,
          LEGI_INDEX_PATH: join(dir, "legi.sqlite"),
          PORT: String(port),
          OPENLEGI_URL: mock.url,
          OPENLEGI_TOKEN: secrets[0],
        },
        stdio: "ignore",
      },
    );
    type Client = { cookie?: string };
    const a: Client = {},
      b: Client = {};
    async function request(
      client: Client,
      path: string,
      body?: unknown,
      method = body === undefined ? "GET" : "POST",
    ) {
      const response = await fetch(`http://127.0.0.1:${port}/api${path}`, {
        method,
        headers: {
          "x-peritumia-client": "local",
          "Content-Type": "application/json",
          ...(client.cookie ? { Cookie: client.cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const cookie = response.headers.get("set-cookie");
      if (cookie) client.cookie = cookie.split(";")[0];
      const text = await response.text();
      for (const secret of secrets)
        assert.ok(
          !text.includes(secret),
          "API response must not contain credentials",
        );
      return { status: response.status, text, json: () => JSON.parse(text) };
    }
    try {
      let ready = false;
      for (let i = 0; i < 100; i++) {
        try {
          if ((await request(a, "/auth/me")).status === 401) {
            ready = true;
            break;
          }
        } catch {}
        await sleep(60);
      }
      assert.ok(ready);
      for (const [client, name] of [
        [a, "a"],
        [b, "b"],
      ] as const)
        assert.equal(
          (
            await request(client, "/auth/register", {
              name,
              email: `${name}@example.test`,
              password: "test-password-openlegi-123",
            })
          ).status,
          201,
        );
      assert.equal(
        (await request(a, "/status")).json().openlegi.configured,
        false,
      );
      assert.equal((await request(a, "/openlegi/connect", {})).status, 400);
      assert.equal(
        (await request(a, "/openlegi/search", { query: "contrat" })).status,
        400,
      );
      assert.equal(
        mock.requests.length,
        0,
        "No automatic owner connection from environment or disk",
      );
      assert.equal(
        (
          await request(a, "/openlegi/config", {
            url: mock.url,
            token: secrets[1],
          })
        ).status,
        200,
      );
      assert.equal(
        (await request(b, "/status")).json().openlegi.configured,
        false,
      );
      assert.equal(
        (await request(b, "/openlegi/search", { query: "contrat" })).status,
        400,
      );
      assert.equal(
        (
          await request(b, "/openlegi/config", {
            mcpServers: {
              openlegi: {
                url: mock.url,
                headers: { Authorization: `Bearer ${secrets[2]}` },
              },
            },
          })
        ).status,
        200,
      );
      const results = await Promise.all([
        request(a, "/openlegi/search", { query: "preuve" }),
        request(b, "/openlegi/search", { query: "preuve" }),
      ]);
      assert.match(results[0].json().text, /Compte A/);
      assert.match(results[1].json().text, /Compte B/);
      assert.equal(
        (
          await request(a, "/openlegi/config", {
            url: mock.url.replace("/mcp", "/reject"),
            token: secrets[1],
          })
        ).status,
        503,
      );
      assert.match(
        (await request(a, "/openlegi/search", { query: "preuve" })).json().text,
        /Compte A/,
      );
      async function sendReviewed(client: Client, body: object) {
        const p = await request(client, "/chat/preview", body);
        assert.equal(p.status, 200);
        return request(client, "/chat", {
          ...body,
          review: {
            digest: p.json().digest,
            aliases: [],
            edits: {},
            research: true,
          },
        });
      }
      const chatBody = {
        provider: "openai",
        model: "personal-openlegi-test",
        scope: "team",
        task: "Recherche",
        guided: false,
        temporary: true,
        matterId: "",
        pieceIds: [],
        messages: [{ role: "user", content: "Recherche simulée" }],
      };
      await request(a, "/keys", {
        provider: "openai",
        scope: "team",
        key: "fake-ai-key",
      });
      assert.match(
        (await sendReviewed(a, chatBody)).text,
        /Source simulée du Compte A/,
      );
      await t.test(
        "Une recherche partielle conserve la source et précise les refus locaux sans dévoiler les paramètres",
        async () => {
          const url =
            "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000000000001";
          const calls = () =>
            mock.requests.filter((r) => r.method === "tools/call").length;
          const before = calls();
          mock.labels.set(secrets[1], "Compte A " + url);
          const { text } = await sendReviewed(a, {
            ...chatBody,
            model: "diagnostic-openlegi-test",
          });
          mock.labels.set(secrets[1], "Compte A");
          assert.equal(calls(), before + 1);
          assert.doesNotMatch(
            text,
            /coordonnees@example|information-privee|page_size/,
          );
          const { type, message } = JSON.parse(text.trim().split("\n").at(-1)!);
          assert.equal(type, "done");
          assert.deepEqual(message.tools, ["rechercher_code"]);
          assert.equal(message.sources[0].url, url);
          assert.equal(message.content, "Source simulée du Compte A " + url);
          assert.match(message.notices, /incomplets/);
          assert.match(
            message.notices,
            /recherche.*bloquée.*données sensibles/i,
          );
          assert.equal(
            message.notices.match(/paramètres.*invalides/gi)?.length,
            1,
          );
        },
      );
      await t.test(
        "Un résultat protégé et un accès refusé produisent des alertes distinctes, sans données distantes",
        async () => {
          for (const sensitive of [true, false]) {
            if (sensitive)
              mock.labels.set(secrets[1], "confidentiel@example.test");
            else mock.labels.delete(secrets[1]);
            const { text } = await sendReviewed(a, chatBody);
            mock.labels.set(secrets[1], "Compte A");
            assert.doesNotMatch(
              text,
              /confidentiel@example|Rejected credential/,
            );
            const { type, message } = JSON.parse(
              text.trim().split("\n").at(-1)!,
            );
            assert.equal(type, "done");
            assert.deepEqual(message.tools, []);
            assert.deepEqual(message.sources, []);
            assert.match(
              message.content,
              /Source indisponible.*ne pas inventer/,
            );
            assert.doesNotMatch(
              message.content,
              /données sensibles|Openlegi|incomplets/,
            );
            assert.match(
              message.notices,
              sensitive
                ? /résultat.*données sensibles/i
                : /Accès Openlegi refusé/,
            );
            assert.doesNotMatch(
              message.notices,
              sensitive ? /accès.*refusé/i : /données sensibles/,
            );
          }
        },
      );
      const agreed = (await request(a, "/chat/preview", chatBody)).json();
      assert.equal(agreed.researchOrigin, new URL(mock.url).origin);
      assert.equal(agreed.providerOrigin, "https://api.openai.com");
      const stale = {
        ...chatBody,
        review: {
          digest: agreed.digest,
          research: true,
          aliases: [],
          edits: {},
        },
      };
      await t.test("Une sélection d’un autre membre ne permet ni de modifier la clé ni de réutiliser l’aperçu", async () => {
        const owner = (await request(a, "/auth/me")).json();
        const other = (await request(b, "/auth/me")).json();
        const expectedMember = {
          workspaceId: owner.workspace.id,
          userId: other.user.id,
        };
        const before = mock.requests.length;
        for (const path of ["/keys", "/models", "/chat/preview", "/chat"]) {
          const response = await request(a, path, {
            ...stale,
            expectedMember,
            remove: true,
          });
          assert.equal(response.status, 409, path);
        }
        assert.equal(mock.requests.length, before);
        const accepted = await request(a, "/chat/preview", {
          ...chatBody,
          expectedMember: { ...expectedMember, userId: owner.user.id },
        });
        assert.equal(accepted.status, 200);
        assert.equal(accepted.json().digest, agreed.digest);
      });
      await t.test("Le modèle doit être choisi avant l’aperçu et rester celui qui a été confirmé", async () => {
        const before = mock.requests.length;
        for (const model of [undefined, "", "   "]) {
          for (const path of ["/chat/preview", "/chat"]) {
            const response = await request(a, path, { ...stale, model });
            assert.equal(response.status, 400, path);
          }
        }
        const changed = await request(a, "/chat", { ...stale, model: "gpt-6.2-sol" });
        assert.equal(changed.status, 409);
        assert.equal(mock.requests.length, before);
      });
      // The second endpoint even shares the same origin; rotating its private
      // configuration must invalidate the previous document review.
      assert.equal(
        (
          await request(a, "/openlegi/config", {
            url: mock.url + "?workspace=fictif",
            token: secrets[1],
          })
        ).status,
        200,
      );
      const afterRotation = mock.requests.length;
      assert.equal((await request(a, "/chat", stale)).status, 409);
      assert.equal(mock.requests.length, afterRotation);
      mock.holdNextCall();
      const duringResearch = sendReviewed(a, chatBody);
      await until(() => mock.heldCount() > 0);
      assert.equal(
        (
          await request(a, "/keys", {
            provider: "openai",
            key: "another-fixture-key",
          })
        ).status,
        200,
      );
      mock.release();
      const stopped = await duringResearch;
      const last = JSON.parse(stopped.text.trim().split("\n").at(-1)!);
      assert.equal(last.type, "error");
      assert.match(last.error, /connexion IA a changé/);
      const sensitive = {
        ...chatBody,
        model: "privacy-review-test",
        messages: [{ role: "user", content: "Note pour Élodie Durand" }],
      };
      const count = mock.requests.length;
      const preview = (await request(a, "/chat/preview", sensitive)).json();
      assert.equal(preview.hasTools, true);
      assert.equal(
        mock.requests.length,
        count,
        "Preview contacts no legal provider",
      );
      const protectedTurn = await request(a, "/chat", {
        ...sensitive,
        review: {
          digest: preview.digest,
          edits: {},
          aliases: [{ original: "E\u0301lodie Durand", alias: "Cliente A" }],
          research: true,
        },
      });
      const result = JSON.parse(protectedTurn.text.trim().split("\n").at(-1)!);
      assert.equal(result.type, "done");
      const transmitted = JSON.parse(result.message.content.split("\n\n")[0]);
      assert.equal(transmitted.tools, undefined);
      assert.equal(transmitted.history.at(-1).content, "Note pour ⟦Cliente A⟧");
      assert.equal(
        mock.requests.length,
        count,
        "No complementary search can reintroduce a removed name",
      );
      await request(b, "/keys", { provider: "openai", key: "fake-ai-key-b" });
      assert.match(
        (await sendReviewed(b, chatBody)).text,
        /Source simulée du Compte B/,
      );
      await request(a, "/openlegi/config", undefined, "DELETE");
      assert.equal(
        (await request(a, "/status")).json().openlegi.configured,
        false,
      );
      assert.equal(
        (await request(a, "/openlegi/search", { query: "contrat" })).status,
        400,
      );
      assert.match(
        (await sendReviewed(a, chatBody)).text,
        /Aucun outil Openlegi personnel/,
      );
      assert.match(
        (await request(b, "/openlegi/search", { query: "preuve" })).json().text,
        /Compte B/,
      );
      await t.test(
        "Le repli sur LEGI affiche une seule cause quand Openlegi refuse le catalogue",
        async () => {
          mock.expired.set(secrets[2], 403);
          const denied = await request(b, "/openlegi/search", {
            query: "preuve",
          });
          assert.equal(denied.status, 503);
          assert.match(denied.text, /Accès Openlegi refusé/);
          assert.doesNotMatch(denied.text, /diagnostic-privé/);
          await importLegi(
            "tests/fixtures/legi",
            join(dir, "legi.sqlite"),
            () => {},
          );
          for (const status of [403, 429] as const) {
            mock.expired.set(secrets[2], status);
            const { text } = await sendReviewed(b, {
              ...chatBody,
              model: "fallback-openlegi-test",
            });
            assert.doesNotMatch(
              text,
              /diagnostic-privé|Openlegi était indisponible/,
            );
            const { type, message } = JSON.parse(
              text.trim().split("\n").at(-1)!,
            );
            assert.equal(type, "done");
            assert.deepEqual(message.tools, ["lire_article_legi_local"]);
            assert.equal(message.sources[0].origin, "legi");
            assert.match(
              message.notices,
              status === 403 ? /Accès Openlegi refusé/ : /Openlegi limite/,
            );
            const causes = /Accès Openlegi refusé|Openlegi limite/g;
            assert.equal(message.notices.match(causes)?.length, 1);
            assert.doesNotMatch(message.content, causes);
          }
        },
      );
      assert.ok(!mock.requests.some((r) => r.token === secrets[0]));
      for (const name of readdirSync(dir)) {
        if (name === "openlegi.json") continue; // Legacy owner file deliberately planted, never read by the app.
        const bytes = readFileSync(join(dir, name));
        for (const secret of secrets)
          assert.ok(
            !bytes.includes(Buffer.from(secret)),
            "MCP credentials are never stored in plaintext",
          );
      }
    } finally {
      child.kill();
      await new Promise<void>((resolve) => child.once("exit", () => resolve()));
      await mock.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
