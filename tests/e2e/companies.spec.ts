import { cabinetTest, test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import { PDFDocument } from "pdf-lib";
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
  await expect(page.getByText(/^Identifiants enregistrés/)).toBeFocused();
  await button("Tester la connexion INPI").click();
  await expect(
    page.getByText("La connexion INPI enregistrée fonctionne."),
  ).toBeFocused();
  await button("Supprimer la connexion INPI").press("Enter");
  await expect(button("Annuler")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button("Supprimer la connexion INPI")).toBeFocused();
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
  await expect(dialog.getByText("1 résultat · Page 1")).toBeFocused();
  const select = dialog.getByRole("button", { name: /Choisir .*552100554/ });
  await expect(select).toBeVisible();
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await select.click();
  await expect(button("Rechercher une entreprise")).toBeFocused();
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
  const manage = button("Gérer les entreprises");
  await manage.press("Enter");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(manage).toBeFocused();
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
  const kind = section.getByLabel("Type de document");
  await expect(kind).toBeFocused();
  await section.getByLabel("Filtrer les documents INPI").fill("bilan-public-1");
  await expect(
    section.getByText("bilan-public-1", { exact: false }),
  ).toBeVisible();
  await expect(section.getByText("Statuts mis à jour")).toHaveCount(0);
  await button("Effacer les filtres").press("Enter");
  await expect(kind).toBeFocused();
  await expect(section).toContainText("Comptes annuels");
  await expect(section).not.toContainText("acte-restreint");
  const preview = section.getByRole("button", { name: /Aperçu de Statuts/ });
  await preview.click();
  await expect(dialog.getByLabel("Page 1 du PDF INPI")).toBeVisible({
    timeout: 15000,
  });
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button("Importer ce document").press("Enter");
  await expect(dialog).toContainText("acte-public-1");
  await expect(dialog).toContainText("16/03/2025");
  await button("Annuler").press("Enter");
  await expect(preview).toBeFocused();
  expect(
    (await (await client.get("/api/state", { headers })).json()).pieces,
  ).toHaveLength(0);
  await section.getByRole("button", { name: /Importer Statuts/ }).click();
  await button("Confirmer l’import").click();
  await expect(section.getByText(/^Pièce importée/)).toBeFocused({
    timeout: 15000,
  });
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
  await page.keyboard.press("Escape");
  await expect(button("Préparer la synthèse")).toBeFocused();
  await button("Préparer la synthèse").press("Enter");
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
  await expect(dialog.getByText("Mention ajoutée.")).toBeFocused();
  await expect(
    dialog.getByRole("textbox", { name: "Parties et qualité" }),
  ).toHaveValue(/SIREN 552100554.*PARIS/);
  expect(aiRequests).toBe(0);
});

