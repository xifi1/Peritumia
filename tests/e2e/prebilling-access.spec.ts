import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import { trialReceipts, verifyReceipt } from "./trial-receipts";

const headers = { "x-peritumia-client": "local" };
async function openBilling(page: Page) {
  const request = page.context().request;
  const matter = await request.post("/api/matters", {
    headers,
    data: {
      title: "Essai de préfacturation",
      client: "Client fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(matter.ok(), await matter.text()).toBe(true);
  const { id } = await matter.json();
  const fees = "/api/matters/" + id + "/fees";
  const line = {
    id: randomUUID(),
    kind: "service",
    date: "2025-01-03",
    label: "Entretien",
    cents: 10050,
    approval: "",
  };
  const saved = await request.post(fees, {
    headers,
    data: {
      expected: 0,
      content: { scope: "", convention: "", terms: "", entries: [line] },
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Essai de préfacturation/ }).click();
  await openMatterSection(page, "honoraires");
  const panel = page.getByRole("region", {
    name: "Préfacturation et règlements",
  });
  const dialog = page.getByRole("dialog");
  const action = (name: string) =>
    panel.getByRole("button", { name, exact: true });
  const confirm = dialog.getByLabel("J’ai vérifié ces données");
  const submit = async (name: string) => {
    await expect(confirm).not.toBeChecked();
    await expect(confirm).toBeEnabled();
    await confirm.press("Space");
    await dialog.getByRole("button", { name, exact: true }).press("Enter");
  };
  return { panel, action, dialog, confirm, submit, path: fees + "/prebilling" };
}

test("Préfacturation au clavier · versement partiel, relance et solde sur écran étroit", async ({
  page,
}) => {
  await trialReceipts(page.context().request);
  const { panel, dialog, action, confirm, submit, path } =
    await openBilling(page);
  await page.setViewportSize({ width: 320, height: 844 });
  const row = panel.getByRole("article");
  const prepare = action("Préparer la préfacturation");
  const checkFit = async () => {
    await expect(dialog).toBeVisible();
    expect(
      await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    expect((await confirm.boundingBox())?.width).toBeGreaterThanOrEqual(20);
  };
  await prepare.press("Enter");
  const decision = dialog.getByLabel("Décision pour Entretien");
  await decision.selectOption("defer");
  await expect(confirm).toBeDisabled();
  await decision.selectOption("gift");
  await expect(confirm).toBeDisabled();
  await decision.selectOption("charge");
  await checkFit();
  await submit("Valider la préfacturation");
  await expect(row).toBeFocused();
  await expect(row).toContainText(/À facturer · 100,50/);
  await action("Rattacher une facture").press("Enter");
  const reference = dialog.getByLabel("Référence de la facture");
  await reference.fill("PF-FICTIVE");
  await dialog.getByLabel("Date d’échéance").fill("2025-03-04");
  await confirm.press("Space");
  await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(action("Rattacher une facture")).toBeFocused();
  await action("Rattacher une facture").press("Enter");
  await expect(reference).toHaveValue("PF-FICTIVE");
  await checkFit();
  await submit("Rattacher une facture");
  await expect(row).toBeFocused();
  await expect(row).toContainText(/En retard · 100,50/);
  const payment = "Enregistrer un règlement";
  const amount = dialog.getByLabel("Montant reçu en euros");
  const paymentRef = dialog.getByLabel("Référence unique du règlement");
  await action(payment).press("Enter");
  await paymentRef.fill("VIR-01");
  await verifyReceipt(dialog);
  for (const invalid of ["0", "100,51", "10.000"]) {
    await amount.fill(invalid);
    await expect(amount).toHaveAttribute("aria-invalid", "true");
    await expect(confirm).toBeDisabled();
  }
  await amount.fill("40,50");
  await checkFit();
  await page.route(
    path,
    (route) =>
      route.fulfill({
        status: 409,
        json: { error: "Règlement déjà ventilé." },
      }),
    { times: 1 },
  );
  await submit(payment);
  await expect(dialog.getByRole("alert")).toBeFocused();
  await expect(paymentRef).toBeEditable();
  await paymentRef.fill("VIR-02");
  await submit(payment);
  await expect(row).toBeFocused();
  await expect(row).toContainText(/En retard · 60,00/);
  await action("Préparer une relance").press("Enter");
  await expect(dialog.getByLabel("Texte à transmettre")).toHaveValue(/60,00/);
  await checkFit();
  await submit("Confirmer la relance");
  await expect(row).toBeFocused();
  await expect(panel.getByText(/Relance du jour/)).toBeVisible();
  await action(payment).press("Enter");
  await expect(paymentRef).toHaveValue("");
  await paymentRef.fill("VIR-03");
  await verifyReceipt(dialog);
  await amount.fill("60");
  await submit(payment);
  await expect(row).toBeFocused();
  await expect(row).toContainText(/Soldé · 0,00/);
  await expect(panel.getByText(/Relance du jour/)).toHaveCount(0);
  await expect(action(payment)).toHaveCount(0);
  await expect(action("Préparer une relance")).toHaveCount(0);
  expect(
    await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});

test("Préfacturation · une erreur CSV conserve la facture et le bouton de reprise", async ({
  page,
}) => {
  const { panel, action, submit } = await openBilling(page);
  await action("Préparer la préfacturation").press("Enter");
  await submit("Valider la préfacturation");
  const csv = action("Exporter en CSV");
  await page.route(
    "**/prebilling/*/export",
    (route) =>
      route.fulfill({
        status: 503,
        json: { error: "Export indisponible." },
      }),
    { times: 1 },
  );
  await csv.press("Enter");
  await expect(panel.getByRole("alert")).toContainText("Export indisponible");
  await expect(csv).toBeFocused();
  await expect(action("Rattacher une facture")).toBeVisible();
  const download = page.waitForEvent("download");
  await csv.press("Enter");
  await download;
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await expect(csv).toBeFocused();
  await expect(panel).toContainText("1 export CSV demandé");
});

test("Préfacturation · une facture rattachée ailleurs préserve la saisie devenue obsolète", async ({
  page,
  context,
}) => {
  const { action, dialog, panel, submit, path } = await openBilling(page);
  await action("Préparer la préfacturation").press("Enter");
  await submit("Valider la préfacturation");
  await action("Rattacher une facture").press("Enter");
  await dialog.getByLabel("Référence de la facture").fill("Ancienne référence");
  await dialog.getByLabel("Date d’échéance").fill("2025-03-04");
  await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
  const { revision, batches } = await (
    await context.request.get(path, { headers })
  ).json();
  const saved = await context.request.post(path, {
    headers,
    data: {
      expected: revision,
      action: {
        kind: "invoice",
        id: batches[0].id,
        reference: "Référence actuelle",
        due: "2025-03-05",
      },
      confirmed: true,
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await submit("Rattacher une facture");
  await expect(dialog.getByRole("alert")).toBeFocused();
  await expect(dialog.getByLabel("Référence de la facture")).not.toBeEditable();
  await dialog
    .getByRole("button", { name: "Actualiser", exact: true })
    .press("Enter");
  await expect(panel).toContainText("Référence actuelle");
  await page.reload();
  await page
    .getByRole("button", {
      name: /^Reprendre · Préfacturation et règlements · Essai de préfacturation/,
    })
    .press("Enter");
  await expect(dialog).toContainText("lecture seule");
  await expect(dialog).toContainText("Ancienne référence");
  await expect(
    dialog.getByRole("button", { name: "Rattacher une facture" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(panel.getByRole("article")).toBeFocused();
  await expect(panel).toContainText("Référence actuelle");
});
