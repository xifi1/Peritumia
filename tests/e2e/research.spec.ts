import { openMatterSection } from "./matter-navigation";
import { cabinetTest as test, expect } from "./fixtures";
import { randomUUID } from "node:crypto";
test("Comparatif Judilibre, veille consentie et contrôle d’une version avant visa", async ({
  page,
}) => {
  const request = page.context().request;
  async function post(url: string, data: unknown) {
    const result = await request.post("/api/" + url, {
      headers: { "x-peritumia-client": "local" },
      data,
    });
    expect(result.ok(), await result.text()).toBe(true);
    return result.json();
  }
  await post("judilibre/settings", {
    mode: "key",
    environment: "sandbox",
    keyId: "judilibre-e2e-fictif",
  });
  const { id } = await post("matters", {
    title: "Épreuve jurisprudentielle",
    client: "Fictif",
    visibility: "private",
    area: "Civil",
  });
  await post("drafts", {
    matterId: id,
    title: "Conclusions de contrôle",
    html: "<p>Pourvoi 24-19.876 « Le motif concerne EntrepriseExemple. »</p>",
  });
  await post("matters/" + id + "/judilibre/watches", {
    id: randomUUID(),
    action: "save",
    expected: 0,
    title: "Jurisprudence de test",
    criteria: { query: "préavis", jurisdiction: "cc" },
  });
  await page.goto("/app");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Mes dossiers").click();
  await page.getByRole("button", { name: /Épreuve jurisprudentielle/ }).click();
  await openMatterSection(page, "citations");
  await page
    .getByText("Comparer les décisions Judilibre", { exact: true })
    .click();
  await page.getByLabel("Recherche transmise à Judilibre").fill("préavis");
  await button("Rechercher pour le tableau").click();
  await expect(page.getByText(/^1 résultat\(s\) sur/)).toBeFocused();
  await page
    .getByLabel("Recherche transmise à Judilibre")
    .fill("autre question");
  await expect(
    page.getByRole("button", { name: /Lire et sélectionner/ }),
  ).toHaveCount(0);
  await button("Rechercher pour le tableau").click();
  await page.getByRole("button", { name: /Lire et sélectionner/ }).click();
  await button("Ajouter au tableau de jurisprudence").click();
  await expect(
    page.getByText("Décision enregistrée dans le tableau du dossier."),
  ).toBeFocused();
  await button("Fermer la décision").click();
  await expect(button("Exporter la sélection Excel")).toBeEnabled();
  const download = page.waitForEvent("download");
  await button("Exporter la sélection Excel").click();
  expect((await download).suggestedFilename()).toBe("jurisprudence.xlsx");
  await expect(button("Exporter la sélection Excel")).toBeFocused();
  await page.setViewportSize({ width: 320, height: 844 });
  const first = button("Relire la case").first();
  await first.press("Enter");
  const lookup = button("Rechercher l’extrait dans Judilibre");
  await expect(lookup).toBeFocused();
  await expect(lookup).toBeInViewport();
  await lookup.press("Enter");
  await expect(page.getByLabel(/Texte officiel · sélectionnez/)).toBeFocused();
  await page
    .getByRole("group", { name: /Relire · Faits/ })
    .getByRole("button", { name: "Annuler" })
    .press("Enter");
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport();
  await page.getByText("Personnaliser les critères", { exact: true }).click();
  const criterion = page.getByLabel("Nom du critère");
  await criterion.fill("Motifs fictifs");
  await page.getByLabel("Expressions séparées par une virgule").fill("motif");
  let release!: () => void;
  const pending = new Promise<void>((done) => {
    release = done;
  });
  await page.route(
    "**/api/matters/" + id + "/research",
    async (route) => {
      await pending;
      await route.continue();
    },
    { times: 1 },
  );
  try {
    await button("Ajouter un critère").press("Enter");
    await expect(criterion).toBeDisabled();
    await expect(
      page.getByLabel("Expressions séparées par une virgule"),
    ).toBeDisabled();
  } finally {
    release();
  }
  await expect(criterion).toBeFocused();
  await expect(criterion).toHaveValue("");
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByText("Programmer les veilles et traiter les alertes", { exact: true })
    .click();
  await page.getByLabel("Source à surveiller").selectOption({ index: 1 });
  await expect(button("Activer la veille programmée")).toBeDisabled();
  await page.getByLabel(/J’autorise la transmission périodique/).check();
  await button("Activer la veille programmée").click();
  await expect(button("Arrêter cette programmation")).toBeFocused();
  await button("Arrêter cette programmation").click();
  await expect(button("Arrêter cette programmation")).toHaveCount(0);
  await expect(button("Actualiser la liste locale")).toBeFocused();
  await button("Mes documents").click();
  await button("Historique de Conclusions de contrôle").click();
  const report = page
    .locator("summary")
    .filter({ hasText: "référence(s) à examiner" });
  await report.click();
  await button("Vérifier la portée").click();
  await page.getByLabel("Date d’application à vérifier").fill("2025-04-04");
  await page
    .getByLabel("Motifs et limites")
    .fill("Réserve sur le contexte du pourvoi.");
  await button("Enregistrer le contrôle").click();
  await expect(button("Enregistrer le contrôle")).toHaveCount(0);
  await expect(report.locator("..")).toHaveJSProperty("open", true);
  await expect(
    page.getByText("Réserve sur le contexte du pourvoi.", { exact: true }),
  ).toBeVisible();
});

