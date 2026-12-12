import { test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
const headers = { "x-peritumia-client": "local" };
test("Entreprise · ouverture, veille BODACC, conservation INPI, synthèse sourcée et modèle", async ({
  page,
  context,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const company = "Société Fictive des Cimes";
  const privateTitle = "Dossier confidentiel de démonstration";
  const client = context.request;
  let aiRequests = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/chat")) aiRequests++;
  });
  await page.goto("/app");
  await button("Paramètres").click();
  await button("INPI").click();
  await page.getByLabel("Identifiant INPI").fill("inpi@example.test");
  await page.getByLabel("Mot de passe INPI").fill("secret-fictif-inpi");
  await button("Enregistrer l’accès INPI").click();
  await button("Tester la connexion INPI").click();
  await expect(
    page.getByText("La connexion INPI enregistrée fonctionne."),
  ).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "secret-fictif-inpi",
  );
  await button("Mes dossiers").click();
  await button("Nouveau dossier").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Intitulé du dossier").fill(privateTitle);
  await button("Rechercher une entreprise").click();
  const field = dialog.getByLabel("Nom, SIREN ou SIRET");
  await field.fill("552 100 554");
  const search = page.waitForRequest((r) =>
    r.url().endsWith("/api/companies/search"),
  );
  await field.press("Enter");
  expect((await search).postDataJSON()).toEqual({
    query: "552100554",
    page: 1,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const select = dialog.getByRole("button", { name: /Choisir .*552100554/ });
  await expect(select).toBeVisible();
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await select.click();
  await expect(dialog.getByLabel("Client ou organisation")).toHaveValue(
    company,
  );
  await expect(dialog).toContainText("Louise Exemple");
  const created = page.waitForResponse(
    (r) => r.url().endsWith("/api/matters") && r.request().method() === "POST",
  );
  await button("Créer le dossier").click();
  const { id } = await (await created).json();
  await openMatterSection(page, "entreprises");
  const section = page.getByRole("region", { name: "Entreprises du dossier" });
  await expect(section).toContainText("552100554");
  await expect(section).toContainText("Louise Exemple");
  await expect(section).toContainText("2025");
  await expect(section).toContainText("PARIS");
  await button("Veille BODACC").click();
  await button("Interroger le BODACC").click();
  await expect(section).toContainText("2 nouvelles annonces");
  await expect(section).toContainText("Procédure collective");
  await section
    .getByRole("button", { name: "Marquer comme lue" })
    .first()
    .click();
  await expect(button("Marquer à lire")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await button("Documents INPI").click();
  await button("Consulter les documents INPI").click();
  await expect(section).toContainText("Comptes annuels");
  await expect(section).not.toContainText("acte-restreint");
  await section.getByRole("button", { name: /Aperçu de Statuts/ }).click();
  await expect(dialog.getByLabel("Page 1 du PDF INPI")).toBeVisible({
    timeout: 15000,
  });
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
  await section.getByRole("button", { name: /Importer Statuts/ }).click();
  await button("Confirmer l’import").click();
  await expect(
    section.getByText("PDF conservés au dossier", { exact: false }).first(),
  ).toBeVisible({ timeout: 15000 });
  await section
    .locator("summary")
    .filter({ hasText: "PDF conservés au dossier" })
    .click();
  await button("Relire le PDF conservé").click();
  await expect(dialog.getByLabel("Page 1 du PDF INPI")).toBeVisible({
    timeout: 15000,
  });
  await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
  await button("Préparer la synthèse").click();
  await expect(dialog).toContainText("Louise Exemple");
  await expect(dialog).toContainText("Annuaire des entreprises");
  await expect(dialog).toContainText("Radiation");
  await expect(dialog).toContainText("acte-public-1");
  await expect(dialog.getByRole("link", { name: /Avis / })).toHaveCount(2);
  const saved = page.waitForResponse(
    (r) => r.url().endsWith("/api/drafts") && r.request().method() === "POST",
  );
  await button("Créer un document dans le dossier").click();
  const response = await saved;
  expect(response.ok()).toBe(true);
  const draft = await response.json();
  expect(draft.matterId).toBe(id);
  expect(draft.title).toContain(company);
  expect(draft.html).toContain("552100554");
  expect(draft.html).toContain("Radiation");
  expect(draft.html).toContain("acte-public-1");
  const state = await (await client.get("/api/state", { headers })).json();
  expect(state.drafts).toContainEqual(
    expect.objectContaining({ id: draft.id, matterId: id }),
  );
  expect(state.pieces).toHaveLength(1);
  expect(state.pieces[0].matterId).toBe(id);
  expect(state.pieces[0].pages[0].text).toContain("552100554");
  expect(JSON.stringify(state)).not.toContain("sourceToken");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/app");
  await button("Modèles juridiques").click();
  await page.getByLabel("Rechercher un modèle").fill("projet d’assignation");
  await page.locator(".workflow-item").first().click();
  await dialog.getByLabel("Dossier de travail").selectOption(id);
  await dialog.getByText("Utiliser une entreprise du dossier").click();
  const target = dialog.getByLabel("Champ à compléter");
  await target.selectOption({ index: 1 });
  await button("Ajouter au champ").click();
  await expect(
    dialog.getByRole("textbox", { name: "Parties et qualité" }),
  ).toHaveValue(/SIREN 552100554.*PARIS/);
  expect(aiRequests).toBe(0);
});
