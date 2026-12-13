import { openMatterSection } from "./matter-navigation";
import { cabinetTest as test, expect } from "./fixtures";
import { randomUUID } from "node:crypto";
test("Comparatif Judilibre, veille consentie et contrôle d’une version avant visa", async ({
  page,
}) => {
  const request = page.context().request;
  async function post(url: string, data: unknown) {
    const result = await request.post("/api/" + url, {
      headers: { "x-peritumia-client": "local" },
      data,
    });
    expect(result.ok(), await result.text()).toBe(true);
    return result.json();
  }
  await post("judilibre/settings", {
    mode: "key",
    environment: "sandbox",
    keyId: "judilibre-e2e-fictif",
  });
  const { id } = await post("matters", {
    title: "Épreuve jurisprudentielle",
    client: "Fictif",
    visibility: "private",
    area: "Civil",
  });
  await post("drafts", {
    matterId: id,
    title: "Conclusions de contrôle",
    html: "<p>Pourvoi 24-19.876 « Le motif concerne EntrepriseExemple. »</p>",
  });
  await post("matters/" + id + "/judilibre/watches", {
    id: randomUUID(),
    action: "save",
    expected: 0,
    title: "Jurisprudence de test",
    criteria: { query: "préavis", jurisdiction: "cc" },
  });
  await page.goto("/app");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Mes dossiers").click();
  await page.getByRole("button", { name: /Épreuve jurisprudentielle/ }).click();
  await openMatterSection(page, "citations");
  await page
    .getByText("Comparer les décisions Judilibre", { exact: true })
    .click();
  await page.getByLabel("Recherche transmise à Judilibre").fill("préavis");
  await button("Rechercher pour le tableau").click();
  await page.getByRole("button", { name: /Lire et sélectionner/ }).click();
  await button("Ajouter au tableau de jurisprudence").click();
  await expect(
    page.getByText("Décision enregistrée dans le tableau du dossier."),
  ).toBeVisible();
  await button("Fermer la décision").click();
  await expect(button("Exporter la sélection Excel")).toBeEnabled();
  const download = page.waitForEvent("download");
  await button("Exporter la sélection Excel").click();
  expect((await download).suggestedFilename()).toBe("jurisprudence.xlsx");
  await page
    .getByText("Programmer les veilles et traiter les alertes", { exact: true })
    .click();
  await page.getByLabel("Source à surveiller").selectOption({ index: 1 });
  await expect(button("Activer la veille programmée")).toBeDisabled();
  await page.getByLabel(/J’autorise la transmission périodique/).check();
  await button("Activer la veille programmée").click();
  await button("Arrêter cette programmation").click();
  await expect(button("Arrêter cette programmation")).toHaveCount(0);
  await button("Mes documents").click();
  await button("Historique de Conclusions de contrôle").click();
  const report = page
    .locator("summary")
    .filter({ hasText: "référence(s) à examiner" });
  await report.click();
  await button("Vérifier la portée").click();
  await page.getByLabel("Date d’application à vérifier").fill("2025-04-04");
  await page
    .getByLabel("Motifs et limites")
    .fill("Réserve sur le contexte du pourvoi.");
  await button("Enregistrer le contrôle").click();
  await expect(button("Enregistrer le contrôle")).toHaveCount(0);
  await expect(report.locator("..")).toHaveJSProperty("open", true);
  await expect(
    page.getByText("Réserve sur le contexte du pourvoi.", { exact: true }),
  ).toBeVisible();
});
