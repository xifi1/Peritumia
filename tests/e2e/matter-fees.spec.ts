import { trialReceipts, verifyReceipt } from "./trial-receipts";
import { openMatterSection } from "./matter-navigation";
import mammoth from "mammoth";
import { test, expect } from "./fixtures";
import { emptySheet } from "../../shared/matter-practice";
import { emptyStatement } from "../../shared/matter-fees";
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

test("Honoraires · un conflit entre onglets ne valide pas une mission concurrente", async ({
  page,
  context,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const title = "Mission inter-onglets";
  const result = await context.request.post("/api/matters", {
    headers,
    data: {
      title,
      client: "Client fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  const { id } = await result.json();
  const url = "/api/matters/" + id + "/fees";
  const open = async (tab: Page) => {
    await tab.goto("/app");
    await tab
      .getByRole("button", { name: "Mes dossiers", exact: true })
      .click();
    await tab.getByRole("button", { name: new RegExp(title) }).click();
    await openMatterSection(tab, "honoraires");
    await tab.getByRole("button", { name: "Renseigner la mission" }).click();
    const field = tab.getByLabel("Mission convenue");
    await expect(field).toBeEditable();
    return field;
  };
  const first = await open(page);
  const other = await context.newPage();
  const second = await open(other);
  await second.fill("Mission du second onglet");
  await expect(other.getByText("Brouillon enregistré")).toBeVisible();
  await first.fill("Mission du premier onglet");
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText(/Brouillon modifié dans un autre onglet/),
  ).toBeVisible();
  const save = dialog.getByRole("button", { name: "Enregistrer", exact: true });
  await save.press("Enter");
  await expect(dialog.getByText(/Vérifiez le brouillon/)).toBeFocused();
  await expect(first).toHaveValue("Mission du premier onglet");
  expect(
    (await (await context.request.get(url, { headers })).json()).revision,
  ).toBe(0);
  page.once("dialog", (d) => d.accept());
  await dialog
    .getByRole("button", { name: "Recharger la version enregistrée" })
    .click();
  await expect(first).toHaveValue("Mission du second onglet");
  await save.press("Enter");
  await expect(dialog).toHaveCount(0);
  expect(
    await (await context.request.get(url, { headers })).json(),
  ).toMatchObject({ revision: 1, scope: "Mission du second onglet" });
  await other.close();
});

test("Honoraires · retrouver la commande au clavier et relire une ligne désormais figée", async ({
  page,
  context,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const title = "Diligence du cabinet";
  const response = await context.request.post("/api/matters", {
    headers,
    data: {
      title,
      client: "Client fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(response.ok()).toBe(true);
  const { id } = await response.json();
  await page.goto("/app");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  await button("Mes dossiers").click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "honoraires");
  await page.setViewportSize({ width: 320, height: 844 });
  const mission = button("Renseigner la mission");
  await mission.press("Enter");
  await dialog.getByLabel("Mission convenue").fill("Relecture du projet");
  const save = button("Enregistrer");
  await save.press("Enter");
  await expect(mission).toBeFocused();
  const add = button("Ajouter une ligne au relevé");
  await add.press("Enter");
  await expect(dialog.getByLabel("Nature de la ligne")).toBeEnabled();
  await expect(dialog.locator('option[value="advance"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
  await add.press("Enter");
  const label = dialog.getByLabel("Libellé pour le client");
  await label.fill("Rédaction");
  const amount = dialog.getByLabel("Montant TTC en euros");
  await amount.fill("125,400");
  await save.press("Enter");
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("deux décimales");
  await expect(alert).toBeFocused();
  await expect(alert).toBeInViewport();
  await amount.fill("125,40");
  await save.press("Enter");
  const edit = button("Modifier Rédaction");
  await expect(edit).toBeFocused();
  await edit.press("Enter");
  await amount.fill("135.45");
  await save.press("Enter");
  await expect(edit).toBeFocused();
  await edit.press("Enter");
  await label.fill("À relire");
  await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
  await button("Préparer la préfacturation").press("Enter");
  const confirm = dialog.getByLabel("J’ai vérifié ces données");
  await expect(confirm).toBeEnabled();
  await confirm.press("Space");
  await button("Valider la préfacturation").press("Enter");
  await expect(edit).toHaveCount(0);
  await page.reload();
  await page
    .getByRole("button", {
      name: /^Reprendre · Prestation ou règlement · Diligence du cabinet/,
    })
    .press("Enter");
  await expect(label).toHaveValue("À relire");
  await expect(label).not.toBeEditable();
  await expect(alert).toContainText("préfacturation validée");
  await expect(alert).toBeFocused();
  await expect(save).toBeDisabled();
  await expect(button("Retirer la ligne")).toBeDisabled();
  await button("Recharger le relevé").press("Enter");
  await expect(
    page.getByRole("heading", { name: "Honoraires du dossier" }),
  ).toBeFocused();
  const fees = await (
    await context.request.get("/api/matters/" + id + "/fees", { headers })
  ).json();
  expect(fees.entries).toMatchObject([{ label: "Rédaction", cents: 13545 }]);
  // An existing prebill sits above the next line. Its refresh must not
  // collapse the history and push the focused command out of view.
  await expect(button("Rattacher une facture")).toBeVisible();
  await add.press("Enter");
  await label.fill("Entretien");
  await amount.fill("70");
  const updated = page.waitForResponse(
    (r) =>
      r.url().endsWith("/fees/prebilling") && r.request().method() === "GET",
  );
  await save.press("Enter");
  await updated;
  await expect(button("Préparer la préfacturation")).toBeEnabled();
  const next = button("Modifier Entretien");
  await expect(next).toBeFocused();
  await expect(next).toBeInViewport();
});

test("Le cabinet prépare le relevé client avec un supplément accepté et une provision", async ({
  page,
}) => {
  await trialReceipts(page.context().request);
  const headers = { "x-peritumia-client": "local" };
  await page.context().request.post("/api/matters", {
    headers,
    data: {
      title: "Honoraires du pilote",
      client: "Client fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Honoraires du pilote/ }).click();
  await openMatterSection(page, "honoraires");
  const panel = page.getByRole("region", { name: "Honoraires du dossier" });
  await panel.getByRole("button", { name: "Renseigner la mission" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Mission convenue").fill("Relecture du contrat");
  await dialog
    .getByLabel("Référence de la convention")
    .fill("Convention 2026-09");
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await panel
    .getByRole("button", { name: "Ajouter une ligne au relevé" })
    .click();
  await dialog.getByLabel("Nature de la ligne").selectOption("advance");
  await dialog.getByLabel("Libellé pour le client").fill("Provision initiale");
  await dialog.getByLabel("Montant TTC en euros").fill("150,50");
  await verifyReceipt(dialog);
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await panel
    .getByRole("button", { name: "Ajouter une ligne au relevé" })
    .click();
  await dialog.getByLabel("Nature de la ligne").selectOption("proposed");
  await dialog
    .getByLabel("Libellé pour le client")
    .fill("Nouvelle négociation");
  await dialog.getByLabel("Montant TTC en euros").fill("280");
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await panel
    .getByRole("button", { name: "Modifier Nouvelle négociation" })
    .click();
  await dialog.getByLabel("Nature de la ligne").selectOption("agreed");
  await dialog
    .getByLabel("Référence de l’accord du client")
    .fill("Avenant A signé le 5 mai");
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await expect(panel).toContainText("Avenant A signé le 5 mai");
  const download = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Exporter le relevé Word" }).click();
  const path = await (await download).path();
  const text = (await mammoth.extractRawText({ path: path! })).value;
  expect(text).toContain("Relevé d’activité");
  expect(text).not.toContain("AC-01");
  expect(text).toContain("Travail supplémentaire accepté");
  expect(text).toContain("Avenant A signé le 5 mai");
  expect(text).toContain("Convention 2026-09");
  expect(text).toMatch(/Total des provisions reçues · 150,50/);
});

test("Une fiche modifiée pendant la fermeture conserve le brouillon en lecture seule", async ({
  page,
  context,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const request = context.request;
  const create = await request.post("/api/matters", {
    headers,
    data: {
      title: "Relecture de fiches",
      client: "Client fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(create.ok()).toBe(true);
  const { id } = await create.json();
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Relecture de fiches/ }).click();
  const dialog = page.getByRole("dialog");
  const entry = {
    id: randomUUID(),
    kind: "service",
    date: "2026-12-01",
    label: "Rendez-vous",
    cents: null,
    approval: "",
  };
  for (const scenario of [
    {
      section: "honoraires",
      route: "fees",
      field: "Mission convenue",
      open: "Renseigner la mission",
      submit: "Enregistrer",
      content: {
        ...emptyStatement(),
        scope: "Version du cabinet",
        entries: [entry],
      },
    },
    {
      section: "honoraires",
      route: "fees",
      field: "Libellé pour le client",
      open: "Modifier Rendez-vous",
      submit: "Enregistrer",
      content: {
        ...emptyStatement(),
        revision: 1,
        scope: "Version du cabinet",
        entries: [{ ...entry, label: "Version du cabinet" }],
      },
    },
    {
      section: "options",
      route: "options",
      field: "Objectif du client",
      open: "Comparer les options",
      submit: "Enregistrer la fiche",
      content: {
        ...emptySheet(),
        objective: "Version du cabinet",
        options: [
          { kind: "mediation", description: "", cost: "", duration: "" },
        ],
      },
    },
  ] as const) {
    await openMatterSection(page, scenario.section);
    await page
      .getByRole("button", { name: scenario.open, exact: true })
      .click();
    const field = dialog.getByLabel(scenario.field);
    await field.fill("Passage à reprendre");
    await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
    await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
    const { revision, ...content } = scenario.content;
    const updated = await request.post(`/api/matters/${id}/${scenario.route}`, {
      headers,
      data: { expected: revision, content },
    });
    expect(updated.ok(), await updated.text()).toBe(true);
    await page
      .getByRole("button", { name: scenario.open, exact: true })
      .click();
    await expect(field).toHaveValue("Passage à reprendre");
    await expect(
      dialog.getByText(/Votre brouillon est affiché en lecture seule/),
    ).toBeVisible();
    await expect(field).not.toBeEditable();
    await expect(
      dialog.getByRole("button", { name: scenario.submit, exact: true }),
    ).toBeDisabled();
    page.once("dialog", (confirmation) => confirmation.accept());
    await dialog.getByRole("button", { name: "Effacer le brouillon" }).click();
    await expect(field).toHaveValue("Version du cabinet");
    await expect(field).toBeEditable();
    await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
  }
});
