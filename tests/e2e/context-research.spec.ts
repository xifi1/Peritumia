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
    .getByRole("button", { name: "Recherche et commandes", exact: true })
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
  await expect(pane.getByText(/^1 publication ·/)).toBeFocused();
  await pane.getByRole("button", { name: "Lire et citer" }).click();
  expect(sent).toEqual([
    { query: "BOI-EXEMPLE-10", collection: "bofip", reviewed: true },
  ]);
  const modal = page.getByRole("dialog", { name: "Référence BOFiP" });
  await expect(modal.getByRole("link")).toHaveAttribute("href", official);
  await page.setViewportSize({ width: 320, height: 800 });
  expect(
    await modal.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  const quote = modal.getByLabel("Paragraphes de la publication");
  await expect(quote).toBeFocused();
  await quote.selectText();
  await expect(modal.getByRole("status")).toContainText(
    "Extrait public fictif.",
  );
  await modal.getByRole("checkbox").check();
  const create = modal.getByRole("button", {
    name: "Créer un document de citation",
  });
  let release!: () => void;
  const pending = new Promise<void>((done) => {
    release = done;
  });
  await page.route(
    "**/api/drafts",
    async (route) => {
      await pending;
      await route.fulfill({ status: 503, json: { error: "Indisponible" } });
    },
    { times: 1 },
  );
  try {
    await create.click();
    await expect(modal.getByRole("button", { name: "Fermer" })).toBeDisabled();
    await expect(modal.getByRole("checkbox")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(modal).toBeVisible();
  } finally {
    release();
  }
  await expect(modal.getByRole("alert")).toBeFocused();
  await expect(modal.getByRole("status")).toContainText(
    "Extrait public fictif.",
  );
  await expect(create).toBeEnabled();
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

test("Publications officielles · le clavier suit la requête, les erreurs, une notice et le retour", async ({
  page,
}) => {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Sources juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: "BOFiP, EUR-Lex et régulateurs" })
    .click();
  const pane = page.getByRole("region", { name: "Publications officielles" });
  const field = pane.getByLabel("Mots-clés publics");
  await pane.getByLabel("Fonds documentaire").selectOption("cnil");
  await expect(field).toBeFocused();
  await field.fill("Exemple fictif");
  let calls = 0;
  await page.route("**/api/official-sources/search", (route) => {
    if (++calls === 1)
      return route.fulfill({
        status: 503,
        json: { error: "Service indisponible" },
      });
    return route.fulfill({
      json: {
        collection: "cnil",
        query: "Exemple fictif",
        checkedAt: "2026-03-01T23:10:00Z",
        records:
          calls === 2
            ? []
            : [
                {
                  title: "Notice fictive",
                  url: "https://www.cnil.fr/fr/notice",
                  date: "",
                  snippet: "Une notice.",
                },
              ],
      },
    });
  });
  await page.setViewportSize({ width: 320, height: 800 });
  const submit = pane.getByRole("button", { name: "Rechercher", exact: true });
  const consent = pane.getByRole("checkbox");
  async function search() {
    await expect(consent).not.toBeChecked();
    await consent.check();
    await submit.press("Enter");
  }
  await search();
  await expect(pane.getByRole("alert")).toBeFocused();
  await expect(field).toHaveValue("Exemple fictif");
  await search();
  await expect(pane.getByText(/^Aucune publication/)).toBeFocused();
  await search();
  const summary = pane.getByText(/^1 publication ·/);
  await expect(summary).toBeFocused();
  await expect(summary).toContainText("02/03/2026");
  const opener = pane.getByRole("button", { name: "Consulter la référence" });
  await opener.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Référence CNIL" });
  await expect(dialog.getByRole("link")).toBeFocused();
  await expect(dialog.getByText(/Consulté le/)).toContainText("02/03/2026");
  expect(
    await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  expect(calls).toBe(3);
});

const realOffice = process.env.CLAUSE_OFFICE_TEST === "1";
test(
  realOffice
    ? "Sélection Euro-Office · Judilibre fictif, validation de la portée et insertion vérifiée dans le DOCX"
    : "Sélection Word simulée · clavier, portée et protection de la citation pendant l’insertion",
  async ({ page, context }) => {
    if (realOffice) test.setTimeout(180000);
    const title = "Étude jurisprudentielle";
    const evidence = "Le client Boréal n’a pas payé.";
    if (!realOffice) {
      await page.route("**/api/office/sessions", (route) =>
        route.fulfill({ json: { config: {}, channel: "research" } }),
      );
      await page.addInitScript((selection) => {
        window.addEventListener("message", ({ source, data }) => {
          if (source !== window || data?.channel !== "research") return;
          const { command, channel, id } = data;
          const reply = (value: string | boolean) =>
            window.postMessage(
              { channel, id, type: "result", value },
              location.origin,
            );
          if (command === "clauseSelection") reply(selection);
          if (command === "append") {
            window.addEventListener("accept-citation", () => reply(true), {
              once: true,
            });
            document.body.dataset.citation = data.html;
          }
        });
        window.DocsAPI = {
          DocEditor: class {
            constructor(
              id: string,
              config: { events: { onDocumentReady(): void } },
            ) {
              document
                .getElementById(id)!
                .replaceWith(document.createElement("iframe"));
              config.events.onDocumentReady();
              window.postMessage(
                { channel: "research", type: "ready" },
                location.origin,
              );
            }
            destroyEditor() {}
            downloadAs() {}
          },
        };
      }, evidence);
    }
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
    if (realOffice) {
      await page
        .frameLocator(".office-frame iframe")
        .locator("#area_id")
        .focus();
      await page.keyboard.press("Control+Home");
      await page.keyboard.press("Shift+End");
    }
    await launch.click();
    const modal = page.getByRole("dialog", {
      name: "Jurisprudence sur la sélection",
    });
    const query = modal.getByLabel("Requête publique à relire");
    await expect(query).toBeFocused();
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
    await expect(modal.getByText(/^1 décision affichée/)).toBeFocused();
    const read = modal.getByRole("button", { name: "Lire et qualifier" });
    await read.click();
    await modal.getByRole("button", { name: "Fermer la décision" }).click();
    await expect(read).toBeFocused();
    await read.press("Enter");
    expect(sent).toEqual([
      { query: "facture impayée", jurisdiction: "cc", pageSize: 10 },
    ]);
    const opinion = modal.getByLabel("Texte intégral de la décision");
    await opinion.focus();
    await opinion.selectText();
    await modal.getByRole("button", { name: "Retenir cet extrait" }).click();
    await expect(modal.getByLabel("Portée pour le passage Word")).toBeFocused();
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
    if (!realOffice) {
      await expect(page.locator("body")).toHaveAttribute(
        "data-citation",
        /Les dates diffèrent/,
      );
      await expect(
        modal.getByRole("button", { name: "Fermer", exact: true }),
      ).toBeDisabled();
      await expect(
        modal.getByLabel("Motifs et limites de l’analogie"),
      ).toBeDisabled();
      await page.keyboard.press("Escape");
      await expect(modal).toBeVisible();
      await page.evaluate(() =>
        window.dispatchEvent(new Event("accept-citation")),
      );
    }
    await expect(
      page.getByText("Citation ajoutée à la fin du document."),
    ).toBeVisible({ timeout: 30000 });
    await expect(launch).toBeFocused();
    if (!realOffice) return;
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
  },
);
