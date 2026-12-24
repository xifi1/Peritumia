import { cabinetTest as test, expect, type Page } from "./fixtures";

test("Accueil · les raccourcis donnent le clavier à la page ouverte", async ({
  page,
}) => {
  await page.goto("/app");
  const home = page.locator(".home-content");
  const main = page.getByRole("main");
  for (const [label, destination] of [
    ["Pilotage du cabinet", "Pilotage"],
    ["Voir les dossiers", "Mes dossiers"],
    ["Explorer les sources", "Sources juridiques"],
    ["Parcourir les modèles", "Modèles juridiques"],
    ["IA", "Paramètres"],
  ]) {
    const shortcut =
      label === "IA"
        ? home.locator(".composer-caption button")
        : home.getByRole("button", { name: label, exact: true });
    await shortcut.press("Enter");
    await expect(main).toHaveAttribute("aria-label", destination);
    await expect(main).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(main.locator(".workspace-menu-trigger")).toBeFocused();
    if (label === "IA") {
      await main
        .getByRole("button", { name: "Revenir à la demande" })
        .press("Enter");
      await expect(home.locator(".home-composer textarea")).toBeFocused();
    } else {
      await page
        .locator("#workspace-menu")
        .getByRole("button", { name: "Vue d’ensemble", exact: true })
        .press("Enter");
    }
  }
});

test("Administration · relire avant le retrait d’une clé partagée et pouvoir annuler au clavier", async ({
  page,
}) => {
  const writes: unknown[] = [];
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    const status = await response.json();
    await route.fulfill({
      response,
      json: {
        ...status,
        keys: {
          ...status.keys,
          openai: { team: writes.length === 0, personal: false },
        },
      },
    });
  });
  await page.route("**/api/keys", async (route) => {
    writes.push(route.request().postDataJSON());
    await route.fulfill({ json: {} });
  });
  await page.goto("/app");
  await page
    .locator("#workspace-menu")
    .getByRole("button", { name: "Paramètres", exact: true })
    .click();
  await page.locator(".provider-card").filter({ hasText: "OpenAI" }).click();
  await page.getByLabel("Clé API OpenAI", { exact: true }).first().check();
  const remove = page.getByRole("button", {
    name: "Retirer la clé",
    exact: true,
  });
  await page.setViewportSize({ width: 320, height: 820 });
  await remove.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Retirer la clé OpenAI ?" });
  const cancel = dialog.getByRole("button", { name: "Annuler" });
  await expect(cancel).toBeFocused();
  await expect(dialog).toContainText("cabinet");
  await cancel.press("Enter");
  await expect(remove).toBeFocused();
  expect(writes).toEqual([]);
  await remove.press("Enter");
  await dialog
    .getByRole("button", { name: "Confirmer le retrait" })
    .press("Enter");
  await expect(remove).toBeHidden();
  await expect(page.getByPlaceholder("Saisissez votre clé API")).toBeFocused();
  expect(writes).toEqual([
    expect.objectContaining({ provider: "openai", remove: true }),
  ]);
});

