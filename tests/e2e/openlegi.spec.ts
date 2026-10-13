import { test, expect, register } from "./fixtures";
import { mockOpenlegi } from "../helpers/mock-openlegi";
const headers = { "x-peritumia-client": "local" };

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
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Sources juridiques", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Openlegi en ligne", exact: true })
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
    await other.getByRole("button", { name: "Supprimer ma connexion" }).click();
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
