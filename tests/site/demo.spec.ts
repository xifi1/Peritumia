import { test, expect, type Page } from "@playwright/test";

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
async function fits(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
}

for (const [platform, shortcut, keys] of [
  ["MacIntel", "⌘ K", "Meta+k"],
  ["Linux x86_64", "Ctrl K", "Control+k"],
]) {
  test(`Cabinet public · raccourci de recherche sans erreur au chargement sur ${platform}`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "platform", { value: platform });
    }, platform);
    await page.goto("/demo");
    const search = page.getByRole("button", {
      name: "Recherche dans tout l’espace",
    });
    const hint = search.locator("kbd");
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(shortcut);
    await page.keyboard.press(keys);
    await expect(page.getByLabel("Recherche locale")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(search).toHaveAttribute("title", `Rechercher · ${shortcut}`);
    expect(errors).toEqual([]);
  });
}

test("Cabinet public · de la question de droit à la décision, à la preuve et à la demande au tribunal", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await page
    .getByRole("link", { name: /Lire l’analyse de l’article 145/ })
    .click();
  await expect(page).toHaveURL(/\/demo#brumes\/assistant\/1$/);
  const analysis = page.getByRole("article");
  await expect(analysis).toContainText("Le transporteur est un tiers");
  const decision = analysis.getByRole("button", { name: /21-18.619/ });
  await decision.click();
  const reader = page.getByRole("dialog");
  await expect(reader).toContainText("les litiges étaient alors distincts");
  const law = reader.getByRole("link", { name: /Lire sur Légifrance/ });
  await expect(law).toHaveAttribute(
    "href",
    "https://www.legifrance.gouv.fr/juri/id/JURITEXT000048283868",
  );
  await expect(law).toHaveAttribute("rel", /noreferrer/);
  await page.keyboard.press("Escape");
  await expect(decision).toBeFocused();
  await analysis
    .getByRole("button", { name: "Pièce n° 8", exact: true })
    .click();
  await expect(reader.locator("mark")).toContainText(
    "observations du conducteur figurent au verso",
  );
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: /Projet de demande de production/ })
    .click();
  await expect(reader).toContainText("Ordonner à Transports Lysandre");
  await reader.getByRole("button", { name: /Pièce n° 7/ }).click();
  await expect(reader).toContainText("assignation au fond");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Ouvrir le dossier" }).click();
  await page.getByRole("button", { name: "Voir les analyses" }).click();
  await page.getByRole("link", { name: /réserves manuscrites/ }).click();
  await expect(analysis).toContainText("L. 133-3");
  await page.keyboard.press("Control+k");
  const query = page.getByLabel("Recherche locale");
  await query.fill("Faurecia II article 1170");
  await page.getByRole("button", { name: /Assistant · Projet Rivage/ }).click();
  await expect(analysis).toContainText("La défense de Zêta");
  await expect(analysis).toContainText("Code civil, art. 1170");
  await page.keyboard.press("Control+k");
  await query.fill("24-14.982");
  await query.press("Enter");
  await expect(analysis).toContainText("24-16.270");
});

test("Cabinet public · les exemples de la vitrine et du catalogue ouvrent la bonne question", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await page
    .getByRole("link", { name: "Lire l’analyse du bail commercial" })
    .click();
  await expect(page.getByRole("article")).toContainText("24-14.982");
  await page.goto("/fonctionnalites");
  await page
    .getByRole("link", { name: "Examiner la réception des travaux" })
    .click();
  await page
    .getByRole("link", { name: /Déterminer la date de réception/ })
    .click();
  await expect(page.getByRole("article")).toContainText("22-22.938");
});

