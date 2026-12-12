import { test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
test("Un premier contact et un homonyme restent traçables à l’ouverture du dossier", async ({
  page,
  context,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const old = await context.request.post("/api/matters", {
    headers,
    data: {
      title: "Dossier antérieur",
      client: "Élisa Neige",
      visibility: "private",
      area: "Civil",
    },
  });
  expect(old.ok()).toBe(true);
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page
    .getByRole("button", { name: "Premiers contacts et conflits" })
    .click();
  await page.getByRole("button", { name: "Nouveau premier contact" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Client ou organisation").fill("Alice Bernard");
  await dialog.getByRole("button", { name: "Ajouter une partie" }).click();
  await dialog.getByLabel("Nom de la partie 2").fill("Neige Elisa");
  await dialog.getByRole("button", { name: "Vérifier les noms" }).click();
  await expect(
    dialog.getByText(/Élisa Neige.*Dossier antérieur/),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Enregistrer le premier contact" })
    .click();
  await dialog
    .getByRole("combobox", { name: "Décision", exact: true })
    .selectOption("homonym");
  await dialog
    .getByLabel("Rapprochement concerné")
    .selectOption({ label: "Neige Elisa / Élisa Neige · Dossier antérieur" });
  await dialog
    .getByLabel("Motif de ma décision")
    .fill("Personnes distinctes après vérification.");
  await dialog.getByRole("button", { name: "Enregistrer ma décision" }).click();
  await expect(dialog.getByText("Décision enregistrée.")).toBeVisible();
  await dialog
    .getByRole("button", { name: "Ouvrir un dossier pour ce contact" })
    .click();
  await dialog
    .getByLabel("Intitulé du dossier")
    .fill("Dossier ouvert après contrôle");
  await dialog.getByRole("button", { name: "Vérifier les noms" }).click();
  await expect(
    dialog.getByRole("heading", { name: "Rapprochements à examiner" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Créer le dossier" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Dossier ouvert après contrôle",
      exact: true,
    }),
  ).toBeVisible();
  await openMatterSection(page, "gestion");
  await page.getByRole("button", { name: "Contrôle des parties" }).click();
  await expect(
    dialog.getByText(/Homonyme écarté.*Personnes distinctes/),
  ).toBeVisible();
});
