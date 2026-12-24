import { cabinetTest as test, expect, type Page } from "./fixtures";

const headers = { "x-peritumia-client": "local" };
const searchButton = (page: Page) => page.locator("button.workspace-finder");
async function command(page: Page, label: string, matterId?: string) {
  await searchButton(page).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Recherche dans l’espace" });
  const field = dialog.getByRole("combobox", { name: /Texte à retrouver/ });
  await expect(field).toBeFocused();
  if (matterId)
    await dialog.locator(".search-fields select").nth(1).selectOption(matterId);
  await field.fill("> " + label);
  await expect(
    dialog.getByRole("listbox").getByRole("option").first(),
  ).toContainText(label);
  await field.press("Enter");
  await expect(dialog).toHaveCount(0);
}
async function prepare(page: Page) {
  const response = await page.request.post("/api/matters", {
    headers,
    data: {
      title: "Affaire Aulne",
      client: "Fictif",
      area: "Civil",
      visibility: "team",
    },
  });
  expect(response.ok()).toBe(true);
  const { id } = await response.json();
  await page.goto("/app");
  await expect(searchButton(page)).toBeVisible();
  return id as string;
}

test("Commandes · ouvrir la bonne page, y compris deux vues du cabinet, et distinguer l’annulation", async ({
  page,
}) => {
  await prepare(page);
  const main = page.getByRole("main");
  for (const [commandName, heading] of [
    ["Mes dossiers", "Mes dossiers"],
    ["Mes documents", "Mes documents"],
    ["Facturation du cabinet", "Clients et cabinet"],
    ["Fiches clients", "Clients et cabinet"],
    ["Compte et équipe", "Paramètres"],
    ["Accueil de l’espace", "Vue d’ensemble"],
  ]) {
    await command(page, commandName);
    await expect(main).toHaveAccessibleName(heading);
    await expect(main).toBeFocused();
  }
  await searchButton(page).press("Enter");
  await page
    .getByRole("dialog")
    .getByLabel("Texte à retrouver ou commande")
    .press("Escape");
  await expect(searchButton(page)).toBeFocused();
});

test("Commandes · retrouver une rubrique déjà active puis utiliser son modèle dans le bon dossier", async ({
  page,
}) => {
  const id = await prepare(page);
  await page.setViewportSize({ width: 320, height: 844 });
  await command(page, "Travaux", id);
  const work = page.locator('[data-current-section="travaux"]');
  await expect(work).toBeVisible();
  await expect(page.locator(".matter-space h1")).toBeFocused();
  await command(page, "Travaux");
  await expect(work).toBeFocused();
  await work.getByRole("searchbox").focus();
  await page.keyboard.press("Meta+k");
  const query = page.getByLabel("Texte à retrouver ou commande");
  await expect(query).toBeFocused();
  await query.fill("> Travaux");
  await query.press("Enter");
  await expect(work).toBeFocused();
  await work.getByRole("button", { name: "Choisir un modèle" }).press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.getByLabel("Rechercher un modèle").fill("note juridique");
  await page
    .locator(".workflow-item")
    .filter({ hasText: /Note juridique/i })
    .first()
    .press("Enter");
  await expect(
    page.getByRole("dialog").getByLabel("Dossier de travail"),
  ).toHaveValue(id);
  const plan = page.getByText("Consulter le plan du modèle", { exact: true });
  await expect(plan).toBeVisible();
  expect((await plan.boundingBox())!.height).toBeGreaterThanOrEqual(36);
});

test("Commandes · une lecture différée ne remplace jamais la destination choisie entre-temps", async ({
  page,
}) => {
  const id = await prepare(page);
  let release!: () => void;
  const wait = new Promise<void>((r) => {
    release = r;
  });
  let started!: () => void;
  const pending = new Promise<void>((r) => {
    started = r;
  });
  let ended!: () => void;
  const complete = new Promise<void>((r) => {
    ended = r;
  });
  await page.route(
    "**/api/state",
    async (route) => {
      const response = await route.fetch();
      started();
      await wait;
      await route.fulfill({ response }).catch(() => {});
      ended();
    },
    { times: 1 },
  );
  try {
    await command(page, "Travaux", id);
    await pending;
    await command(page, "Mes documents");
    await expect(page.getByRole("main")).toHaveAccessibleName("Mes documents");
  } finally {
    release();
  }
  await complete;
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("main")).toHaveAccessibleName("Mes documents");
});

test("Travaux · consulter une conversation et rejoindre les pièces du même dossier sans envoi", async ({
  page,
}) => {
  const id = await prepare(page);
  await page.route("**/api/state", async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    state.conversations = [
      {
        id: "a573f7d1-1b38-4478-8acc-040915868bbc",
        title: "Échange Aulne",
        matterId: id,
        updatedAt: new Date().toISOString(),
        task: "Synthèse",
        messages: [{ role: "user", content: "Relire le bordereau." }],
      },
    ];
    await route.fulfill({ response, json: state });
  });
  await command(page, "Travaux", id);
  await page.locator(".matter-work-row").press("Enter");
  await expect(page.getByLabel("Dossier de la conversation")).toHaveValue(id);
  await expect(page.getByRole("main")).toBeFocused();
  await command(page, "Pièces");
  await expect(page.locator(".matter-space h1")).toHaveText("Affaire Aulne");
  await expect(page.locator('[data-current-section="pieces"]')).toBeVisible();
});