test("Cabinet public · de l’écart à la pièce, puis au document et à ses sources", async ({
  page,
}) => {
  await page.goto("/demo#brumes/analyse/2");
  await expect(page.getByText("Lecture seule", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Solde", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Solde · Montants différents" }),
  ).toBeVisible();
  const delivery = page.getByRole("button", { name: "Livraison", exact: true });
  await delivery.click();
  await expect(page).toHaveURL(/#brumes\/analyse\/1$/);
  await expect(delivery).toBeFocused();
  await page.reload();
  await expect(delivery).toHaveAttribute("aria-pressed", "true");
  const cite = page.getByRole("button", {
    name: /Pièce n° 3 · Bon du transporteur/,
  });
  await cite.click();
  const reader = page.getByRole("dialog");
  await expect(reader.locator("mark")).toContainText(
    "20 novembre 2026 à 09 h 15",
  );
  await reader.getByRole("button", { name: "Suivant" }).click();
  await expect(reader.getByRole("heading")).toContainText(
    "Décompte du restaurant",
  );
  await page.keyboard.press("Escape");
  await expect(reader).toHaveCount(0);
  await expect(cite).toBeFocused();
  await page
    .getByRole("button", { name: "Vue d’ensemble", exact: true })
    .click();
  await page.getByRole("button", { name: /Projet de courrier/ }).click();
  await expect(reader).toContainText("Madame,");
  await reader.getByRole("button", { name: /Pièce n° 2/ }).click();
  await expect(reader).toContainText("Ordre de virement");
  await reader.getByRole("button", { name: "Retour au document" }).click();
  await expect(reader).toContainText("Madame,");
  await reader.getByRole("button", { name: "Fermer" }).click();
  await page
    .getByRole("button", { name: /Photographies des deux tables/ })
    .click();
  await expect(page.locator('[data-selected="true"]')).toContainText(
    "En attente",
  );
  await page.goBack();
  await page.getByRole("button", { name: /Faire relire la réponse/ }).click();
  await expect(page.locator('[data-selected="true"]')).toContainText(
    "Relecture interne",
  );
});

