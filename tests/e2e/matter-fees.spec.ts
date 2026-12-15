import { trialReceipts, verifyReceipt } from "./trial-receipts";
import { openMatterSection } from "./matter-navigation";
import mammoth from "mammoth";
import { test, expect } from "./fixtures";
import { emptySheet } from "../../shared/matter-practice";
import { emptyStatement } from "../../shared/matter-fees";
import { randomUUID } from "node:crypto";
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
