import { expect, test } from "@playwright/test";

test("Site public : installation sans compte ni appel API", async ({
  page,
}) => {
  const apiRequests: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      apiRequests.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "dans votre environnement.",
  );
  await expect(
    page.getByRole("link", { name: "Ouvrir l’application" }),
  ).toHaveCount(0);
  await expect(page.locator('a[href="/app"]')).toHaveCount(0);
  await page
    .getByRole("link", { name: "Installer Peritumia", exact: true })
    .click();
  await expect(page).toHaveURL(/#installation$/);
  await expect(
    page.getByRole("heading", { name: "Installez votre espace de travail." }),
  ).toBeInViewport();
  await page
    .getByText("Puis-je utiliser Peritumia dès maintenant ?", { exact: true })
    .click();
  await expect(page.locator("details[open]")).toContainText(
    "il ne propose pas de compte en ligne",
  );
  await expect(page.locator("form")).toHaveCount(0);
  await page.goto("/#installation");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Installez votre espace de travail." }),
  ).toBeInViewport();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  expect(apiRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test("Vercel : anciennes routes app redirigées, API et fichiers privés absents", async ({
  request,
  page,
}) => {
  test.skip(
    !process.env.SITE_TEST_URL,
    "Routage à vérifier sur le déploiement Vercel.",
  );
  for (const path of ["/app", "/app/", "/app/documents"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toBe("/#installation");
  }
  for (const path of [
    "/api/auth/me",
    "/.data/peritumia.sqlite",
    "/.env",
    "/server/index.ts",
  ]) {
    expect((await request.get(path)).status()).toBe(404);
  }
  await page.goto("/app");
  await expect(page).toHaveURL(/\/#installation$/);
  await expect(
    page.getByRole("heading", { name: "Installez votre espace de travail." }),
  ).toBeInViewport();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Installez votre espace de travail." }),
  ).toBeInViewport();
});

test("Footer : pages légales accessibles et rechargeables sur mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await expect(page.locator(".lp-footer-brand")).toHaveCount(0);
  for (const [label, path] of [
    ["Mentions légales", "/mentions-legales"],
    ["Confidentialité", "/confidentialite"],
    ["Licence open source", "/licence"],
  ]) {
    await page
      .getByRole("navigation", { name: "Informations légales" })
      .getByRole("link", { name: label, exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(
      page.getByRole("heading", { name: label, level: 1 }),
    ).toBeVisible();
    await expect(page).toHaveTitle(`${label} | Peritumia`);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: label, level: 1 }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "Informations légales" })
        .getByRole("link", { name: label, exact: true }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (path === "/mentions-legales") {
      await expect(page.locator("main")).toContainText("Mert Ozgur");
      await expect(
        page.locator('main a[href="mailto:admin@peritumia.fr"]'),
      ).toBeVisible();
    }
    if (path === "/licence") {
      await expect(page.locator("main")).toContainText("AGPL-3.0-only");
      await expect(page.locator("main")).toContainText(
        "Copyright © 2026 Mert Ozgur",
      );
      await page
        .getByText("Lire le texte intégral de l’AGPLv3", { exact: true })
        .click();
      await expect(page.locator("pre")).toBeVisible();
      await expect(page.locator("pre")).toContainText(
        "GNU AFFERO GENERAL PUBLIC LICENSE",
      );
      await expect(page.locator("pre")).toContainText(
        "13. Remote Network Interaction",
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  }
  await page.getByRole("link", { name: "Retour au site" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "dans votre environnement.",
  );
});