async function openUsage(page: Page) {
  const response = await page.request.get("/api/auth/me", {
    headers: { "x-peritumia-client": "local" },
  });
  const { workspace } = await response.json();
  const data = {
    workspaceId: workspace.id,
    month: "2026-12",
    currentMonth: "2026-12",
    previousMonth: "2026-11",
    revision: 1,
    limitCents: 1250 as number | null,
  };
  const writes: unknown[] = [];
  await page.route("**/api/security/ai-usage**", async (route) => {
    const req = route.request(),
      query = new URL(req.url()).searchParams;
    const month = query.get("month") ?? data.currentMonth;
    const index = Number(query.get("page") ?? 0);
    if (req.method() === "POST") {
      const body = req.postDataJSON();
      writes.push(body);
      if (body.revision !== data.revision) {
        await route.fulfill({
          status: 409,
          json: { error: "Actualisez la consommation avant de réessayer." },
        });
        return;
      }
      data.limitCents = body.limitCents;
      data.revision++;
    }
    const entry = {
      id: "essai-" + index,
      provider: "openai",
      mode: "apiKey",
      started: "2026-12-01T10:00:00Z",
      calls: [],
      estimatedNano: 0,
      unpriced: 0,
      partial: 0,
      input: 0,
      output: 0,
      cached: 0,
    };
    await route.fulfill({
      json: {
        ...data,
        month,
        page: index,
        more: index === 0,
        totals: [],
        requests: [entry],
      },
    });
  });
  await page.goto("/app");
  await page
    .locator("#workspace-menu")
    .getByRole("button", { name: "Paramètres", exact: true })
    .click();
  const usage = page.locator(".ai-usage");
  await usage.locator(":scope > summary").press("Enter");
  const amount = usage.getByLabel("Montant mensuel en USD"),
    month = usage.getByLabel("Mois de consommation (UTC)");
  await expect(amount).toHaveValue("12,50");
  const button = (name: string) =>
    usage.getByRole("button", { name, exact: true });
  return { data, writes, amount, month, usage, button };
}

test("Suivi IA · actualiser, paginer et changer de mois sans perdre la saisie", async ({
  page,
}) => {
  const { writes, amount, month, usage, button } = await openUsage(page);
  await page.setViewportSize({ width: 320, height: 820 });
  await amount.fill("8,25");
  const refresh = button("Actualiser");
  await refresh.press("Enter");
  await expect(usage.getByRole("status")).toContainText(
    "Consommation actualisée",
  );
  await expect(refresh).toBeFocused();
  await expect(amount).toHaveValue("8,25");
  for (const name of ["Plus anciennes", "Plus récentes"]) {
    await button(name).press("Enter");
    const first = usage.locator(".ai-usage-request summary").first();
    await expect(first).toBeFocused();
    await expect(first).toBeInViewport();
    await expect(amount).toHaveValue("8,25");
  }
  for (const period of ["2026-11", "2026-12"]) {
    await month.focus();
    await month.selectOption(period);
    await expect(month).toHaveValue(period);
    await expect(month).toBeFocused();
  }
  await expect(amount).toHaveValue("8,25");
  expect(writes).toEqual([]);
  await button("Enregistrer le plafond").press("Enter");
  await expect(usage.getByRole("status")).toContainText(
    "Plafond mensuel enregistré",
  );
  expect(writes).toEqual([
    expect.objectContaining({ revision: 1, limitCents: 825 }),
  ]);
  await button("Retirer le plafond").press("Enter");
  await expect(button("Annuler")).toBeFocused();
  await button("Annuler").press("Enter");
  await expect(button("Retirer le plafond")).toBeFocused();
  expect(writes).toHaveLength(1);
  await button("Retirer le plafond").press("Enter");
  await button("Confirmer le retrait").press("Enter");
  await expect(usage.getByRole("status")).toContainText("Plafond retiré");
  expect(writes.at(-1)).toMatchObject({ revision: 2, limitCents: null });
});

test("Suivi IA · une modification concurrente du plafond demande une relecture explicite", async ({
  page,
}) => {
  const { data, writes, amount, usage, button } = await openUsage(page);
  await amount.fill("7,50");
  data.revision++;
  data.limitCents = 920;
  await button("Enregistrer le plafond").press("Enter");
  await expect(usage.getByRole("alert")).toBeFocused();
  await button("Actualiser").press("Enter");
  await expect(amount).toHaveValue("7,50");
  await expect(usage.getByRole("alert")).toContainText("plafond a changé");
  await expect(button("Enregistrer le plafond")).toBeDisabled();
  await button("Garder ma saisie").press("Enter");
  await expect(amount).toBeFocused();
  await button("Enregistrer le plafond").press("Enter");
  await expect(usage.getByRole("status")).toContainText(
    "Plafond mensuel enregistré",
  );
  expect(writes).toEqual([
    expect.objectContaining({ revision: 1, limitCents: 750 }),
    expect.objectContaining({ revision: 2, limitCents: 750 }),
  ]);
});
