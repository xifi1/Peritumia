import { cabinetTest as test, expect } from "./fixtures";
import * as mammoth from "mammoth";
const headers = { "x-peritumia-client": "local" };

test("Recherche sémantique locale · situation, extrait, dossier et ouverture de la pièce", async ({
  page,
  context,
}) => {
  const matter = await context.request.post("/api/matters", {
    headers,
    data: {
      title: "Convention Boréal",
      client: "Client fictif",
      visibility: "private",
      area: "Civil",
    },
  });
  expect(matter.ok(), await matter.text()).toBe(true);
  const { id } = await matter.json();
  const imported = await context.request.post("/api/import", {
    headers,
    multipart: {
      matterId: id,
      file: {
        name: "Relance.md",
        mimeType: "text/markdown",
        buffer: Buffer.from("La mise en demeure vise les factures échues."),
      },
    },
  });
  expect(imported.ok(), await imported.text()).toBe(true);
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Recherche dans tout l’espace", exact: true })
    .click();
  const modal = page.getByRole("dialog", { name: "Recherche dans l’espace" });
  await modal.getByLabel("Texte à retrouver").fill("Il n’a toujours pas payé");
  await modal
    .getByRole("combobox", { name: "Dossier", exact: true })
    .selectOption(id);
  await expect(modal.getByRole("status")).toContainText("0 résultat");
  await modal.getByLabel("Recherche sémantique locale").check();
  await expect(modal.getByRole("status")).toContainText("1 page");
  const item = modal.getByRole("button", { name: /Relance.md/ });
  await expect(item).toContainText("Recouvrement de créance");
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await modal.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await item.click();
  await expect(page.getByRole("dialog")).toContainText("factures échues");
});

test("Sources officielles · requête explicite, référence datée et citation Word", async ({
  page,
}) => {
  const sent: unknown[] = [];
  const official =
    "https://bofip.impots.gouv.fr/bofip/99999-PGP.html/identifiant=BOI-EXEMPLE-10-20260101";
  await page.route("**/api/official-sources/search", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        collection: "bofip",
        query: "BOI-EXEMPLE-10",
        checkedAt: "2026-04-04T11:00:00Z",
        records: [
          {
            title: "Notice fictive",
            url: official,
            date: "01/01/2026",
            snippet: "Exemple de notice.",
            text: "Extrait public fictif.",
          },
        ],
      },
    });
  });
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Sources juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: "BOFiP, EUR-Lex et régulateurs" })
    .click();
  const pane = page.getByRole("region", { name: "Publications officielles" });
  await pane.getByLabel("Identifiant du bulletin").fill("BOI-EXEMPLE-10");
  const submit = pane.getByRole("button", { name: "Rechercher", exact: true });
  await expect(submit).toBeDisabled();
  await pane.getByRole("checkbox").check();
  await pane.getByLabel("Fonds documentaire").selectOption("eurlex");
  await expect(pane.getByRole("checkbox")).not.toBeChecked();
  await pane.getByLabel("Fonds documentaire").selectOption("bofip");
  await pane.getByLabel("Identifiant du bulletin").fill("BOI-EXEMPLE-10");
  expect(sent).toHaveLength(0);
  await pane.getByRole("checkbox").check();
  await submit.click();
  await pane.getByRole("button", { name: "Lire et citer" }).click();
  expect(sent).toEqual([
    { query: "BOI-EXEMPLE-10", collection: "bofip", reviewed: true },
  ]);
  const modal = page.getByRole("dialog", { name: "Référence BOFiP" });
  await expect(modal.getByRole("link")).toHaveAttribute("href", official);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await modal.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  const quote = modal.getByLabel("Paragraphes de la publication");
  await quote.focus();
  await quote.selectText();
  await expect(modal.getByRole("status")).toContainText(
    "Extrait public fictif.",
  );
  await modal.getByRole("checkbox").check();
  const draft = page.waitForRequest(
    (r) => r.url().endsWith("/api/drafts") && r.method() === "POST",
  );
  await modal
    .getByRole("button", { name: "Créer un document de citation" })
    .click();
  const { html } = (await draft).postDataJSON();
  expect(html).toContain("Extrait public fictif.");
  expect(html).toContain(official);
  expect(html).toContain("04/04/2026");
});

