import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

test("Le retour d’audience alimente le compte rendu client et le renvoi confirmé", async ({
  page,
  context,
}) => {
  const title = "Audience de règlement fictive";
  const created = await context.request.post("/api/matters", {
    headers: { "x-peritumia-client": "local" },
    data: { title, client: "Mme A", area: "Civil" },
  });
  expect(created.ok()).toBe(true);
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "audience");
  await page.getByRole("button", { name: "Retour d’audience" }).click();
  const report = page.getByRole("dialog", { name: "Retour d’audience" });
  await expect(report).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await report.getByLabel("Date de l’audience").fill("2026-03-07");
  await report.getByLabel("Juridiction et chambre").fill("Tribunal fictif");
  await report
    .getByLabel("Objet de l’audience")
    .fill("Désaccord sur la facture");
  await report
    .getByLabel("Demandes et échanges")
    .fill("Le solde est contesté.");
  await report
    .getByLabel("Issue de l’audience")
    .fill("Le tribunal demande le justificatif bancaire.");
  await report.getByLabel("Renvoi à une nouvelle audience").check();
  expect(
    await report.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  const date = report.getByLabel("Date de renvoi", { exact: true });
  await date.fill("2026-03-06");
  await expect(report.getByRole("alert")).toContainText("postérieure");
  await date.fill("2026-03-19");
  const confirm = report.getByLabel("Je confirme la date");
  await confirm.check();
  await date.fill("2026-03-20");
  await expect(confirm).not.toBeChecked();
  const create = report.getByRole("button", {
    name: "Créer le compte rendu Word",
  });
  await expect(create).toBeDisabled();
  await confirm.check();
  await report.getByLabel("Rappel dans l’application").selectOption("7");
  await expect(report.getByText("Brouillon enregistré")).toBeVisible();
  const matter = await created.json();
  const pending = await context.request.get(
    "/api/matters/" + matter.id + "/deadlines",
    {
      headers: { "x-peritumia-client": "local" },
    },
  );
  expect(await pending.json()).toHaveLength(0);
  await page.reload();
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "audience");
  await page.getByRole("button", { name: "Retour d’audience" }).click();
  await expect(report.getByLabel("Demandes et échanges")).toHaveValue(
    "Le solde est contesté.",
  );
  await expect(date).toHaveValue("2026-03-20");
  await expect(report.getByLabel("Rappel dans l’application")).toHaveValue("7");
  await expect(confirm).not.toBeChecked();
  await expect(create).toBeDisabled();
  await confirm.check();
  await create.click();
  await expect(report.getByRole("status")).toContainText(
    "figure dans l’échéancier",
  );
  await report.getByRole("button", { name: "Retour au dossier" }).click();
  await openMatterSection(page, "echeances");
  const deadlines = page.getByRole("region", { name: "Échéances du dossier" });
  await expect(deadlines).toContainText("20 mars 2026");
  await deadlines
    .getByRole("button", { name: /Ouvrir la source · Compte rendu/ })
    .click();
  const history = page.getByRole("dialog", { name: "Historique du document" });
  await expect(history.locator("pre")).toContainText(
    "Le tribunal demande le justificatif bancaire.",
  );
  await expect(history.locator("pre")).toContainText(
    "Audience de renvoi le 20 mars 2026.",
  );
  await history.getByRole("button", { name: "Fermer", exact: true }).click();
  await deadlines.getByRole("button", { name: "Modifier l’échéance" }).click();
  const edit = page.getByRole("dialog", { name: "Modifier l’échéance" });
  await edit.getByLabel("Date de renvoi vérifiée").fill("2026-03-07");
  await expect(
    edit.getByRole("button", { name: "Confirmer l’échéance" }),
  ).toBeDisabled();
  await edit.getByRole("button", { name: "Annuler" }).click();
  await deadlines
    .getByRole("button", { name: "Marquer l’échéance comme traitée" })
    .click();
  await expect(deadlines.getByRole("article")).toHaveCount(0);
});
