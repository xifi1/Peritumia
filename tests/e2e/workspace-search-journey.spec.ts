import { cabinetTest as test, expect, type Page } from "./fixtures";
import type { WorkspaceResults } from "../../shared/workspace-search";

function clauses(names: string[], total = names.length): WorkspaceResults {
  return {
    hits: names.map((name) => ({
      kind: "clause",
      id: name,
      title: "Clause " + name,
      excerpt: "Extrait fictif",
      detail: "Texte complet " + name,
    })),
    total,
    partial: false,
    coverage: { items: total, pages: 0, unreadable: 0 },
  };
}

async function finder(page: Page) {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Recherche et commandes", exact: true })
    .click();
  const modal = page.getByRole("dialog", { name: "Recherche dans l’espace" });
  const query = modal.getByLabel("Texte à retrouver");
  await expect(query).toBeFocused();
  const category = modal.getByLabel("Rechercher dans");
  await category.selectOption("clause");
  await query.fill("Extrait");
  return {
    modal,
    query,
    category,
    rows: modal.locator(".search-results button"),
  };
}

test("Recherche · Échap revient au résultat relu même après reclassement sur mobile", async ({
  page,
}) => {
  let first = true;
  await page.route("**/api/search", (route) => {
    const json = clauses(first ? ["Alpha", "Beta"] : ["Beta", "Alpha"]);
    first = false;
    return route.fulfill({ json });
  });
  await page.setViewportSize({ width: 320, height: 844 });
  const { modal, query, category, rows } = await finder(page);
  const beta = rows.filter({ hasText: "Clause Beta" });
  await beta.press("Enter");
  const back = modal.getByRole("button", { name: "← Résultats" });
  await expect(back).toBeFocused();
  await expect(modal).toContainText("Texte complet Beta");
  await back.press("Escape");
  await expect(beta).toBeFocused();
  await expect(beta).toBeInViewport();
  await expect(category).toHaveValue("clause");
  await expect(query).toHaveValue("Extrait");
  await beta.press("Enter");
  await back.press("Enter");
  await expect(beta).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
});

test("Recherche · seule la dernière demande de détail peut ouvrir un extrait", async ({
  page,
}) => {
  let calls = 0;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/search", async (route) => {
    if (++calls === 2) await pending;
    await route.fulfill({ json: clauses(["Alpha", "Beta"]) });
  });
  const { modal, rows } = await finder(page);
  const alpha = rows.first();
  const beta = rows.last();
  let aborted = false;
  page.on("requestfailed", (request) => {
    if (request.url().endsWith("/api/search")) aborted = true;
  });
  try {
    await alpha.press("Enter");
    await expect.poll(() => calls).toBe(2);
    await beta.press("Enter");
    await expect(modal).toContainText("Texte complet Beta");
    await expect.poll(() => aborted).toBe(true);
  } finally {
    release();
  }
  await modal.getByRole("button", { name: "← Résultats" }).press("Enter");
  await expect(beta).toBeFocused();
});

test("Recherche · retirer un résultat inaccessible et relancer sans perdre ses filtres", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/api/search", (route) =>
    route.fulfill({ json: clauses(++calls === 1 ? ["Alpha"] : ["Beta"]) }),
  );
  const { modal, query, category, rows } = await finder(page);
  await rows.first().press("Enter");
  await expect(modal.getByRole("alert")).toContainText("plus disponible");
  await expect(modal).not.toContainText("Alpha");
  const retry = modal.getByRole("button", { name: "Réessayer" });
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await expect(rows.first()).toBeFocused();
  await expect(rows.first()).toContainText("Beta");
  await expect(query).toHaveValue("Extrait");
  await expect(category).toHaveValue("clause");
});

test("Recherche · changer de page donne le clavier au premier résultat et respecte un déplacement volontaire", async ({
  page,
}) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => (release = resolve));
  let calls = 0;
  await page.route("**/api/search", async (route) => {
    const { offset } = route.request().postDataJSON();
    if (++calls === 4) await pending;
    const names = offset
      ? ["Dernière"]
      : Array.from({ length: 30 }, (_, i) => "Page un " + i);
    await route.fulfill({ json: clauses(names, 31) });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const { modal, rows, query } = await finder(page);
  const next = modal.getByRole("button", { name: "Suivants" });
  await next.press("Enter");
  await expect(rows.first()).toContainText("Dernière");
  await expect(rows.first()).toBeFocused();
  await expect(rows.first()).toBeInViewport();
  await modal.getByRole("button", { name: "Précédents" }).press("Enter");
  await expect(rows.first()).toContainText("Page un 0");
  await expect(rows.first()).toBeFocused();
  await next.press("Enter");
  await query.focus();
  release();
  await expect(rows.first()).toContainText("Dernière");
  await expect(query).toBeFocused();
});

