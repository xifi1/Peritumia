import { cabinetTest as test, expect, type Page } from "./fixtures";

async function openCenter(page: Page) {
  await page.goto("/app");
  await page.getByRole("button", { name: "Paramètres", exact: true }).click();
  await page.getByRole("button", { name: "Sécurité", exact: true }).click();
  const center = page.locator(".sc");
  const cards = center.locator(".sc-overview");
  const menu = center.getByRole("group", { name: "Vues de sécurité" });
  await expect(cards).toBeVisible();
  return { center, cards, menu };
}

test("Sécurité · les raccourcis ouvrent la bonne vue et les alertes filtrent le journal", async ({
  page,
}) => {
  const { center, cards, menu } = await openCenter(page);
  const button = (name: RegExp) => cards.getByRole("button", { name });
  const journal = center.getByLabel("Filtrer le journal");
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await button(/Alertes en attente/).press("Enter");
    await expect(journal).toBeFocused();
    await expect(journal).toBeInViewport();
    await expect(journal).toHaveValue("alerts");
    await journal.selectOption("ai");
    await expect(center.getByRole("status")).toHaveText(
      "Aucun événement dans cette sélection.",
    );
    await button(/Alertes en attente/).press("Enter");
    await expect(journal).toHaveValue("alerts");
    await button(/Clés d’accès/).press("Enter");
    await expect(
      menu.getByRole("button", { name: "Accès et appareils" }),
    ).toBeFocused();
    await button(/Transmissions IA/).press("Enter");
    await expect(
      center.getByRole("heading", { name: "Connexions et transmissions" }),
    ).toBeFocused();
    const sizes = await center.evaluate((section) => {
      const inputs = Array.from(
        section.querySelectorAll<HTMLInputElement>(
          '.sc-providers input[type="checkbox"]',
        ),
      );
      const controls = Array.from(
        section.querySelectorAll(
          ".sc-actions button,.sc-nav button,.sc-providers label",
        ),
      );
      return {
        target: Math.min(
          ...controls.map((el) => el.getBoundingClientRect().height),
        ),
        checkbox: Math.min(
          ...inputs.map((el) => Math.min(el.clientWidth, el.clientHeight)),
        ),
        overflow: section.scrollWidth - section.clientWidth,
      };
    });
    expect(sizes.overflow).toBeLessThanOrEqual(1);
    expect(sizes.target).toBeGreaterThanOrEqual(width <= 700 ? 44 : 34);
    expect(sizes.checkbox).toBeGreaterThanOrEqual(width <= 700 ? 20 : 18);
    await button(/Sauvegarde/).press("Enter");
    const recovery = center.getByRole("heading", {
      name: "Continuité du cabinet",
    });
    await expect(recovery).toBeFocused();
    await expect(recovery).toBeInViewport();
    await button(/Sauvegarde/).press("Enter");
    await expect(recovery).toBeFocused();
    await menu.getByRole("button", { name: "Journal" }).press("Enter");
    await expect(journal).toHaveValue("all");
  }
});

test("Sécurité · le clavier suit les actualisations, les erreurs et la reprise du chiffrement", async ({
  page,
}) => {
  const { center } = await openCenter(page);
  await page.setViewportSize({ width: 320, height: 780 });
  const refresh = center.getByRole("button", { name: "Actualiser la revue" });
  const storage = center.getByRole("button", {
    name: "Actualiser",
    exact: true,
  });
  await expect(storage).toBeVisible();
  for (const [button, path] of [
    [refresh, "center"],
    [storage, "storage"],
  ] as const) {
    const response = page.waitForResponse("**/api/security/" + path);
    await button.press("Enter");
    await response;
    await expect(button).toBeEnabled();
    await expect(button).toBeFocused();
  }
  await page.route(
    "**/api/security/storage",
    (r) => r.fulfill({ status: 503, json: { error: "Indisponible" } }),
    { times: 1 },
  );
  await storage.press("Enter");
  const retry = center.getByRole("button", { name: "Réessayer" });
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await expect(storage).toBeFocused();
  await page.route(
    "**/api/security/center",
    (r) => r.fulfill({ status: 503, json: { error: "Revue indisponible" } }),
    { times: 1 },
  );
  await refresh.press("Enter");
  await expect(center.getByText("Revue indisponible")).toBeFocused();
  await refresh.press("Enter");
  await expect(refresh).toBeFocused();
  await expect(center.getByText("Revue indisponible")).toHaveCount(0);
});

