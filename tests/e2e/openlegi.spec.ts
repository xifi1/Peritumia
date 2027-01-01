import { test, expect, register } from "./fixtures";
import { mockOpenlegi } from "../helpers/mock-openlegi";
const headers = { "x-peritumia-client": "local" };

test("Openlegi · une réponse correspond toujours aux critères affichés", async ({
  page,
}) => {
  await page.route("**/api/legi/status", (route) =>
    route.fulfill({ json: { ready: false } }),
  );
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    const status = await response.json();
    await route.fulfill({
      response,
      json: {
        ...status,
        openlegi: { configured: true, connected: true, tools: 1 },
      },
    });
  });
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  let releaseCancelled!: () => void;
  const cancelled = new Promise<void>((resolve) => {
    releaseCancelled = resolve;
  });
  const queries: string[] = [];
  const bodies: Record<string, unknown>[] = [];
  await page.route("**/api/openlegi/search", async (route) => {
    const { query } = route.request().postDataJSON();
    bodies.push(route.request().postDataJSON());
    queries.push(query);
    if (query === "1217") await delayed;
    if (query === "annuler") await cancelled;
    if (query === "indisponible") {
      await route.fulfill({
        status: 503,
        json: { error: "Recherche temporairement indisponible." },
      });
      return;
    }
    await route.fulfill({
      json: { text: "Réponse fictive " + query, sources: [] },
    });
  });
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Sources juridiques", exact: true })
    .click();
  await page.setViewportSize({ width: 320, height: 800 });
  await page
    .getByRole("button", { name: "Ouvrir la recherche Openlegi" })
    .press("Enter");
  const query = page.getByLabel("Recherche Openlegi");
  const submit = page.getByRole("button", { name: "Rechercher", exact: true });
  const result = page.getByRole("heading", { name: "Résultats Openlegi" });
  await expect(query).toBeFocused();
  await query.fill("1240");
  await submit.press("Enter");
  await expect(result).toBeFocused();
  await expect(result).toBeInViewport();
  await query.fill("1217");
  await expect(result).toHaveCount(0);
  try {
    await submit.press("Enter");
    await expect.poll(() => queries.length).toBe(2);
    await query.fill("1103");
    await expect(submit).toBeEnabled();
    await submit.press("Enter");
    await expect(page.locator(".source-results")).toContainText(
      "Réponse fictive 1103",
    );
  } finally {
    release();
  }
  await page.getByLabel("Nom du code").fill("Code de commerce");
  await expect(result).toHaveCount(0);
  await query.fill("indisponible");
  await submit.press("Enter");
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "Recherche temporairement indisponible." });
  await expect(alert).toBeFocused();
  await page.getByLabel("Fonds documentaire").selectOption("jorf");
  await expect(alert).toHaveCount(0);
  await expect(result).toHaveCount(0);
  await query.fill("publication");
  await submit.press("Enter");
  await expect(result).toBeFocused();
  expect(bodies.at(-1)).toEqual({ query: "publication", kind: "jorf" });
  try {
    await query.fill("annuler");
    await query.press("Enter");
    await expect.poll(() => queries.at(-1)).toBe("annuler");
    await page
      .locator(".source-search")
      .getByRole("button", { name: "Annuler" })
      .press("Enter");
    await expect(query).toBeFocused();
    await expect(submit).toBeEnabled();
  } finally {
    releaseCancelled();
  }
  await expect(query).toHaveValue("annuler");
  await expect(result).toHaveCount(0);
  expect(queries).toEqual([
    "1240",
    "1217",
    "1103",
    "indisponible",
    "publication",
    "annuler",
  ]);
});