test("Sélection Euro-Office · Judilibre fictif, validation de la portée et insertion vérifiée dans le DOCX", async ({
  page,
  context,
}) => {
  test.skip(
    process.env.CLAUSE_OFFICE_TEST !== "1",
    "Serveur Euro-Office de test requis.",
  );
  test.setTimeout(180000);
  const title = "Étude jurisprudentielle";
  const evidence = "Le client Boréal n’a pas payé.";
  const response = await context.request.post("/api/drafts", {
    headers,
    data: { title, matterId: "", html: "<p>" + evidence + "</p>" },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const id = "0123456789abcdef01234567";
  const decision = {
    environment: "production",
    title: "Décision fictive",
    id,
    url: "https://www.courdecassation.fr/decision/" + id,
    number: "00-00.000",
    date: "2026-02-01",
    snippet: "Résumé fictif.",
    solution: "Rejet",
    text: "Motif fictif de la juridiction.",
  };
  const sent: unknown[] = [];
  await page.route("**/api/judilibre/status", (route) =>
    route.fulfill({
      json: { configured: true, mode: "key", environment: "production" },
    }),
  );
  await page.route("**/api/judilibre/search", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        page: 0,
        pageSize: 10,
        hasMore: false,
        total: 1,
        results: [decision],
      },
    });
  });
  await page.route("**/api/judilibre/decisions/*", (route) =>
    route.fulfill({ json: decision }),
  );
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page.locator(".document-preview").filter({ hasText: title }).click();
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({ timeout: 90000 });
  const launch = page.getByRole("button", {
    name: "Jurisprudence sur la sélection",
  });
  await expect(launch).toBeEnabled({ timeout: 30000 });
  await page.frameLocator(".office-frame iframe").locator("#area_id").focus();
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("Shift+End");
  await launch.click();
  const modal = page.getByRole("dialog", {
    name: "Jurisprudence sur la sélection",
  });
  const query = modal.getByLabel("Requête publique à relire");
  await expect(query).toHaveValue("Recouvrement de créance");
  const search = modal.getByRole("button", {
    name: "Rechercher sur Judilibre",
  });
  await expect(search).toBeDisabled();
  await modal.getByRole("checkbox").check();
  await query.fill("facture impayée");
  await expect(search).toBeDisabled();
  expect(sent).toHaveLength(0);
  await modal.getByRole("checkbox").check();
  await search.click();
  await modal.getByRole("button", { name: "Lire et qualifier" }).click();
  expect(sent).toEqual([
    { query: "facture impayée", jurisdiction: "cc", pageSize: 10 },
  ]);
  const opinion = modal.getByLabel("Texte intégral de la décision");
  await opinion.focus();
  await opinion.selectText();
  await modal.getByRole("button", { name: "Retenir cet extrait" }).click();
  const insert = modal.getByRole("button", {
    name: "Insérer en fin de document",
  });
  await expect(insert).toBeDisabled();
  await modal
    .getByLabel("Portée pour le passage Word")
    .selectOption("Nuance le passage");
  await modal
    .getByLabel("Motifs et limites de l’analogie")
    .fill("Les dates diffèrent.");
  await modal.getByRole("checkbox").check();
  await insert.click();
  await expect(
    page.getByText("Citation ajoutée à la fin du document."),
  ).toBeVisible({ timeout: 30000 });
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Exporter en Word", exact: true })
    .click();
  const { value } = await mammoth.extractRawText({
    path: (await (await download).path())!,
  });
  expect(value).toContain("Boréal");
  expect(value).toContain(decision.text);
  expect(value).toContain("Les dates diffèrent.");
  expect(value).toContain(decision.url);
});