test("Sécurité · sélection, reprise et validation explicite du suivi d’une mesure", async ({
  page,
}) => {
  let submissions = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/security/check")) submissions++;
  });
  const { center, menu } = await openCenter(page);
  await page.setViewportSize({ width: 320, height: 780 });
  const controls = menu.getByRole("button", { name: "Contrôles" });
  await controls.press("Enter");
  const items = center.getByRole("group", { name: "Mesures" });
  const row = items.getByRole("button", {
    name: /13 · Authentification forte/,
  });
  await row.press("Enter");
  const heading = center.getByRole("heading", {
    name: "Authentification forte",
    exact: true,
  });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  const state = center.getByRole("combobox", { name: "État", exact: true });
  await expect(state).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(state).toBeFocused();
  await state.selectOption("active");
  await expect(center.getByText("Brouillon enregistré")).toBeVisible();
  await menu.getByRole("button", { name: "Journal" }).click();
  await controls.click();
  await row.press("Enter");
  await expect(state).toHaveValue("active");
  await expect(row).toContainText("À vérifier");
  expect(submissions).toBe(0);
  const owner = center.getByLabel("Responsable", { exact: true });
  const save = center.getByRole("button", { name: "Enregistrer le suivi" });
  await state.selectOption("excepted");
  await save.click();
  await expect(owner).toBeFocused();
  expect(submissions).toBe(0);
  await state.selectOption("active");
  await save.click();
  await expect(center.getByText("Suivi enregistré.")).toBeFocused();
  await expect(row).toContainText("En cours");
  expect(submissions).toBe(1);
});

test("Sécurité · une autre saisie empêche de valider le suivi puis se recharge sans envoi", async ({
  page,
}) => {
  const { center, menu } = await openCenter(page);
  const checks = menu.getByRole("button", { name: "Contrôles" });
  const owner = center.getByLabel("Responsable", { exact: true });
  const save = center.getByRole("button", { name: "Enregistrer le suivi" });
  let submissions = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/security/check")) submissions++;
  });
  await checks.click();
  await expect(owner).toBeEnabled();
  const key = "security-control-01-new";
  await page.route("**/api/input-drafts", async (r) => {
    if (
      r.request().method() === "POST" &&
      r.request().postDataJSON().key === key
    ) {
      await r.fulfill({ status: 409, json: { error: "Brouillon modifié." } });
    } else await r.continue();
  });
  await owner.fill("Saisie de cet onglet");
  await save.click();
  const warning = center.getByText(/Brouillon modifié dans un autre onglet/);
  await expect(warning).toBeVisible();
  const reload = warning.getByRole("button", {
    name: "Recharger la version enregistrée",
  });
  await expect(reload).toBeFocused();
  await expect(owner).toHaveValue("Saisie de cet onglet");
  expect(submissions).toBe(0);
  let release!: () => void;
  const wait = new Promise<void>((done) => {
    release = done;
  });
  await page.route("**/api/input-drafts?*", async (r) => {
    await wait;
    await r.fulfill({
      json: {
        drafts: [
          {
            key,
            revision: 1,
            values: {
              fields: { owner: "Autre onglet", evidence: "", due: "" },
            },
          },
        ],
      },
    });
  });
  page.once("dialog", (d) => d.accept());
  try {
    await reload.press("Enter");
    await expect(owner).toBeDisabled();
    await expect(save).toBeDisabled();
    expect(submissions).toBe(0);
  } finally {
    release();
  }
  await expect(owner).toHaveValue("Autre onglet");
  await expect(owner).toBeEnabled();
  await expect(save).toBeEnabled();
  await expect(warning).toHaveCount(0);
  expect(submissions).toBe(0);
});