test("Recherche · revenir à la première page quand la dernière disparaît", async ({
  page,
}) => {
  const offsets: number[] = [];
  await page.route("**/api/search", (route) => {
    offsets.push(route.request().postDataJSON().offset);
    const json =
      offsets.length === 1
        ? clauses(["Alpha"], 31)
        : clauses(offsets.length === 2 ? [] : ["Beta"], 1);
    return route.fulfill({ json });
  });
  const { modal, rows } = await finder(page);
  await modal.getByRole("button", { name: "Suivants" }).press("Enter");
  await expect(rows.first()).toContainText("Beta");
  await expect(rows.first()).toBeFocused();
  await expect(modal.getByRole("status")).toContainText("1 résultat");
  await expect(modal.getByRole("button", { name: "Précédents" })).toHaveCount(
    0,
  );
  expect(offsets).toEqual([0, 30, 0]);
});

for (const destination of ["Tous les dossiers", "Échéancier"]) {
  test(`Recherche · « ${destination} » annule l’ouverture retardée d’une rubrique`, async ({
    page,
  }) => {
    const title = "Dossier de navigation";
    const created = await page.request.post("/api/matters", {
      headers: { "x-peritumia-client": "local" },
      data: { title, client: "Fictif", area: "Civil" },
    });
    expect(created.ok(), await created.text()).toBe(true);
    const { id } = await created.json();
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await page.goto("/app");
    await button("Mes dossiers").click();
    const row = page
      .getByRole("button", { name: /Dossier de navigation/ })
      .first();
    await expect(row).toBeVisible();
    if (destination === "Tous les dossiers") {
      await row.click();
      await expect(button(destination)).toBeVisible();
    }
    await button("Recherche et commandes").click();
    const modal = page.getByRole("dialog", { name: "Recherche dans l’espace" });
    await modal.getByLabel("Texte à retrouver").fill(">analyse");
    await modal
      .getByRole("combobox", { name: "Dossier", exact: true })
      .selectOption(id);
    let release!: () => void;
    const pending = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      "**/api/state",
      async (route) => {
        await pending;
        await route.continue();
      },
      { times: 1 },
    );
    let cancelled = false;
    const waiting = page.waitForRequest("**/api/state");
    try {
      await modal
        .getByRole("option", { name: "Analyse · " + title, exact: true })
        .click();
      const request = await waiting;
      page.on("requestfailed", (failed) => {
        if (failed === request) cancelled = true;
      });
      await button(destination).click();
      await expect.poll(() => cancelled).toBe(true);
    } finally {
      release();
    }
    if (destination === "Tous les dossiers") await expect(row).toBeFocused();
    else
      await expect(button(destination)).toHaveAttribute("aria-current", "page");
  });
}

test("Recherche · les flèches gardent la commande active visible à 320 pixels", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Recherche et commandes", exact: true })
    .click();
  const modal = page.getByRole("dialog", { name: "Recherche dans l’espace" });
  const query = modal.getByLabel("Texte à retrouver");
  const commands = modal
    .getByRole("listbox", { name: "Commandes disponibles" })
    .getByRole("option");
  await query.fill(">");
  for (const [key, active] of [
    ["ArrowUp", commands.last()],
    ["ArrowDown", commands.first()],
  ] as const) {
    await query.press(key);
    await expect(active).toHaveAttribute("aria-selected", "true");
    await expect(query).toHaveAttribute(
      "aria-activedescendant",
      (await active.getAttribute("id"))!,
    );
    await expect(query).toBeFocused();
    await expect(active).toBeInViewport({ ratio: 0.9 });
  }
  await query.fill(">termeinexistant");
  await modal
    .getByRole("button", { name: "Réinitialiser la recherche" })
    .press("Enter");
  await expect(query).toBeFocused();
  await expect(query).toHaveValue("");
  expect(
    await modal.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});
