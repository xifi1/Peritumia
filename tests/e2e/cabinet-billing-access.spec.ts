import { expect, test } from "./fixtures";
import { trialReceipts, verifyReceipt } from "./trial-receipts";

test("Facturation · vérifier le débiteur et garder le clavier après règlement puis annulation", async ({
  page,
}) => {
  await trialReceipts(page.context().request);
  await page.goto("/app");
  await page.getByRole("button", { name: "Clients et cabinet" }).click();
  await page.getByRole("button", { name: "Facturation", exact: true }).click();
  const filter = page.getByLabel("État des dossiers");
  const launch = page.getByRole("button", { name: "Ventiler un règlement" });
  const dialog = page.getByRole("dialog", { name: "Ventiler un règlement" });
  const first = dialog.getByLabel(/Montant pour FAC-ESSAI-01/);
  const second = dialog.getByLabel(/Montant pour FAC-ESSAI-02/);
  const check = dialog.getByRole("checkbox");
  await launch.press("Enter");
  await dialog.getByLabel("Référence du règlement").fill("ESSAI-ACCÈS");
  await dialog.getByLabel("Montant reçu").fill("240");
  await first.fill("240");
  await verifyReceipt(dialog);
  await check.check();
  // Matching display names do not establish that the debtors are the same.
  await first.clear();
  await second.fill("240");
  await expect(check).not.toBeChecked();
  await expect(
    dialog.getByLabel("Référence des instructions vérifiées"),
  ).toHaveValue("");
  await expect(check).toBeDisabled();
  await second.fill("240,01");
  await expect(second).toHaveAttribute("aria-invalid", "true");
  await expect(second).toHaveAccessibleDescription(/240,00/);
  await second.fill("240");
  const instructions = dialog.getByLabel(
    "Référence des instructions vérifiées",
  );
  await instructions.fill("Mandat du second dossier");
  const date = dialog.getByLabel("Date du versement");
  const today = await date.inputValue();
  await date.fill("2099-12-31");
  await expect(date).toHaveAccessibleDescription(/future/);
  await expect(check).toBeDisabled();
  await date.fill(today);
  await page.setViewportSize({ width: 320, height: 740 });
  await check.check();
  expect(
    await check.evaluate((el) => el.getBoundingClientRect().width),
  ).toBeGreaterThanOrEqual(20);
  expect(
    await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await first.fill("1");
  await dialog.getByLabel("Qualité du payeur").selectOption("agent");
  const payer = dialog.getByLabel("Nom du payeur");
  await payer.fill("Mandataire fictif A");
  const contract = dialog.getByRole("group", { name: /Maintenance/ });
  const mandate = contract.getByLabel(/Référence du mandat vérifié/);
  await expect(
    contract.getByLabel("Référence des instructions vérifiées"),
  ).toHaveValue("Mandat du second dossier");
  await mandate.fill("Mandat A");
  await payer.fill("Mandataire fictif B");
  await expect(mandate).toHaveValue("");
  await second.clear();
  await expect(instructions).toHaveValue("Courrier fictif 01");
  await page.keyboard.press("Escape");
  await expect(launch).toBeFocused();

  await filter.selectOption("waiting");
  const card = page.getByRole("article").filter({ hasText: "FAC-ESSAI-02" });
  const pay = card.getByRole("button", { name: "Régler ce dossier" });
  await pay.press("Enter");
  await dialog.getByLabel("Référence du règlement").fill("ESSAI-ACCÈS");
  await dialog.getByLabel("Montant reçu").fill("240");
  await second.fill("240");
  await verifyReceipt(dialog);
  await check.check();
  const submit = dialog.getByRole("button", {
    name: "Enregistrer le règlement",
  });
  const endpoint = "**/api/cabinet/billing";
  await page.route(endpoint, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fulfill({
      status: 400,
      json: { error: "Référence de règlement à corriger." },
    });
  });
  await submit.press("Enter");
  await expect(dialog.getByRole("alert")).toBeFocused();
  await expect(check).not.toBeChecked();
  await page.unroute(endpoint);
  await check.check();
  await submit.press("Enter");
  await expect(card).toHaveCount(0);
  await expect(filter).toBeFocused();
  await filter.selectOption("all");
  const summary = card.getByText("Règlements (1)");
  await summary.press("Enter");
  await card
    .getByRole("button", { name: "Annuler ce versement" })
    .press("Enter");
  const correction = page.getByRole("dialog", { name: "Annuler ce versement" });
  const confirm = correction.getByRole("checkbox");
  await correction.getByLabel("Motif de correction").fill("   ");
  await correction
    .getByLabel("Référence comptable de correction")
    .fill("COR-01");
  await expect(confirm).toBeDisabled();
  await correction
    .getByLabel("Motif de correction")
    .fill("Essai de correction");
  await confirm.check();
  await correction
    .getByRole("button", { name: "Confirmer l’annulation" })
    .press("Enter");
  await expect(card).toContainText("Annulé le");
  await expect(summary).toBeFocused();
});
