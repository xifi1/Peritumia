import { test, expect } from "@playwright/test";
import { register } from "./fixtures";
import { mockCustomAI } from "../helpers/mock-custom-ai";
const headers = { "x-peritumia-client": "local" };

test("Connexions Ollama et Open WebUI : enregistrement, modèles, reprise et mobile", async ({
  page,
  context,
}) => {
  await register(context.request, {}, true);
  const mock = await mockCustomAI();
  try {
    await page.goto("/app");
    await page.getByRole("button", { name: "Confirmer mon espace" }).click();
    await page.getByRole("button", { name: /Ollama À connecter/ }).click();
    await page.getByLabel("URL de l’API").fill(mock.url);
    await page
      .getByRole("button", { name: "Enregistrer la connexion" })
      .click();
    await expect(
      page.getByText("Connexion enregistrée pour cet espace."),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Tester et lister les modèles" })
      .click();
    await expect(
      page.getByText(
        "Connexion validée. Choisissez un modèle de texte dans la liste.",
      ),
    ).toBeVisible();
    expect(mock.requests.at(-1)?.authorization).toBeUndefined();
    await page.getByLabel("Modèle de texte").fill("local-test-model");
    await page.getByRole("button", { name: /Open WebUI À connecter/ }).click();
    await page.getByLabel("URL de l’API").fill(mock.url);
    await page
      .getByLabel("Clé API", { exact: true })
      .fill("browser-webui-fake-key");
    await page
      .getByRole("button", { name: "Enregistrer la connexion" })
      .click();
    await expect(
      page.getByRole("button", { name: /Open WebUI Connexion configurée/ }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Tester et lister les modèles" })
      .click();
    await expect(
      page.getByRole("button", { name: "Tester et lister les modèles" }),
    ).toBeEnabled();
    expect(mock.requests.at(-1)?.path).toBe("/api/models");
    expect(mock.requests.at(-1)?.authorization).toBe(
      "Bearer browser-webui-fake-key",
    );
    expect(await page.getByLabel("Clé API", { exact: true }).inputValue()).toBe(
      "",
    );
    expect(
      await page.evaluate(() => JSON.stringify(localStorage)),
    ).not.toContain("browser-webui-fake-key");
    expect(
      await (await context.request.get("/api/status", { headers })).text(),
    ).not.toContain("browser-webui-fake-key");
    await page.screenshot({
      path: "test-results/custom-providers-desktop.png",
      fullPage: true,
      animations: "disabled",
    });
    await page.reload();
    await expect(page.getByLabel("URL de l’API")).toHaveValue(
      mock.url + "/api",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.mouse.move(380, 200);
    await expect(
      page.getByRole("heading", { name: "Connexion Open WebUI" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: "test-results/custom-providers-mobile.png",
      fullPage: true,
      animations: "disabled",
    });
    await page.getByRole("button", { name: /Retirer/ }).click();
    await expect(
      page.getByRole("button", { name: /Open WebUI À connecter/ }),
    ).toBeVisible();
    expect(mock.requests.every((r) => r.path.endsWith("/models"))).toBe(true);
  } finally {
    await mock.close();
  }
});
