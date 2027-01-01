import { test, expect } from "@playwright/test";
import manifest from "../../package.json" with { type: "json" };

test("Landing : présentation sans données privées, onglets et accès au pilote", async ({
  page,
}) => {
  const errors: string[] = [];
  const apiRequests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      apiRequests.push(request.url());
  });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "L’IA juridique,dans votre environnement.",
  );
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(page.locator(".lp-hero-aside .lp-button")).toBeInViewport();
  }
  await page.screenshot({
    path: "test-results/landing-light-desktop.png",
    fullPage: true,
  });
  const actions = page.locator(".lp-hero-aside");
  await expect(
    actions.getByRole("link", { name: "Ouvrir l’application" }),
  ).toHaveAttribute("href", "/app");
  await expect(
    actions.getByRole("link", { name: "Explorer la démo" }),
  ).toHaveAttribute("href", "/demo");
  await expect(page.locator(".lp-hero .lp-eyebrow")).toContainText(
    `Version ${manifest.version}`,
  );
  await expect(
    page.locator(
      '.analytics-consent, a[href*="/releases/"], a[href*="hub.docker.com"], a[href^="/peritumia-sources.zip"]',
    ),
  ).toHaveCount(0);
  await expect(page.locator(".lp-providers")).toContainText(
    "Aucun modèle n’est présélectionné",
  );
  await page
    .getByRole("navigation", { name: "Navigation du site" })
    .getByRole("link", { name: "Premiers pas", exact: true })
    .click();
  await expect(page).toHaveURL(/#installation$/);
  const section = page.locator("#installation");
  await expect(section.getByRole("heading", { level: 2 })).toBeInViewport();
  await expect(section.getByRole("radio")).toHaveCount(0);
  await expect(section).not.toContainText("--docker-hub");
  const release = section.getByRole("complementary", {
    name: "Version et sources",
  });
  await expect(release).toContainText(
    `Version installée · ${manifest.version}`,
  );
  await expect(release).toContainText("AGPL-3.0-only");
  await expect(
    release.getByRole("link", { name: "Licence et notices" }),
  ).toHaveAttribute("href", "/licence");
  await expect(
    section.getByRole("link", { name: "Ouvrir l’application" }),
  ).toHaveAttribute("href", "/app");
  await page.getByRole("link", { name: "La plateforme", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Tout le fil de votre travail." }),
  ).toBeInViewport();
  await page.getByRole("tab", { name: "Analyser", exact: true }).click();
  await expect(page.getByRole("tabpanel")).toContainText(
    "Quelle version retenir ?",
  );
  await page
    .getByRole("tab", { name: "Analyser", exact: true })
    .press("ArrowRight");
  await expect(
    page.getByRole("tab", { name: "Rédiger", exact: true }),
  ).toBeFocused();
  await expect(page.getByRole("tabpanel")).toContainText(
    "Du modèle à l’acte relu.",
  );
  await page.getByRole("tab", { name: "Rédiger", exact: true }).press("Home");
  await expect(
    page.getByRole("tab", { name: "Rechercher", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await page
    .getByText("Comment sont traités les documents ?", { exact: true })
    .click();
  await expect(page.locator("details[open]")).toContainText(
    "Euro-Office configurée reçoit le document complet et conserve un cache de travail",
  );
  await expect(page.locator("details[open]")).toContainText(
    "ni le journal de sécurité, ni les copies éventuelles chez un prestataire",
  );
  expect(apiRequests).toEqual([]);
  expect(errors).toEqual([]);
  await page
    .locator(".lp-start")
    .getByRole("link", { name: "Ouvrir l’application" })
    .click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("heading", { name: "Bienvenue" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Bienvenue" })).toBeVisible();
});

test("Landing mobile : menu, retour, thèmes et images sans débordement", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(
    page.getByRole("navigation", { name: "Navigation du site" }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await expect(
    page.getByRole("navigation", { name: "Navigation du site" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Ouvrir le menu" }),
  ).toBeFocused();
  await expect(
    page.getByRole("navigation", { name: "Navigation du site" }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page
    .getByRole("navigation", { name: "Navigation du site" })
    .getByRole("link", { name: "Premiers pas", exact: true })
    .click();
  await expect(
    page.getByRole("navigation", { name: "Navigation du site" }),
  ).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Accédez à votre espace de travail." }),
  ).toBeInViewport();
  const installation = page.locator("#installation");
  await expect(installation).toContainText(
    `Version installée · ${manifest.version}`,
  );
  await expect(installation).not.toContainText("kit Compose");
  await expect(
    installation.getByRole("link", { name: "Ouvrir l’application" }),
  ).toHaveAttribute("href", "/app");
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page
    .getByRole("link", { name: "Questions fréquentes", exact: true })
    .click();
  await expect(
    page.getByRole("navigation", { name: "Navigation du site" }),
  ).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Quelques précisions." }),
  ).toBeInViewport();
  await page
    .getByText("Puis-je utiliser Peritumia dès maintenant ?", { exact: true })
    .click();
  await expect(page.locator("details[open]")).toContainText(
    "l’application en mode test",
  );
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: "test-results/landing-light-mobile.png",
    fullPage: true,
  });
  const light = await page
    .locator(".lp")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  expect(
    await page
      .locator(".lp")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  ).not.toBe(light);
  await page.screenshot({
    path: "test-results/landing-dark-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({
    path: "test-results/landing-dark-desktop.png",
    fullPage: true,
  });
  await page.locator(".lp-tour-image").scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      page
        .locator(".lp img")
        .evaluateAll((imgs) =>
          imgs.every(
            (image) =>
              (image as HTMLImageElement).complete &&
              (image as HTMLImageElement).naturalWidth > 0,
          ),
        ),
    )
    .toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page
    .getByRole("navigation", { name: "Navigation du site" })
    .getByRole("link", { name: "Ouvrir l’application" })
    .click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("heading", { name: "Bienvenue" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "dans votre environnement.",
  );
});

test("Depuis la démo, les premiers pas ramènent à la version de cette installation", async ({
  page,
}) => {
  await page.goto("/demo");
  await expect(page.locator('a[href="/app"]')).toHaveCount(0);
  await page
    .getByRole("link", { name: "Votre installation", exact: true })
    .click();
  await expect(page).toHaveURL(/\/#installation$/);
  const section = page.locator("#installation");
  await expect(section.getByRole("heading", { level: 2 })).toBeInViewport();
  await expect(section).toContainText(
    `Version installée · ${manifest.version}`,
  );
  await section.getByRole("link", { name: "Ouvrir l’application" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("heading", { name: "Bienvenue" })).toBeVisible();
});