cabinetTest(
  "INPI · sur mobile, relire plusieurs pages et vérifier la référence avant un import",
  async ({ page }) => {
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const client = page.request;
    const credentials = {
      environment: "sandbox",
      username: "inpi@example.test",
      password: "secret-fictif-inpi",
    };
    const configured = await client.post("/api/inpi/settings", {
      headers,
      data: credentials,
    });
    expect(configured.ok()).toBe(true);
    await page.goto("/app");
    await button("Mes dossiers").click();
    await button("Nouveau dossier").click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByLabel("Intitulé du dossier")
      .fill("Dossier privé de simulation INPI");
    await button("Rechercher une entreprise").click();
    const search = dialog.getByLabel("Nom, SIREN ou SIRET");
    await search.fill("Absente");
    await search.press("Enter");
    await expect(
      dialog.getByText("Aucun résultat pour cette recherche."),
    ).toBeFocused();
    await search.fill("552100554");
    await search.press("Enter");
    await dialog.getByRole("button", { name: /Choisir .*552100554/ }).click();
    await button("Créer le dossier").click();
    await openMatterSection(page, "entreprises");
    await page.setViewportSize({ width: 320, height: 740 });
    await button("Documents INPI").click();
    const documents = page.getByRole("region", {
      name: "Documents INPI 552100554",
    });
    const consult = button("Consulter les documents INPI");
    await page.route(
      "**/inpi/documents",
      (route) =>
        route.fulfill({
          status: 429,
          json: { error: "Quota fictif atteint" },
        }),
      { times: 1 },
    );
    await consult.press("Enter");
    await expect(documents.getByText("Quota fictif atteint")).toBeFocused();
    await consult.press("Enter");
    const kind = documents.getByLabel("Type de document");
    await expect(kind).toBeFocused();
    await kind.selectOption("accounts");
    await button("Actualiser les documents INPI").press("Enter");
    await expect(kind).toBeFocused();
    await expect(kind).toHaveValue("accounts");
    await expect(documents.getByText("Statuts mis à jour")).toHaveCount(0);
    const preview = documents.getByRole("button", {
      name: /Aperçu de Comptes annuels/,
    });
    await expect(preview).toHaveAccessibleDescription(
      /31\/12\/2024.*bilan-public-1/,
    );
    let previews = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/inpi/preview")) previews++;
    });
    await page.route(
      "**/inpi/preview",
      (route) =>
        route.fulfill({
          status: 502,
          contentType: "text/html",
          body: "<p>Erreur de passerelle</p>",
        }),
      { times: 1 },
    );
    await preview.press("Enter");
    await expect(dialog.getByRole("alert")).toBeFocused();
    await expect(dialog.getByRole("alert")).toHaveText(
      "La lecture de ce PDF a échoué.",
    );
    await expect(button("Importer ce document")).toHaveCount(0);
    expect(previews).toBe(1);
    await page.keyboard.press("Escape");
    await expect(preview).toBeFocused();
    const pdf = await PDFDocument.create();
    for (let i = 1; i <= 3; i++)
      pdf.addPage().drawText("Comptes fictifs - Page " + i);
    const bytes = Buffer.from(await pdf.save());
    let previewBody: unknown;
    await page.route("**/inpi/preview", (route) => {
      previewBody = route.request().postDataJSON();
      return route.fulfill({ contentType: "application/pdf", body: bytes });
    });
    await preview.press("Enter");
    await expect(dialog.getByLabel("Page 1 du PDF INPI")).toBeVisible({
      timeout: 15000,
    });
    expect(previewBody).toEqual({
      kind: "accounts",
      id: "bilan-public-1",
      environment: "sandbox",
      consent: true,
    });
    await expect(dialog).toContainText("31/12/2024");
    const sheet = dialog.getByRole("region", { name: "Lecture du PDF INPI" });
    const next = button("Suivante");
    const previous = button("Précédente");
    // Two immediate activations, before even the first page change is painted.
    const duringTurn = await next.evaluate(
      async (button: HTMLButtonElement) => {
        button.focus();
        button.click();
        button.click();
        await Promise.resolve();
        return [
          button.disabled,
          button
            .closest("dialog")
            ?.querySelector(".inpi-sheet")
            ?.getAttribute("aria-busy"),
        ];
      },
    );
    expect(duringTurn).toEqual([true, "true"]);
    await expect(next).toBeFocused();
    await expect(dialog.getByLabel("Page 2 du PDF INPI")).toBeVisible();
    await previous.press("Enter");
    await expect(dialog.getByLabel("Page 1 du PDF INPI")).toBeVisible();
    await expect(next).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog.getByLabel("Page 2 du PDF INPI")).toBeVisible();
    await expect(next).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog.getByLabel("Page 3 du PDF INPI")).toBeVisible();
    await expect(previous).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog.getByLabel("Page 2 du PDF INPI")).toBeVisible();
    await expect(previous).toBeFocused();
    await previous.press("Enter");
    await expect(next).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByLabel("Zoom")).toBeFocused();
    await dialog.getByLabel("Zoom").selectOption("2");
    await page.keyboard.press("Tab");
    await expect(sheet).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(() => sheet.evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(0);
    for (const surface of [dialog, documents])
      expect(
        await surface.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
    await button("Importer ce document").press("Enter");
    await expect(button("Annuler")).toBeFocused();
    expect(previews).toBe(2);
    await expect(dialog).toContainText("Préproduction");
    await expect(dialog).toContainText("bilan-public-1");
    await expect(dialog).toContainText("31/12/2024");
    let release!: () => void;
    const pause = new Promise<void>((done) => {
      release = done;
    });
    await page.route("**/inpi/import", async (route) => {
      await pause;
      await route.fulfill({
        status: 409,
        json: { error: "Référence indisponible" },
      });
    });
    try {
      await button("Confirmer l’import").press("Enter");
      await expect(button("Fermer")).toBeDisabled();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeVisible();
    } finally {
      release();
    }
    await expect(dialog.getByRole("alert")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(preview).toBeFocused();
    const state = await (await client.get("/api/state", { headers })).json();
    expect(state.pieces).toHaveLength(0);
    expect(JSON.stringify(state)).not.toContain(credentials.password);
  },
);

cabinetTest(
  "INPI · la configuration ne réutilise pas les identifiants d’un autre environnement",
  async ({ page }) => {
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await page.goto("/app");
    await button("Paramètres").click();
    await button("INPI").click();
    const form = page.getByRole("region", { name: "Connexion INPI" });
    const name = form.getByLabel("Identifiant INPI");
    const password = form.getByLabel("Mot de passe INPI");
    await name.fill("inpi@example.test");
    await password.fill("secret-fictif-inpi");
    await form.getByLabel("Environnement INPI").selectOption("sandbox");
    await expect(name).toHaveValue("");
    await expect(password).toHaveValue("");
    await expect(button("Enregistrer l’accès INPI")).toBeDisabled();
    await name.fill("inpi@example.test");
    await password.fill("secret-fictif-inpi");
    await page.route(
      "**/api/inpi/settings",
      (route) =>
        route.fulfill({
          status: 400,
          json: { error: "Refus pour inpi@example.test, secret-fictif-inpi" },
        }),
      { times: 1 },
    );
    await button("Enregistrer l’accès INPI").press("Enter");
    await expect(form.getByRole("alert")).toBeFocused();
    await expect(form).not.toContainText("secret-fictif-inpi");
    await expect(form).not.toContainText("inpi@example.test");
    await expect(form.getByLabel("Environnement INPI")).toHaveValue("sandbox");
    await expect(name).toHaveValue("");
    await expect(password).toHaveValue("");
  },
);
