import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect, type Page } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

const headers = { "x-peritumia-client": "local" };

async function prepare(page: Page) {
  for (const [title, document] of [
    ["Affaire Cèdre", "Projet d’œuvre révisé"],
    ["Affaire Orme", "Acte du second dossier"],
  ]) {
    const matter = await page.request.post("/api/matters", {
      headers,
      data: {
        title,
        area: "Civil",
        client: "Client fictif",
        visibility: "team",
      },
    });
    expect(matter.ok(), await matter.text()).toBe(true);
    const { id } = await matter.json();
    const draft = await page.request.post("/api/drafts", {
      headers,
      data: { matterId: id, title: document, html: "<p>Exemple fictif</p>" },
    });
    expect(draft.ok(), await draft.text()).toBe(true);
  }
  const id = randomUUID();
  await page.route("**/api/state", async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    state.conversations.push({
      id,
      matterId: state.matters.find(
        (m: { title: string }) => m.title === "Affaire Cèdre",
      ).id,
      title: "Demande sur la remise",
      task: "Synthèse",
      updatedAt: new Date().toISOString(),
      messages: [{ role: "user", content: "Préparer une synthèse." }],
    });
    await route.fulfill({ response, json: state });
  });
  await page.goto("/app");
  await page
    .locator("#workspace-menu")
    .getByRole("button", { name: "Mes dossiers", exact: true })
    .press("Enter");
}

test("Travaux · rechercher par type, retrouver la liste et changer de dossier au clavier", async ({
  page,
}) => {
  await prepare(page);
  const list = page.locator(".matter-directory");
  const directorySearch = list.getByLabel("Rechercher un dossier");
  await directorySearch.fill("cedre");
  const first = list.getByRole("button", { name: /Affaire Cèdre/ });
  await first.press("Enter");
  await openMatterSection(page, "travaux");
  const work = page.locator("#dossier-travaux");
  const search = work.getByRole("searchbox", {
    name: "Rechercher dans les travaux du dossier",
  });
  const rows = work.locator(".matter-work-row");
  const count = work.getByRole("status");
  await expect(rows).toHaveCount(2);
  for (const query of ["Documents", "  œuvre   revise  ", "oeuvre projet"]) {
    await search.fill(query);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Projet d’œuvre révisé");
    await expect(count).toHaveText("1 document · 0 échange");
  }
  await search.fill("Analyses et recherches");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Demande sur la remise");
  await expect(count).toHaveText("0 document · 1 échange");
  await work
    .getByRole("button", { name: "Documents", exact: true })
    .press("Enter");
  await expect(rows).toHaveCount(0);
  await expect(count).toHaveText("0 document · 0 échange");
  await page.setViewportSize({ width: 320, height: 844 });
  const clear = work.getByRole("button", { name: "Effacer la recherche" });
  await expect(clear).toBeVisible();
  expect(await work.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(
    true,
  );
  await clear.press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(rows).toHaveCount(1);
  await search.fill("absent");
  await search.press("Escape");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await page
    .getByRole("button", { name: "Tous les dossiers", exact: true })
    .press("Enter");
  await expect(first).toBeFocused();
  await expect(directorySearch).toHaveValue("cedre");
  await directorySearch.fill("orme");
  await list.getByRole("button", { name: /Affaire Orme/ }).press("Enter");
  await openMatterSection(page, "travaux");
  await expect(
    work.getByRole("button", { name: "Tous", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Acte du second dossier");
});

test("Travaux · une liste déjà chargée ne propose pas l’assistant au lecteur", async ({
  page,
}) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const identity = await response.json();
    identity.workspace.role = "reader";
    await route.fulfill({ response, json: identity });
  });
  await prepare(page);
  await page
    .locator(".directory-list")
    .getByRole("button", { name: /Affaire Cèdre/ })
    .click();
  await openMatterSection(page, "travaux");
  const work = page.locator("#dossier-travaux");
  await expect(page.locator(".sidebar-history")).toHaveCount(0);
  await expect(work.locator(".matter-work-row")).toHaveCount(1);
  await expect(work.locator(".matter-work-row")).toContainText(
    "Projet d’œuvre révisé",
  );
  await expect(work.getByRole("status")).toHaveText("1 document");
  await expect(
    work.getByRole("button", {
      name: /Analyses et recherches|Nouveau document|Choisir un modèle/,
    }),
  ).toHaveCount(0);
  await page.locator("button.workspace-finder").press("Enter");
  const search = page.getByRole("dialog", { name: "Recherche dans l’espace" });
  await expect(search.locator('option[value="draft"]')).toHaveCount(1);
  await expect(search.locator('option[value="conversation"]')).toHaveCount(0);
});
