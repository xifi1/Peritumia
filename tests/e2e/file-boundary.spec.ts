import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
test("Sans connexion : les fichiers privés ne sont jamais servis par Vite", async ({
  request,
}) => {
  const id = randomUUID(),
    name = `access-audit-${id}.json`,
    file = resolve(".data", name),
    release = resolve("releases", name),
    sentinel = `PRIVATE-FIXTURE-${id}`;
  mkdirSync(resolve(".data"), { recursive: true, mode: 0o700 });
  writeFileSync(file, sentinel, { mode: 0o600 });
  try {
    mkdirSync(resolve("releases"), { recursive: true, mode: 0o700 });
    writeFileSync(release, sentinel, { mode: 0o600, flag: "wx" });
    await expect
      .poll(async () =>
        (
          await request.get("/api/state", {
            headers: { "x-peritumia-client": "local" },
          })
        ).status(),
      )
      .toBe(401);
    for (const path of [
      "/api/legi/status",
      "/api/legi/texts",
      "/api/legi/articles/LEGIARTI000000000001",
    ]) {
      expect(
        (
          await request.get(path, {
            headers: { "x-peritumia-client": "local" },
          })
        ).status(),
      ).toBe(401);
    }
    for (const prefix of [
      `/.data/${name}`,
      `/@fs${file}`,
      `/%2edata/${name}`,
      `/releases/${name}`,
      `/@fs${release}`,
    ]) {
      for (const query of [
        "",
        "?raw",
        "?url",
        "?import",
        "?raw&import",
        "?inline",
      ]) {
        const response = await request.get(prefix + query);
        expect(response.status(), prefix + query).toBe(403);
        expect(await response.text()).not.toContain(sentinel);
      }
    }
    for (const path of [
      "/server/auth.ts",
      "/legi/global/example.xml",
      `/@fs${resolve("legi/global/example.xml")}`,
      "/.data/euro-office.json",
      "/.data/credentials.key",
      "/private/kit.recovery.key",
      "/private/keyring-new.json",
      "/private/keyring-old.json.recovery",
      "/private/data.ptbackup",
      "/private/data.ptbackup.partial",
      "/.codex/config.toml",
      "/.git/config",
      "/.env",
      "/.env.docker",
      "/backups/example/compose.env",
      "/backups/example/data.tar.gz?raw",
      "/.npmrc",
    ]) {
      expect((await request.head(path)).status(), path).toBe(403);
    }
    expect((await request.get("/app")).status()).toBe(200);
  } finally {
    rmSync(file, { force: true });
    rmSync(release, { force: true });
  }
});
