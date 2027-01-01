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
  await expect(
    page.locator('a[href="/app"], a[href^="/peritumia-sources.zip"]'),
  ).toHaveCount(0);
  await expect(
    page.getByRole("complementary", { name: "Version et sources" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "dans votre environnement.",
  );
  await expect(
    page.getByRole("link", { name: "Ouvrir l’application" }),
  ).toHaveCount(0);
  await expect(page.locator('a[href="/app"]')).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "Navigation du site" })
    .getByRole("link", { name: "Installer Peritumia", exact: true })
    .click();
  await expect(page).toHaveURL(/#installation$/);
  const release = page.getByRole("complementary", {
    name: "Disponibilité du code",
  });
  await expect(release).toContainText("Préversion · 0.1.0-rc.5");
  await expect(release).toContainText(
    "Sur une copie isolée, vérifiez les accès du lecteur et rouvrez une lettre dans Word après restauration.",
  );
  await expect(release).toContainText("Essayez la RC5 sur un dossier fictif");
  await expect(release).toContainText(
    "Installez la RC5 avec le kit Compose ou depuis les sources.",
  );
  await expect(
    release.getByRole("link", { name: "Guide de la RC5" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/xifi1/Peritumia/blob/main/docs/rc5.md",
  );
  await expect(release).toContainText(
    "La saisie des versements reste réservée au cabinet d’essai",
  );
  await expect(
    release.getByRole("link", { name: "explorez les onze simulations" }),
  ).toHaveAttribute("href", "/demo#parcours");
  await expect(
    release.getByRole("link", { name: "Image Docker Hub · RC5" }),
  ).toHaveAttribute(
    "href",
    "https://hub.docker.com/r/xifi1/peritumia/tags?name=0.1.0-rc.5",
  );
  await expect(
    release.getByRole("link", { name: "Fiche d’essai RC5" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/xifi1/Peritumia/blob/main/docs/recette-rc5.md",
  );
  await expect(
    release.getByRole("link", { name: "Guide de migration" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/xifi1/Peritumia/blob/main/docs/rc5.md#passer-de-la-rc4-à-la-rc5",
  );
  await expect(
    release.getByRole("link", { name: "Sources RC5 et empreinte SHA-256" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-rc.5",
  );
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
  await expect(page.locator("details[open]")).toContainText(
    "aucun envoi ni paiement",
  );
  await expect(page.locator(".lp-providers")).toContainText(
    "secret professionnel",
  );
  await expect(page.locator(".lp-providers")).toContainText(
    "Aucun modèle n’est présélectionné",
  );
  await page
    .getByText("Faut-il un abonnement à une IA ?", { exact: true })
    .click();
  await expect(
    page.getByText(
      "Peritumia ne passe jamais automatiquement d’un mode à l’autre",
    ),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Données et services externes" })
    .click();
  await expect(page.locator("#cabinet h2")).toBeInViewport();
  await expect(page.locator("#cabinet")).toContainText(
    "Le nom déclaré ne garantit pas",
  );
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

test("Catalogue public : accès depuis l’aperçu, sommaire et lien profond", async ({
  page,
}) => {
  const apiRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      apiRequests.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await page
    .getByRole("main")
    .getByRole("link", { name: "Voir toutes les fonctionnalités" })
    .click();
  await expect(page).toHaveURL(/\/fonctionnalites$/);
  await expect(page).toHaveTitle("Fonctionnalités | Peritumia");
  await expect(
    page.getByRole("heading", {
      name: "Les fonctionnalités de Peritumia",
      level: 1,
    }),
  ).toBeVisible();
  await expect(page.getByRole("main")).toContainText(/clausier/i);
  const sections = page
    .getByRole("navigation", { name: "Sommaire des fonctionnalités" })
    .getByRole("link");
  const anchors = await sections.evaluateAll((links) =>
    links.map((link) => link.getAttribute("href")),
  );
  expect(anchors.length).toBeGreaterThan(1);
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const [index, hash] of anchors.entries()) {
    expect(hash).toMatch(/^#.+/);
    await sections.nth(index).click();
    await expect.poll(() => new URL(page.url()).hash).toBe(hash);
    await expect(page.locator(":target")).toBeInViewport();
    await expect(sections.nth(index)).toHaveAttribute(
      "aria-current",
      "location",
    );
  }
  await page.goto("/");
  const lastAnchor = anchors.at(-1)!;
  const lastSection = page.locator(lastAnchor);
  await page.goto(`/fonctionnalites/${lastAnchor}`);
  await expect(lastSection).toBeInViewport();
  await page.reload();
  await expect(page).toHaveTitle("Fonctionnalités | Peritumia");
  await expect(lastSection).toBeInViewport();
  await expect(page.locator('a[href="/app"]')).toHaveCount(0);
  expect(apiRequests).toEqual([]);
});

test("Catalogue mobile : accès depuis la navigation et lecture à largeur réduite", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 750 });
  await page.goto("/");
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page
    .getByRole("navigation", { name: "Navigation du site" })
    .getByRole("link", { name: "Fonctionnalités", exact: true })
    .click();
  await expect(page).toHaveURL(/\/fonctionnalites$/);
  await expect(
    page.getByRole("heading", {
      name: "Les fonctionnalités de Peritumia",
      level: 1,
    }),
  ).toBeVisible();
  const search = page.getByRole("searchbox", {
    name: "Rechercher une fonctionnalité",
  });
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (width === 320 || width === 1440) {
      await test.step(`Retour à la recherche à ${width} × 844`, async () => {
        await search.fill("aucunexemple0123456789");
        await page
          .getByRole("button", { name: "Afficher toutes les fonctionnalités" })
          .click();
        await expect(search).toBeFocused();
        await expect(search).toHaveValue("");
        await expect(search).toBeInViewport();
      });
    }
  }
  await page.getByRole("main").locator('a[href="/demo"]').click();
  await expect(page).toHaveTitle("Cabinet de démonstration | Peritumia");
});

test("Site public : routes inconnues, API et fichiers privés absents", async ({
  request,
}) => {
  for (const path of [
    "/api/auth/me",
    "/peritumia-sources.zip",
    "/peritumia-sources.zip.sha256",
    "/depot",
    "/page-inconnue",
    "/.data/peritumia.sqlite",
    "/.env",
    "/server/index.ts",
  ]) {
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(
      404,
    );
  }
});

test("Vercel : anciennes routes app redirigées vers l’installation", async ({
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
      await expect(page.locator("main")).toContainText(
        "aucune facture n’est émise",
      );
      await expect(page.locator("main")).toContainText("Mert Ozgur");
      await expect(
        page.locator('main a[href="mailto:admin@peritumia.fr"]'),
      ).toBeVisible();
    }
    if (path === "/confidentialite") {
      const notice = page.getByRole("main");
      await expect(notice.locator("#demo")).toContainText("données fictives");
      await expect(notice).toContainText(
        "La démo et le catalogue ne chargent pas cet outil",
      );
      await expect(notice.locator('time[datetime="2026-12-15"]')).toBeVisible();
      await expect(notice).toContainText("sa propre notice");
      await expect(notice).toContainText("conservation chez ce prestataire");
      await expect(page.locator('meta[name="referrer"]')).toHaveAttribute(
        "content",
        "no-referrer",
      );
      await expect(notice).toContainText("BOFiP");
      await expect(notice).toContainText("EUR-Lex");
      await expect(notice).toContainText("IMAP");
      await expect(notice).toContainText("Microsoft Graph");
      await expect(notice).toContainText("Judilibre");
      await expect(notice).toContainText("BODACC");
      await expect(notice).toContainText("INPI");
      await expect(notice).not.toContainText(/en cours de finalisation/i);
      await expect(
        notice.locator('a[href="mailto:admin@peritumia.fr"]').first(),
      ).toBeVisible();
      await expect(
        notice.getByRole("link", { name: /réclamation à la CNIL/i }),
      ).toHaveAttribute("href", "https://www.cnil.fr/fr/plaintes");
      await page
        .getByRole("contentinfo")
        .getByRole("button", { name: "Choix de mesure d’audience" })
        .click();
      const choices = page.getByRole("region", {
        name: "Choix de mesure d’audience",
      });
      await choices
        .getByRole("button", { name: "Refuser", exact: true })
        .click();
      await expect(choices).toBeHidden();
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

test("Démo publique : entrée depuis la vitrine et choix d’installation", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await page
    .getByRole("link", { name: "Explorer Peritumia", exact: true })
    .click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page).toHaveTitle("Cabinet de démonstration | Peritumia");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Votre espace de travail",
  );
  await page.setViewportSize({ width: 320, height: 750 });
  await page.goto("/demo/");
  await page.reload();
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page.getByRole("link", { name: "Installer Peritumia" }).click();
  await expect(page).toHaveURL(/\/#installation$/);
  await expect(page.getByLabel("Commandes d’installation")).toHaveCount(0);
  await page.getByRole("radio", { name: "Sur le serveur du cabinet" }).check();
  await expect(
    page.getByRole("link", { name: "clonage léger" }),
  ).toHaveAttribute("href", "https://github.com/xifi1/Peritumia#lancer");
  const kit =
    "https://github.com/xifi1/Peritumia/releases/download/v0.1.0-rc.5/peritumia-0.1.0-rc.5-compose.tar.gz";
  await expect(
    page.getByRole("link", { name: "kit Compose RC5", exact: true }),
  ).toHaveAttribute("href", kit);
  await expect(
    page.getByRole("link", { name: "empreinte SHA-256", exact: true }),
  ).toHaveAttribute("href", kit + ".sha256");
  await expect(page.locator(".lp-install-options")).toContainText(
    "Le kit fixe l’empreinte de l’image RC5.",
  );
  await expect(page.locator(".lp-install-options")).toContainText(
    "Dans l’archive source du tag v0.1.0-rc.5, omettez --docker-hub pour construire la RC5. Cette option y sélectionne encore la RC4.",
  );
  await expect(page.getByLabel("Initialisation du serveur")).toHaveText(
    "./scripts/peritumia-server.sh init --docker-hub",
  );
  await expect(
    page.getByLabel("Vérification et démarrage du serveur"),
  ).toHaveText(
    /peritumia-server\.sh check\s+export PERITUMIA_RECOVERY_FILE=\/\S+\s+\.\/scripts\/peritumia-server\.sh up --manual/,
  );
  await expect(
    page.getByRole("link", { name: "Guide serveur" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/xifi1/Peritumia/blob/main/docs/serveur-cabinet.md",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("radio", { name: "Sur mon ordinateur" }).check();
  await expect(page.getByLabel("Commandes d’installation")).toHaveText(
    "./scripts/peritumia.sh install --docker-hub",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.getByLabel("Initialisation du serveur")).toHaveCount(0);
});
