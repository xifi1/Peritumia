import { openMatterSection } from "./matter-navigation";
import mammoth from "mammoth";
import { test, expect } from "./fixtures";
test("Le cabinet prépare le relevé client avec un supplément accepté et une provision", async ({
  page,
}) => {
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
  expect(text).toContain("Travail supplémentaire accepté");
  expect(text).toContain("Avenant A signé le 5 mai");
  expect(text).toContain("Convention 2026-09");
  expect(text).toMatch(/Total des provisions reçues · 150,50/);
});
