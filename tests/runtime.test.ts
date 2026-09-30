import { test } from "node:test";
import assert from "node:assert/strict";
import { browserOrigins } from "../server/runtime";

test("Docker : le port navigateur explicite est accepté sans ouvrir les origines distantes", () => {
  const origins = browserOrigins({
    PORT: "3001",
    PUBLIC_APP_URL: "http://127.0.0.1:18090",
  });
  assert(origins.has("http://127.0.0.1:18090"));
  assert(origins.has("http://127.0.0.1:3001"));
  assert(!origins.has("http://app:3001"));
  assert(!origins.has("http://127.0.0.1:18091"));
  for (const PUBLIC_APP_URL of [
    "https://example.com",
    "http://0.0.0.0:8090",
    "http://localhost.evil:8090",
    "http://user@localhost:8090",
    "http://localhost:8090/path",
    "http://localhost:8090?x=1",
  ])
    assert.throws(() => browserOrigins({ PUBLIC_APP_URL }));
});

test("Serveur : origines HTTPS explicites et distinctes, aucune origine locale implicite", () => {
  const env = {
    DEPLOYMENT_MODE: "server",
    PUBLIC_APP_URL: "https://app.cabinet.test",
    EURO_OFFICE_URL: "https://office.cabinet.test",
    SETUP_TOKEN: "test-setup-code-".repeat(4),
  };
  assert.deepEqual([...browserOrigins(env)], [env.PUBLIC_APP_URL]);
  for (const change of [
    { PUBLIC_APP_URL: "http://app.cabinet.test" },
    { EURO_OFFICE_URL: env.PUBLIC_APP_URL },
    { PUBLIC_APP_URL: "https://app.cabinet.test/path" },
    { SETUP_TOKEN: "" },
  ])
    assert.throws(() => browserOrigins({ ...env, ...change }));
});
