import { test, expect } from "@playwright/test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import manifest from "../../package.json" with { type: "json" };
import { readFile } from "node:fs/promises";
import mammoth from "mammoth";

const run = promisify(execFile);
const headers = { "x-peritumia-client": "local" };

test("Installation vierge, Word/PDF, redémarrage, sauvegarde et restauration avec clés", async ({
  page,
  context,
  baseURL,
}) => {
  const originalEnv = process.env.DOCKER_TEST_ENV;
  const restoreEnv = process.env.DOCKER_RESTORE_ENV;
  const backup = process.env.DOCKER_TEST_BACKUP;
  const restoredURL =
    process.env.DOCKER_RESTORE_URL || "http://127.0.0.1:18092";
  expect(
    originalEnv && restoreEnv && backup,
    "Utiliser npm run test:docker pour isoler les données",
  ).toBeTruthy();
  const maintenance = (env: string, ...args: string[]) =>
    run("./scripts/peritumia.sh", args, {
      env: { ...process.env, PERITUMIA_ENV_FILE: env },
      timeout: 600000,
      maxBuffer: 4 * 1024 * 1024,
    });
  // The published image selected by --docker-hub can predate this checkout.
  if (!/^PERITUMIA_APP_IMAGE=/m.test(await readFile(originalEnv!, "utf8"))) {
    await page.goto("/#installation");
    const release = page.getByRole("complementary", {
      name: "Version et sources",
    });
    await expect(release).toContainText(
      `Version installée · ${manifest.version}`,
    );
    for (const file of [
      "peritumia-sources.zip",
      "peritumia-sources.zip.sha256",
    ]) {
      await expect(release.locator(`a[href="/${file}"][download]`)).toHaveCount(
        1,
      );
    }
    await expect(
      page.locator(
        'a[href*="/releases/"], a[href*="hub.docker.com"], .analytics-consent',
      ),
    ).toHaveCount(0);
    await page
      .locator("#installation")
      .getByRole("link", { name: "Ouvrir l’application" })
      .click();
    await expect(page).toHaveURL(/\/app$/);
  }
  const api = context.request;
  const initial = await api.get("/api/auth/me", { headers });
  expect(initial.status()).toBe(401);
  expect(
    (await initial.json()).firstAccount,
    "L’installation de test doit être neuve",
  ).toBe(true);
  const account = {
    name: "Installation test",
    email: `docker-${randomUUID()}@example.test`,
    password: randomUUID(),
  };
  expect(
    (await api.post("/api/auth/register", { headers, data: account })).status(),
  ).toBe(201);
  expect(
    (
      await api.post("/api/account/onboarding", {
        headers,
        data: { step: 0, status: "deferred" },
      })
    ).ok(),
  ).toBeTruthy();
  expect(
    (
      await api.get("/api/state", {
        headers: { ...headers, Origin: "https://untrusted.example" },
      })
    ).status(),
  ).toBe(403);
  expect((await api.get("/api/state")).status()).toBe(403);
  expect(
    (
      await api.post("/api/keys", {
        headers,
        data: { provider: "openai", key: `sk-test-${randomUUID()}` },
      })
    ).ok(),
  ).toBeTruthy();
  const security = async (url: string) => {
    const response = await api.get(url + "/api/security/storage", { headers });
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    const info = await response.json();
    expect(info).toEqual({
      encrypted: true,
      engine: expect.stringContaining("SQLCipher"),
      mode: "automatic",
      initializedAt: expect.any(String),
      rotatedAt: expect.any(String),
      recoveryId: expect.stringMatching(/^[0-9a-f]{96}$/),
      profile: expect.stringContaining("ML-KEM-1024"),
    });
    return info;
  };
  const initialProtection = await security(baseURL!);
  expect(initialProtection.rotatedAt).toBe("");
  const draft = await (
    await api.post("/api/drafts", {
      headers,
      data: {
        title: "Document installation",
        matterId: "",
        html: "<p>Contenu avant sauvegarde.</p>",
      },
    })
  ).json();
  const analytics: string[] = [];
  page.on("request", (r) => {
    if (/vercel-insights|_vercel\/insights/.test(r.url()))
      analytics.push(r.url());
  });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    document.addEventListener("securitypolicyviolation", (event) => {
      if (event.effectiveDirective.startsWith("script-src")) {
        document.documentElement.dataset.blockedScript =
          event.effectiveDirective;
      }
    });
  });
  const openDocument = async (url: string) => {
    await page.goto(`${url}/app`);
    await page
      .getByRole("button", { name: "Mes documents", exact: true })
      .click();
    await page
      .locator(".document-preview")
      .filter({ hasText: draft.title })
      .click();
    await expect(
      page.getByText("Euro-Office connecté", { exact: true }),
    ).toBeVisible({ timeout: 90000 });
    expect(
      await page.locator("html").getAttribute("data-blocked-script"),
    ).toBeNull();
  };
  const exportedWord = async () => {
    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exporter en Word" }).click();
    return (
      await mammoth.extractRawText({
        path: (await (await downloading).path())!,
      })
    ).value;
  };
  await openDocument(baseURL!);
  await page.frameLocator(".office-frame iframe").locator("#area_id").focus();
  await page.keyboard.insertText("Texte saisi dans Docker. ");
  const [save] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        /^\/api\/office\/sessions\/[^/]+\/save$/.test(
          new URL(r.url()).pathname,
        ),
      { timeout: 60000 },
    ),
    page.getByRole("button", { name: "Enregistrer", exact: true }).click(),
  ]);
  expect(save.status(), "Enregistrement Word sur le serveur").toBe(200);
  expect((await save.json()).html).toContain("Texte saisi dans Docker.");
  await expect(
    page.getByText("Document enregistré", { exact: true }),
  ).toBeVisible({ timeout: 60000 });
  expect(await exportedWord()).toContain("Texte saisi dans Docker.");
  const pdf = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter en PDF" }).click();
  expect(
    (await readFile((await (await pdf).path())!)).subarray(0, 4).toString(),
  ).toBe("%PDF");
  await page.goto("about:blank");
  await maintenance(originalEnv!, "backup", backup!);
  await expect
    .poll(
      async () => {
        try {
          return (await api.get(`${baseURL}/healthz`)).status();
        } catch {
          return 0;
        }
      },
      { timeout: 60000 },
    )
    .toBe(200);
  expect((await api.get("/api/auth/me", { headers })).status()).toBe(401);
  expect(
    (await api.post("/api/auth/login", { headers, data: account })).ok(),
  ).toBeTruthy();
  expect(
    (await (await api.get("/api/state", { headers })).json()).drafts.some(
      (d: any) => d.id === draft.id,
    ),
  ).toBeTruthy();
  // The API can be ready while the editor is still starting. Verify that
  // backup restarted Word before asking Compose to stop the stack again.
  await expect
    .poll(
      async () => {
        const status = await api.get("/api/office/status", { headers });
        return status.ok() && (await status.json()).ready;
      },
      {
        message: "Disponibilité d’Euro-Office après la sauvegarde",
        intervals: [1000, 2000, 3000],
        timeout: 120000,
      },
    )
    .toBe(true);
  await openDocument(baseURL!);
  expect(await exportedWord()).toContain("Texte saisi dans Docker.");
  await page.goto("about:blank");
  await maintenance(originalEnv!, "stop");
  const kit = process.env.PERITUMIA_RECOVERY_FILE!;
  await maintenance(originalEnv!, "recovery-check", kit);
  await maintenance(originalEnv!, "rotate-key");
  await maintenance(originalEnv!, "recovery-check", kit);
  await maintenance(restoreEnv!, "check-backup", backup!, kit);
  await maintenance(restoreEnv!, "restore", backup!, kit);
  // A second restore must refuse to overwrite the now-populated destination.
  await expect(
    maintenance(restoreEnv!, "restore", backup!, kit),
  ).rejects.toThrow();
  await maintenance(restoreEnv!, "up");
  expect(
    (
      await api.post(`${restoredURL}/api/auth/login`, {
        headers,
        data: account,
      })
    ).ok(),
  ).toBeTruthy();
  expect(
    (await (await api.get(`${restoredURL}/api/status`, { headers })).json())
      .keys.openai.personal,
  ).toBe(true);
  const restored = await security(restoredURL);
  expect(restored.recoveryId).toBe(initialProtection.recoveryId);
  expect(restored.initializedAt).toBe(initialProtection.initializedAt);
  expect(Date.parse(restored.rotatedAt)).toBeGreaterThan(
    Date.parse(restored.initializedAt),
  );
  await openDocument(restoredURL);
  expect(await exportedWord()).toContain("Texte saisi dans Docker.");
  await page.screenshot({ path: "test-results/docker-restored-editor.png" });
  expect(analytics).toEqual([]);
});