test("Cabinet public · premier clic sur Question suivante avec JavaScript différé", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let release!: () => void;
  const scripts = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/assets/*.js", async (route) => {
    await scripts;
    await route.continue();
  });
  const next = page.getByRole("button", { name: "Question suivante" });
  const previous = page.getByRole("button", { name: "Question précédente" });
  const question = page.getByRole("heading", { name: /article 145/ });
  try {
    await page.goto("/demo", { waitUntil: "commit" });
    await expect(question).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Lire l’analyse", exact: true }),
    ).toHaveAttribute("href", "#brumes/assistant/1");
    await expect(next).toBeDisabled();
    await expect(previous).toBeDisabled();
    await expect(
      page.locator(".visit-feature button:enabled, .visit-top button:enabled"),
    ).toHaveCount(0);
  } finally {
    release();
  }
  // Click as soon as the control is actionable, without waiting for page load.
  await next.click();
  await expect(
    page.getByRole("heading", { name: /plafond de responsabilité/ }),
  ).toBeVisible();
  await previous.click();
  await expect(question).toBeVisible();
  await expect(
    page.locator(".visit-feature button:disabled, .visit-top button:disabled"),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Cabinet public · navigation, recherche locale et modèles sans écriture ni appel externe", async ({
  page,
  baseURL,
}) => {
  const unexpected: string[] = [];
  page.on("pageerror", (error) => unexpected.push(error.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (
      r.method() !== "GET" ||
      url.origin !== new URL(baseURL!).origin ||
      !/^\/(demo|assets\/[^/]+|favicon\.svg)$/.test(url.pathname) ||
      ["xhr", "fetch", "ping"].includes(r.resourceType())
    )
      unexpected.push(r.method() + " " + url.pathname);
  });
  page.on("websocket", () => unexpected.push("websocket"));
  await page.addInitScript(() => {
    localStorage.setItem(
      "peritumia.analytics-consent.v1",
      JSON.stringify({ allowed: true, expires: Date.now() + 86400000 }),
    );
    document.addEventListener(
      "securitypolicyviolation",
      () => (document.body.dataset.violation = "1"),
    );
  });
  await page.goto("/demo");
  const snapshot = () =>
    page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  const before = await snapshot();
  await page.getByRole("button", { name: "Question suivante" }).click();
  await expect(
    page.getByRole("heading", { name: /plafond de responsabilité/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Question précédente" }).click();
  await page.getByRole("link", { name: "Lire l’analyse", exact: true }).click();
  await page.getByRole("button", { name: /art. 145$/ }).click();
  await expect(page.getByRole("dialog")).toContainText("motif légitime");
  await page.keyboard.press("Escape");
  const controls = page.locator(
    'form,textarea,[contenteditable="true"], input:not([type=search]):not([aria-label="Rechercher un dossier"]),a[href^="/app"]',
  );
  await expect(controls).toHaveCount(0);
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  await nav.getByRole("link", { name: "Mes dossiers" }).click();
  const search = page.getByLabel("Rechercher un dossier");
  await search.fill("verriere");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody")).toContainText("La Verrière");
  await search.press("Escape");
  await page.getByRole("button", { name: "Clos", exact: true }).click();
  await page.getByRole("button", { name: /Les Saules/ }).click();
  await expect(page.getByText("Dossier clos", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Tous les dossiers" }).click();
  await expect(
    page.getByRole("table", { name: "Dossiers clos" }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  const query = page.getByLabel("Recherche locale");
  await expect(query).toBeFocused();
  await query.press("ArrowDown");
  await expect(
    page.getByRole("dialog").locator(".visit-result").first(),
  ).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(query).toBeFocused();
  await query.fill("introuvable-fictif-123");
  await expect(page.getByRole("status")).toContainText("Aucun résultat");
  await query.fill("plateaux éclat");
  await query.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("Transports Lysandre");
  await page.keyboard.press("Escape");
  await nav.getByRole("link", { name: "Assistant juridique" }).click();
  await page.getByRole("combobox").selectOption("rivage");
  await expect(page.getByRole("article")).toContainText("Réponse enregistrée");
  await page
    .getByRole("article")
    .getByRole("button", { name: /Pièce n°/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "Prix annuel forfaitaire",
  );
  await page.keyboard.press("Escape");
  await expect(controls).toHaveCount(0);
  await nav.getByRole("link", { name: "Mes documents" }).click();
  await page.getByLabel("Filtrer par titre ou contenu").fill("négociation");
  await expect(
    page.getByRole("button", { name: /Note de négociation/ }),
  ).toBeVisible();
  await nav.getByRole("link", { name: "Modèles juridiques" }).click();
  await page.getByRole("button", { name: "Conseil", exact: true }).click();
  await page.getByLabel("Rechercher un modèle").fill("mission");
  await page.getByRole("link", { name: /Lettre de mission/ }).click();
  await page.locator("summary").first().click();
  await expect(page.locator("details[open] p")).toBeVisible();
  await expect(controls).toHaveCount(0);
  await nav.getByRole("link", { name: "Échéancier" }).click();
  await expect(page.getByRole("article")).toHaveCount(4);
  expect(await snapshot()).toEqual(before);
  await expect(page.locator("body")).not.toHaveAttribute("data-violation", "1");
  expect(unexpected).toEqual([]);
});

test("Cabinet public · lecture mobile, rubriques, pièces et comparaison des versions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/demo");
  await fits(page);
  await page.getByRole("link", { name: "Lire l’analyse", exact: true }).click();
  await expect(heading(page)).toHaveText("Assistant juridique");
  await fits(page);
  await page.getByRole("combobox", { name: "Dossier" }).selectOption("rivage");
  await page
    .getByRole("combobox", { name: "Question de droit" })
    .selectOption("1");
  await page.getByRole("button", { name: /RGPD, art. 28/ }).click();
  await expect(
    page.getByRole("link", { name: /Lire sur EUR-Lex/ }),
  ).toHaveAttribute("href", /#art_28$/);
  await fits(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "Mes dossiers" })
    .click();
  await page.getByRole("button", { name: /Projet Rivage/ }).click();
  await expect(heading(page)).toContainText("Rivage");
  const menu = page.getByRole("button", {
    name: "Toutes les rubriques du dossier",
  });
  await expect(menu.locator("svg")).toBeVisible();
  await menu.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Chronologie" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Chronologie du dossier" }),
  ).toBeVisible();
  await menu.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Analyse" })
    .click();
  const issues = page
    .getByRole("group", { name: "Écarts à examiner" })
    .getByRole("button");
  await expect(issues).toHaveCount(6);
  for (const button of await issues.all()) {
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await fits(page);
  }
  await expect(page.getByRole("article")).toContainText("Clause absente");
  await page
    .getByRole("article")
    .getByRole("button", { name: /Pièce n° 1/ })
    .click();
  await expect(page.getByRole("dialog").locator("mark")).toBeInViewport();
  await page.getByRole("button", { name: "Fermer", exact: true }).click();
  await page.getByRole("button", { name: /^Pièces/ }).click();
  await page.getByLabel("Filtrer par titre ou contenu").fill("export CSV");
  await expect(page.getByRole("button", { name: /Version A/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Version B/ })).toHaveCount(0);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await fits(page);
  }
});
