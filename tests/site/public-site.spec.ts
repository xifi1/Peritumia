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
    .getByRole("navigation", { name: "Navigation du site" })
    .getByRole("link", { name: "Installer Peritumia", exact: true })
    .click();
  await expect(page).toHaveURL(/#installation$/);
  const release = page.getByRole("complementary", {
    name: "Disponibilité du code",
  });
  await expect(release).toContainText("Préversion · v0.1.0-beta.8");
  await expect(release).toContainText("quatre images Docker");
  await expect(
    release.getByRole("link", { name: "Guide de migration" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/xifi1/Peritumia/blob/v0.1.0-beta.8/docs/beta8.md",
  );
  await expect(
    release.getByRole("link", { name: "Archive et empreinte SHA-256" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.8",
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
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.getByRole("main").locator('a[href="/demo"]').click();
  await expect(page).toHaveTitle("Démo de comparaison de contrats | Peritumia");
});

test("Site public : routes inconnues, API et fichiers privés absents", async ({
  request,
}) => {
  for (const path of [
    "/api/auth/me",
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
      await expect(page.locator("main")).toContainText("Mert Ozgur");
      await expect(
        page.locator('main a[href="mailto:admin@peritumia.fr"]'),
      ).toBeVisible();
    }
    if (path === "/confidentialite") {
      const notice = page.getByRole("main");
      await expect(notice.locator('time[datetime="2026-12-12"]')).toBeVisible();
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

test("Démo publique : six clauses, sources du dossier et choix d’installation", async ({
  page,
}) => {
  const { readFile } = await import("node:fs/promises");
  const sources = await Promise.all(
    ["a", "b"].map((version) =>
      readFile(
        `tests/fixtures/qualification/03-comparaison/version-${version}.md`,
        "utf8",
      ),
    ),
  );
  const apiRequests: string[] = [];
  page.on("request", (req) => {
    if (new URL(req.url()).pathname.startsWith("/api/"))
      apiRequests.push(req.url());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await page
    .getByRole("link", { name: "Explorer le dossier démo", exact: true })
    .click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page).toHaveTitle("Démo de comparaison de contrats | Peritumia");
  const clauses = [
    "Prix",
    "Paiement",
    "Assistance",
    "Responsabilité",
    "Fin du contrat",
    "Réversibilité",
  ];
  for (const [i, clause] of clauses.entries()) {
    await expect(
      page.getByRole("button", { name: `${i + 1}. ${clause}`, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    const extracts = page.locator("#comparison article");
    for (const [v, source] of sources.entries()) {
      const excerpt = source
        .split(`## ${i + 1}. ${clause}\n`)[1]
        ?.split("\n")[0];
      if (excerpt) {
        await expect(extracts.nth(v).locator("blockquote")).toHaveText(excerpt);
      } else {
        expect([i, v]).toEqual([5, 1]);
        await expect(extracts.nth(v)).toContainText("Clause absente");
      }
    }
    if (i < clauses.length - 1)
      await page.getByRole("button", { name: "Clause suivante" }).click();
  }
  await page.getByRole("button", { name: "Précédente" }).click();
  await expect(page.locator("#comparison")).toContainText("Le préavis");
  await page.getByRole("button", { name: "4. Responsabilité" }).click();
  await expect(page.locator("#comparison")).toContainText("1 440 euros");
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.setViewportSize({ width: 320, height: 750 });
  await page.goto("/demo/");
  await page.reload();
  await page.getByLabel("Clause à comparer").selectOption("5");
  await page.getByRole("link", { name: "Installer Peritumia" }).click();
  await expect(page).toHaveURL(/\/#installation$/);
  await expect(page.getByLabel("Commandes d’installation")).toHaveCount(0);
  await page.getByRole("radio", { name: "Sur le serveur du cabinet" }).check();
  await expect(page.getByLabel("Initialisation du serveur")).toBeVisible();
  await page.getByRole("radio", { name: "Sur mon ordinateur" }).check();
  await expect(
    page.getByText(/Décompressez l’archive source légère/),
  ).toBeVisible();
  await expect(page.getByLabel("Commandes d’installation")).toBeVisible();
  await expect(page.getByLabel("Initialisation du serveur")).toHaveCount(0);
  expect(apiRequests).toEqual([]);
});
