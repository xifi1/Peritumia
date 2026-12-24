import { trialReceipts, verifyReceipt } from "./trial-receipts";
import { randomUUID } from "node:crypto";
import type { APIRequestContext } from "@playwright/test";
import { cabinetTest as test, expect, register } from "./fixtures";
import { dayInParis } from "../../shared/prebilling";

const headers = { "x-peritumia-client": "local" };
async function post(client: APIRequestContext, path: string, data: unknown) {
  const response = await client.post("/api" + path, { headers, data });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

test("Fiche client et règlement réparti entre deux dossiers", async ({
  page,
  context,
}) => {
  const client = context.request;
  await trialReceipts(client);
  const today = dayInParis();
  for (const [title, reference] of [
    ["Affaire Plume", "F-11"],
    ["Conseil Bastide", "F-12"],
  ]) {
    const matter = await post(client, "/matters", {
      title,
      client: "Librairie du Canal",
      area: "Civil",
      visibility: "team",
    });
    const path = "/matters/" + matter.id + "/fees";
    await post(client, path, {
      expected: 0,
      content: {
        terms: "",
        convention: "",
        scope: "",
        entries: [
          {
            id: randomUUID(),
            date: today,
            label: "Analyse",
            kind: "service",
            cents: 10000,
            approval: "",
          },
        ],
      },
    });
    const { batches } = await post(client, path + "/prebilling", {
      expected: 0,
      confirmed: true,
      action: {
        kind: "validate",
        through: today,
        statement: 1,
        useAdvances: false,
        reasons: {},
        decisions: {},
        note: "",
      },
    });
    await post(client, path + "/prebilling", {
      expected: 1,
      confirmed: true,
      action: {
        kind: "invoice",
        id: batches[0].id,
        reference,
        due: "2020-01-01",
      },
    });
  }
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Clients et cabinet", exact: true })
    .click();
  await page
    .getByRole("button", { name: /Librairie du Canal.*Affaire Plume/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "Conseil Bastide" }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Rapprocher ou séparer des dossiers" })
    .click();
  const verify = page.getByRole("dialog", {
    name: "Vérifier l’identité du client",
  });
  const target = await verify
    .locator("option")
    .filter({ hasText: "Conseil Bastide" })
    .getAttribute("value");
  await verify.getByLabel("Dossier à vérifier").selectOption(target!);
  await expect(
    verify.getByRole("button", { name: "Rattacher le dossier" }),
  ).toBeDisabled();
  await verify.getByRole("checkbox").check();
  await verify.getByRole("button", { name: "Rattacher le dossier" }).click();
  await expect(
    page.getByRole("heading", { name: "Affaire Plume" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Conseil Bastide" }),
  ).toBeVisible();
  const totals = page.getByRole("group", {
    name: "Calculer les totaux des dossiers vérifiés",
  });
  await expect(totals.getByText("Reste à encaisser")).toHaveCount(0);
  await totals.getByRole("checkbox", { name: /Affaire Plume/ }).check();
  await expect(totals).toContainText("100,00");
  await totals.getByRole("checkbox", { name: /Conseil Bastide/ }).check();
  await expect(totals).toContainText("200,00");
  await page.getByRole("button", { name: "Facturation", exact: true }).click();
  await page.getByRole("button", { name: "Ventiler un règlement" }).click();
  const dialog = page.getByRole("dialog", { name: "Ventiler un règlement" });
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 760 });
  const referenceInput = dialog.getByLabel("Référence du règlement");
  await expect(referenceInput).toBeVisible();
  expect(
    await referenceInput.evaluate((input) => {
      const modal = input.closest("dialog")!;
      const bounds = modal.getBoundingClientRect();
      const field = input.getBoundingClientRect();
      return (
        modal.scrollWidth <= modal.clientWidth + 1 &&
        field.left - bounds.left >= 12 &&
        bounds.right - field.right >= 12
      );
    }),
  ).toBe(true);
  if (viewport) await page.setViewportSize(viewport);
  await dialog.getByLabel("Référence du règlement").fill("BANQUE-45");
  await dialog.getByLabel("Montant reçu").fill("134,51");
  await dialog.getByLabel(/Montant pour F-11/).fill("100");
  const check = dialog.getByRole("checkbox");
  await expect(check).toBeDisabled();
  await dialog.getByLabel(/Montant pour F-12/).fill("34,51");
  await verifyReceipt(dialog);
  await expect(
    dialog.getByRole("button", { name: "Enregistrer le règlement" }),
  ).toBeDisabled();
  await check.check();
  await dialog
    .getByRole("button", { name: "Enregistrer le règlement" })
    .click();
  await expect(
    page.getByText("Règlement BANQUE-45 enregistré sur 2 facture(s)."),
  ).toBeVisible();
  await expect(
    page.getByRole("article").filter({ hasText: "Conseil Bastide" }),
  ).toContainText("65,49");
  const card = page.getByRole("article").filter({ hasText: "Affaire Plume" });
  await card.getByText("Règlements (1)").click();
  await card.getByRole("button", { name: "Annuler ce versement" }).click();
  const correction = page.getByRole("dialog", { name: "Annuler ce versement" });
  await correction
    .getByLabel("Motif de correction")
    .fill("Erreur de répartition");
  await correction
    .getByLabel("Référence comptable de correction")
    .fill("AC-02");
  const cancel = correction.getByRole("button", {
    name: "Confirmer l’annulation",
  });
  const confirm = correction.getByRole("checkbox");
  await expect(cancel).toBeDisabled();
  await confirm.check();
  await expect(cancel).toBeEnabled();
  await correction
    .getByLabel("Motif de correction")
    .fill("Erreur de répartition corrigée");
  await expect(confirm).not.toBeChecked();
  await expect(cancel).toBeDisabled();
  await confirm.check();
  await cancel.click();
  await expect(card).toContainText("Erreur de répartition");
  await expect(
    page.getByRole("article").filter({ hasText: "Conseil Bastide" }),
  ).toContainText("100,00");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("Déléguer un visa à un autre rédacteur et enregistrer le signataire effectif", async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  const principal = context.request;
  const matter = await post(principal, "/matters", {
    title: "Recours Canal",
    client: "Librairie",
    visibility: "team",
    area: "Civil",
  });
  const mid = "/matters/" + matter.id;
  const { currentUserId } = await (
    await principal.get("/api" + mid + "/deadlines/members", { headers })
  ).json();
  const colleague = async (name: string) => {
    const email = "relais-" + randomUUID() + "@example.test";
    const invite = await post(principal, "/account/invitations", {
      email,
      role: "editor",
    });
    const session = await browser.newContext({
      baseURL,
      storageState: { cookies: [], origins: [] },
    });
    const { identity } = await register(session.request, {
      name,
      email,
      invitation: invite.token,
    });
    return { session, id: identity.user.id };
  };
  const writer = await colleague("Dominique");
  const sub = await colleague("Camille");
  try {
    const draft = await post(writer.session.request, "/drafts", {
      matterId: matter.id,
      title: "Courrier Canal",
      html: "<p>Fictif</p>",
    });
    const base = "/office/drafts/" + draft.id;
    const [version] = await (
      await writer.session.request.get("/api" + base + "/versions", { headers })
    ).json();
    const url = base + "/versions/" + version.id + "/approvals";
    const request = await post(writer.session.request, url, {
      id: randomUUID(),
      reviewerId: currentUserId,
    });
    const decide = "/api" + url + "/" + request.id;
    expect(
      (
        await sub.session.request.post(decide, {
          headers,
          data: { state: "approved" },
        })
      ).status(),
    ).toBe(403);
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Clients et cabinet", exact: true })
      .click();
    await page.getByRole("button", { name: "Mes absences" }).click();
    await page.getByRole("button", { name: "Prévoir une absence" }).click();
    const dialog = page.getByRole("dialog", { name: "Prévoir une absence" });
    await dialog.getByLabel("Collègue remplaçant").selectOption(writer.id);
    await dialog.getByLabel("Visas sur les versions Word").check();
    await dialog.getByLabel(/Recours Canal/).check();
    await expect(dialog.getByRole("alert")).toContainText("Visas sans relais");
    const confirmation = dialog.getByLabel(/Je confirme le collègue/);
    await expect(confirmation).toBeEnabled();
    await expect(confirmation).toHaveAccessibleDescription(/Vous gardez/);
    await confirmation.check();
    await dialog.getByLabel("Collègue remplaçant").selectOption(sub.id);
    await expect(confirmation).not.toBeChecked();
    await expect(confirmation).toBeDisabled();
    await dialog.getByLabel("Visas sur les versions Word").check();
    await dialog.getByLabel(/Recours Canal/).check();
    await dialog.getByLabel(/Je confirme le collègue/).check();
    await dialog
      .getByRole("button", { name: "Enregistrer la délégation" })
      .click();
    await expect(page.getByText("Relais par Camille")).toBeVisible();
    const replacement = await sub.session.newPage();
    await replacement.goto("/app");
    await replacement
      .getByRole("button", { name: /Viser le document.*Courrier Canal/ })
      .click();
    const panel = replacement.getByRole("region", {
      name: "Visa de la version",
    });
    await expect(panel).toContainText("Vous remplacez");
    await panel
      .getByRole("button", { name: "Valider le bon à envoyer" })
      .click();
    await expect(panel).toContainText(
      "Décision prise par Camille par délégation",
    );
    const result = await (
      await principal.get("/api" + base + "/approvals", { headers })
    ).json();
    expect(result.requests[0].reviewerId).toBe(sub.id);
    await page.getByRole("button", { name: "Interrompre" }).click();
    await page
      .getByRole("button", { name: "Confirmer l’interruption" })
      .click();
    await expect(page.getByText("Délégation interrompue.")).toBeVisible();
  } finally {
    await writer.session.close();
    await sub.session.close();
  }
});