test("Préparation d'une veille · une modification d'article invalide la source et le consentement", async ({
  page,
}) => {
  const r = await page.request.post("/api/matters", {
    headers: { "x-peritumia-client": "local" },
    data: {
      title: "Essai de veille locale",
      client: "Fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(r.ok()).toBe(true);
  const { id } = await r.json();
  const base = {
    writable: true,
    options: [],
    schedules: [],
    alerts: [],
    members: [],
  };
  let loads = 0;
  let submissions = 0;
  await page.route("**/api/matters/" + id + "/research/alerts", (route) => {
    if (route.request().method() === "POST") submissions++;
    else loads++;
    return route.fulfill({ json: base });
  });
  await page.route("**/api/matters/" + id + "/research/article", (route) => {
    const { code, number } = route.request().postDataJSON();
    return route.fulfill({
      json: {
        ...base,
        options: [
          {
            key: "o:" + code + ":" + number,
            label: "Openlegi · " + code + " · " + number,
            detail: "Source de test",
            fingerprint: "fictif",
          },
        ],
      },
    });
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Essai de veille locale/ }).click();
  await openMatterSection(page, "citations");
  await page.setViewportSize({ width: 320, height: 844 });
  const panel = page
    .locator("details.research-view")
    .filter({ hasText: "Programmer les veilles" });
  const refresh = panel.getByRole("button", {
    name: "Actualiser la liste locale",
  });
  await panel
    .getByText("Programmer les veilles et traiter les alertes", { exact: true })
    .click();
  const article = panel.getByText(
    "Préparer le suivi d’un article via Openlegi",
  );
  await article.click();
  const number = panel.getByLabel("Article", { exact: true });
  const prepare = panel.getByRole("button", {
    name: "Préparer le suivi localement",
  });
  const source = panel.getByLabel("Source à surveiller");
  const consent = panel.getByRole("checkbox");
  await number.fill("1217");
  await prepare.press("Enter");
  await expect(source).toBeFocused();
  await expect(source).toBeInViewport();
  await article.press("Enter");
  await expect(number).toBeHidden();
  await article.press("Enter");
  await expect(number).toBeVisible();
  await expect(source).toHaveValue(/:1217$/);
  await consent.check();
  await number.fill("1218");
  await expect(source).toHaveValue("");
  await expect(consent).toHaveCount(0);
  await prepare.press("Enter");
  await expect(consent).not.toBeChecked();
  await expect(source).toHaveValue(/:1218$/);
  await consent.check();
  await panel
    .getByRole("combobox", { name: "Code", exact: true })
    .selectOption({ index: 1 });
  await expect(consent).toHaveCount(0);
  await prepare.press("Enter");
  await expect(consent).not.toBeChecked();
  await refresh.press("Enter");
  await expect(refresh).toBeFocused();
  await expect(consent).toHaveCount(0);
  await expect(number).toHaveValue("1218");
  expect(loads).toBe(2); // Ouverture du panneau puis actualisation explicite.
  expect(submissions).toBe(0);
});