test("Openlegi personnel : saisie, import JSON, isolation des navigateurs et suppression", async ({
  page,
  browser,
}) => {
  const mock = await mockOpenlegi();
  const tokenA = "browser-a-secret-test",
    tokenB = "browser-b-secret-test";
  mock.labels.set(tokenA, "Compte A");
  mock.labels.set(tokenB, "Compte B");
  const otherContext = await browser.newContext({
    baseURL: "http://127.0.0.1:5175",
    viewport: { width: 390, height: 844 },
  });
  const other = await otherContext.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  other.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.route("**/api/legi/status", (route) =>
      route.fulfill({ json: { ready: false } }),
    );
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Sources juridiques", exact: true })
      .click();
    const help = page.locator(".legi-import-help");
    await expect(help).toContainText("n’ont pas encore été indexés");
    await expect(help.getByText("npm run legi:import")).toBeHidden();
    await help.getByText("Administration de la bibliothèque LEGI").click();
    await expect(help.getByText("npm run legi:import")).toBeVisible();
    await expect(help.getByText("LEGI_INDEX_PATH")).toBeVisible();
    await help
      .getByRole("button", { name: "Ouvrir la recherche Openlegi" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Connectez votre compte Openlegi" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Rechercher", exact: true }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "Configurer Openlegi" }).click();
    await page.getByLabel("URL du serveur MCP").fill(mock.url);
    await page.getByLabel("Token Openlegi", { exact: false }).fill(tokenA);
    await page.getByRole("button", { name: "Tester et enregistrer" }).click();
    await expect(
      page.getByText("Connexion établie", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Token Openlegi", { exact: false }),
    ).toHaveValue("");
    await expect(page.getByLabel("URL du serveur MCP")).toHaveValue("");
    const statusA = await (
      await page.context().request.get("/api/status", { headers })
    ).json();
    expect(statusA.openlegi.tools).toBe(1);
    expect(JSON.stringify(statusA)).not.toContain(tokenA);
    await page.reload();
    await page
      .getByRole("button", { name: "Sources juridiques", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Openlegi en ligne", exact: true })
      .click();
    await page.getByLabel("Recherche Openlegi").fill("contrat");
    await page.getByRole("button", { name: "Rechercher", exact: true }).click();
    await expect(page.locator(".source-results")).toContainText(
      "Source simulée du Compte A",
    );

    await register(otherContext.request);
    await other.goto("/app");
    await other
      .getByRole("button", { name: "Ouvrir le menu", exact: true })
      .click();
    await other
      .getByRole("button", { name: "Sources juridiques", exact: true })
      .click();
    await other
      .getByRole("button", { name: "Openlegi en ligne", exact: true })
      .click();
    await expect(
      other.getByRole("heading", { name: "Connectez votre compte Openlegi" }),
    ).toBeVisible();
    await other.getByRole("button", { name: "Configurer Openlegi" }).click();
    const fileInput = other.getByLabel(
      "Importer une configuration Openlegi JSON",
    );
    await fileInput.setInputFiles({
      name: "invalid.json",
      mimeType: "application/json",
      buffer: Buffer.from('{"url":"https://example.test", BROKEN'),
    });
    await expect(other.getByRole("alert")).toContainText("JSON valide");
    await fileInput.setInputFiles({
      name: "openlegi.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          mcpServers: {
            openlegi: {
              url: mock.url,
              headers: { Authorization: `Bearer ${tokenB}` },
            },
          },
        }),
      ),
    });
    await expect(other.getByText("Configuration MCP prête")).toBeVisible();
    await expect(other.locator("body")).not.toContainText(tokenB);
    await other.getByRole("button", { name: "Tester et enregistrer" }).click();
    await expect(
      other.getByText("Connexion établie", { exact: true }),
    ).toBeVisible();
    for (const width of [390, 320]) {
      await other.setViewportSize({ width, height: 844 });
      expect(
        await other.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    await other.screenshot({
      path: "test-results/openlegi-personal-mobile.png",
      fullPage: true,
    });
    const statusB = await (
      await otherContext.request.get("/api/status", { headers })
    ).json();
    expect(statusB.openlegi.tools).toBe(1);
    expect(JSON.stringify(statusB)).not.toContain(tokenB);
    const searchB = await otherContext.request.post("/api/openlegi/search", {
      headers,
      data: { query: "contrat" },
    });
    expect((await searchB.json()).text).toContain("Compte B");
    await other
      .getByLabel("URL du serveur MCP")
      .fill(mock.url.replace("/mcp", "/reject"));
    await other.getByLabel("Token Openlegi", { exact: false }).fill(tokenB);
    await other.getByRole("button", { name: "Tester et enregistrer" }).click();
    await expect(other.getByRole("alert")).toContainText(
      "Connexion Openlegi impossible",
    );
    await expect(
      other.getByText("Connexion établie", { exact: true }),
    ).toBeVisible();
    await expect(other.getByRole("alert")).toBeFocused();
    const disconnect = other.getByRole("button", {
      name: "Supprimer ma connexion",
    });
    await disconnect.press("Enter");
    const confirm = other.getByRole("dialog", {
      name: "Supprimer la connexion Openlegi ?",
    });
    await expect(
      confirm.getByRole("button", { name: "Annuler" }),
    ).toBeFocused();
    await other.keyboard.press("Escape");
    await expect(disconnect).toBeFocused();
    await expect(
      other.getByText("Connexion établie", { exact: true }),
    ).toBeVisible();
    // Reach Confirm before the next paint and verify that the initial
    // focus does not return to Cancel between Tab and Enter.
    const now = new Date();
    await other.clock.install({ time: now });
    await other.clock.pauseAt(new Date(now.getTime() + 1000));
    await disconnect.press("Enter");
    await expect(
      confirm.getByRole("button", { name: "Annuler" }),
    ).toBeFocused();
    await other.keyboard.press("Tab");
    const remove = confirm.getByRole("button", {
      name: "Confirmer la suppression",
    });
    await expect(remove).toBeFocused();
    await other.clock.runFor(32);
    await expect(remove).toBeFocused();
    await other.clock.resume();
    const [deletion] = await Promise.all([
      other.waitForResponse(
        (response) =>
          response.request().method() === "DELETE" &&
          new URL(response.url()).pathname === "/api/openlegi/config",
      ),
      other.keyboard.press("Enter"),
    ]);
    expect(deletion.ok()).toBe(true);
    expect(await deletion.json()).toMatchObject({
      configured: false,
      connected: false,
    });
    await expect(
      other.getByText("Aucune connexion configurée", { exact: true }),
    ).toBeVisible();
    await expect(
      other.getByLabel("Token Openlegi", { exact: false }),
    ).toHaveValue("");
    expect(
      (
        await (
          await page.context().request.get("/api/status", { headers })
        ).json()
      ).openlegi.connected,
    ).toBe(true);
    for (const client of [page, other]) {
      const storage = await client.evaluate(() =>
        JSON.stringify({
          local: { ...localStorage },
          session: { ...sessionStorage },
        }),
      );
      expect(storage).not.toContain(tokenA);
      expect(storage).not.toContain(tokenB);
    }
    expect(errors).toEqual([]);
  } finally {
    await page.context().request.delete("/api/openlegi/config", { headers });
    await otherContext.request.delete("/api/openlegi/config", { headers });
    await otherContext.close();
    await mock.close();
  }
});
