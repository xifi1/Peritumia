import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import type { WatchView, WatchRun } from "../../shared/judilibre-watch";
const headers = { "x-peritumia-client": "local" };
test("Dossier · vérifier sur Judilibre, créer une veille et lire les nouveautés manuellement", async ({
  page,
}) => {
  const request = page.context().request;
  const title = "Dossier Judilibre fictif";
  const created = await request.post("/api/matters", {
    headers,
    data: {
      title,
      client: "Mme Confidentielle",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(created.ok()).toBe(true);
  const mid = (await created.json()).id;
  const quote = "La facture est intégralement réglée.";
  const reference = "21-34.567";
  const id = "a".repeat(24);
  const hit = {
    id,
    title: "Décision fictive de la Cour",
    number: reference,
    url: "https://www.courdecassation.fr/decision/" + id,
    date: "2025-03-24",
    ecli: "ECLI:FR:CCASS:2025:C100012",
    environment: "sandbox" as const,
  };
  const imported = await request.post("/api/import", {
    headers,
    multipart: {
      matterId: mid,
      file: {
        name: "Écrit.md",
        mimeType: "text/markdown",
        buffer: Buffer.from(
          "Mme Confidentielle cite le pourvoi n° " +
            reference +
            " « " +
            quote +
            " »",
        ),
      },
    },
  });
  expect(imported.ok()).toBe(true);
  let detailCalls = 0,
    searches = 0;
  let outbound: unknown;
  await page.route("**/judilibre/reference", async (route) => {
    outbound = route.request().postDataJSON();
    await route.fulfill({
      json: {
        results: [hit],
        total: 1,
        hasMore: false,
        page: 0,
        pageSize: 10,
        environment: "sandbox",
      },
    });
  });
  await page.route("**/judilibre/decisions/*", async (route) => {
    detailCalls++;
    expect(route.request().url()).toMatch(
      new RegExp("/judilibre/decisions/" + id + "$"),
    );
    await route.fulfill({
      json: {
        ...hit,
        sourceToken: crypto.randomUUID(),
        text: "Réponse de la Cour\n" + quote,
      },
    });
  });
  // Keep the real local save and edit endpoints. Only fake the manual provider
  // cycle and subsequent view so no configured credentials can be used.
  let saved: WatchView | undefined;
  await page.route("**/judilibre/watches*", async (route) => {
    const action =
      route.request().method() === "POST"
        ? route.request().postDataJSON()
        : undefined;
    if (!action || action.action === "save") {
      const local = await route.fetch();
      expect(local.ok()).toBe(true);
      saved = {
        ...(await local.json()),
        configured: true,
        environment: "sandbox",
      };
    } else {
      const watch = saved!.watches[0],
        selection = saved!.selected!;
      expect(action.id).toBe(watch.id);
      expect(action.expected).toBe(watch.revision);
      if (action.action === "run") {
        searches++;
        expect(action.consent).toBe(true);
        expect(action.criteria).toEqual({
          query: "rupture du contrat",
          jurisdiction: "cc",
          chamber: "soc",
        });
        expect(JSON.stringify(action)).not.toContain("Confidentielle");
        const at = new Date().toISOString();
        const report: WatchRun = {
          id: crypto.randomUUID(),
          at,
          criteria: watch.criteria,
          environment: "sandbox",
          page: 0,
          returned: 1,
          total: 42,
          hasMore: true,
          added: 1,
        };
        watch.latest = report;
        watch.unread = 1;
        watch.count = 1;
        selection.history = [report];
        selection.historyCount = 1;
        selection.total = 1;
        selection.items = [
          {
            decision: hit,
            environment: "sandbox",
            firstRun: report.id,
            firstSeen: at,
            lastSeen: at,
            readAt: null,
          },
        ];
      } else {
        expect(action.action).toBe("read");
        expect(action.read).toBe(true);
        expect(action.decisionId).toBe(id);
        selection.items[0].readAt = new Date().toISOString();
        watch.unread = 0;
      }
      watch.revision++;
    }
    await route.fulfill({ json: saved });
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "citations");
  const audit = page.getByRole("region", { name: "Références juridiques" });
  await audit
    .getByLabel("Écrit à contrôler")
    .selectOption({ label: "Écrit.md" });
  await audit.getByRole("button", { name: "Contrôler localement" }).click();
  const check = audit.getByRole("button", { name: "Contrôler sur Judilibre" });
  await expect(check).toBeVisible();
  expect(outbound).toBeUndefined();
  await check.click();
  const compare = audit.getByRole("button", {
    name: "Lire et comparer dans Judilibre",
  });
  await expect(compare).toBeVisible();
  expect(outbound).toEqual({ reference, consent: true });
  expect(detailCalls).toBe(0);
  await compare.click();
  const dialog = page.getByRole("dialog", { name: "Décision Judilibre" });
  await expect(dialog).toContainText("Concordance textuelle");
  await expect(dialog).toContainText("Réponse de la Cour · titre repéré");
  await dialog.getByRole("button", { name: "Fermer la décision" }).click();

  await audit
    .getByText("Veille jurisprudentielle du dossier", { exact: true })
    .click();
  await audit.getByRole("button", { name: "Créer une veille" }).click();
  await audit.getByLabel("Intitulé de la veille").fill("Mme Confidentielle");
  await audit.getByLabel("Mots-clés à transmettre").fill("contrat");
  await audit.getByRole("button", { name: "Enregistrer la veille" }).click();
  await audit.getByRole("button", { name: "Modifier les critères" }).click();
  await audit.getByLabel("Mots-clés à transmettre").fill("rupture du contrat");
  await audit.getByRole("combobox", { name: "Chambre" }).selectOption("soc");
  await audit.getByRole("button", { name: "Enregistrer la veille" }).click();
  await expect(audit).toContainText("Chambre sociale");
  expect(searches).toBe(0);
  await audit.getByRole("button", { name: "Interroger Judilibre" }).click();
  await expect(audit).toContainText("1 nouvelle décision");
  await expect(audit).toContainText("résultats partiels");
  await expect(
    audit.getByRole("button", { name: "Interroger la page 2" }),
  ).toBeVisible();
  await audit
    .getByRole("button", { name: "Lire la décision via Judilibre" })
    .click();
  await expect(dialog.getByLabel("Texte intégral de la décision")).toHaveValue(
    "Réponse de la Cour\n" + quote,
  );
  await dialog.getByRole("button", { name: "Fermer la décision" }).click();
  await audit.getByRole("button", { name: "Marquer comme lue" }).click();
  await expect(
    audit.getByRole("button", { name: "Marquer à lire" }),
  ).toBeVisible();
  await audit
    .getByText("Historique des interrogations (1)", { exact: true })
    .click();
  await expect(
    audit.getByRole("button", { name: "Afficher ces résultats" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect(searches).toBe(1);
  expect(detailCalls).toBe(2);
  await audit
    .getByRole("button", { name: "Lire la décision via Judilibre" })
    .click();
  await dialog
    .getByRole("button", { name: "Utiliser comme source IA" })
    .click();
  await expect(page.getByLabel("Dossier de la conversation")).toHaveValue(mid);
  await expect(
    page.getByRole("group", { name: "Décisions Judilibre sélectionnées" }),
  ).toContainText(hit.title);
  expect(searches).toBe(1);
  expect(detailCalls).toBe(3);
});
