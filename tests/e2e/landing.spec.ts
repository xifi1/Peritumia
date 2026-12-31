import { test, expect } from "@playwright/test";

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
  await page
    .locator(".lp-hero-aside")
    .getByRole("link", { name: "Installer Peritumia" })
    .click();
  await expect(page).toHaveURL(/#installation$/);
  await expect(
    page.getByRole("heading", { name: "Installez votre espace de travail." }),
  ).toBeInViewport();
  const release = page.getByRole("complementary", {
    name: "Disponibilité du code",
  });
  await expect(release).toContainText("Préversion · 0.1.0-rc.4");
  await expect(release).toContainText(
    "Restaurez une sauvegarde sur une copie isolée, vérifiez les accès du lecteur et rouvrez un courrier dans Word.",
  );
  await expect(
    release.getByRole("link", { name: "Guide de la RC4" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/xifi1/Peritumia/blob/main/docs/rc4.md",
  );
  await expect(page.locator(".lp-providers")).toContainText(
    "Aucun modèle n’est présélectionné",
  );
  await expect(release).toContainText(
    "Le code original est sous licence AGPL-3.0-only",
  );
  await expect(
    release.getByRole("link", { name: "Dépôt GitHub" }),
  ).toHaveAttribute("href", "https://github.com/xifi1/Peritumia");
  await expect(
    release.getByRole("link", { name: "Image Docker Hub · RC4" }),
  ).toHaveAttribute(
    "href",
    "https://hub.docker.com/r/xifi1/peritumia/tags?name=0.1.0-rc.4",
  );
  await page.getByRole("radio", { name: "Sur mon ordinateur" }).check();
  await expect(
    page.getByRole("link", { name: "clonage léger" }),
  ).toHaveAttribute("href", "https://github.com/xifi1/Peritumia#lancer");
  const kit =
    "https://github.com/xifi1/Peritumia/releases/download/v0.1.0-rc.4/peritumia-0.1.0-rc.4-compose.tar.gz";
  await expect(
    page.getByRole("link", { name: "kit Compose RC4", exact: true }),
  ).toHaveAttribute("href", kit);
  await expect(
    page.getByRole("link", { name: "empreinte SHA-256", exact: true }),
  ).toHaveAttribute("href", kit + ".sha256");
  await expect(page.locator(".lp-install-options")).toContainText(
    "Dans l’archive source du tag v0.1.0-rc.4, omettez --docker-hub pour construire la RC4. Cette option y sélectionne encore la RC3.",
  );
  await expect(
    page.getByRole("link", { name: "Guide d’installation locale" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/xifi1/Peritumia/blob/main/docs/installation.md",
  );
  await expect(page.getByLabel("Commandes d’installation")).toHaveText(
    "./scripts/peritumia.sh install --docker-hub",
  );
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
    .getByRole("link", { name: "Installation", exact: true })
    .click();
  await expect(
    page.getByRole("navigation", { name: "Navigation du site" }),
  ).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Installez votre espace de travail." }),
  ).toBeInViewport();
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
