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
