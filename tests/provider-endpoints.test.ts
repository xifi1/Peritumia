import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeProviderUrl } from "../shared/providers";
import { validateProviderUrl } from "../server/provider-endpoints";

test("Adresses IA : normalisation et rejet des URL ambiguës", () => {
  assert.equal(
    normalizeProviderUrl("ollama", "http://localhost:11434/"),
    "http://localhost:11434/v1",
  );
  assert.equal(
    normalizeProviderUrl("openwebui", "https://ia.example/prefix/api/"),
    "https://ia.example/prefix/api",
  );
  assert.equal(
    normalizeProviderUrl("openwebui", "https://ia.example/prefix"),
    "https://ia.example/prefix/api",
  );
  for (const url of [
    "file:///etc/passwd",
    "https://user:key@ia.example",
    "https://ia.example?key=secret",
    "https://ia.example/#secret",
    "https://ia.example/api/models",
    "https://ia.example/api/chat/completions",
    "bad url",
  ]) {
    assert.throws(() => normalizeProviderUrl("openwebui", url));
  }
});
test("Adresses IA : autorisation par origine et restrictions serveur", () => {
  assert.equal(
    validateProviderUrl("ollama", "http://localhost:11434", {}),
    "http://localhost:11434/v1",
  );
  assert.throws(() =>
    validateProviderUrl("ollama", "http://192.168.1.10:11434", {}),
  );
  assert.throws(() =>
    validateProviderUrl("openwebui", "https://ia.example", {
      DEPLOYMENT_MODE: "server",
    }),
  );
  const env = {
    DEPLOYMENT_MODE: "server",
    AI_ALLOWED_ORIGINS: "https://ia.example,http://host.docker.internal:11434",
  };
  assert.equal(
    validateProviderUrl("openwebui", "https://ia.example/api", env),
    "https://ia.example/api",
  );
  assert.equal(
    validateProviderUrl("ollama", "http://host.docker.internal:11434", env),
    "http://host.docker.internal:11434/v1",
  );
  for (const url of [
    "https://ia.example.attacker.test",
    "https://ia.example:444",
    "http://ia.example",
  ])
    assert.throws(() => validateProviderUrl("openwebui", url, env));
});
