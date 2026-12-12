import { openMatterSection } from "./matter-navigation";
import { test, expect } from "./fixtures";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFile } from "node:fs/promises";

test("Suivre une mission AJ et remettre au client sa fiche d’options", async ({
  page,
  context,
}) => {
  const res = await context.request.post("/api/matters", {
    headers: { "x-peritumia-client": "local" },
    data: {
      title: "Affaire des Amandiers",
      client: "Atelier fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(res.ok()).toBe(true);
  const matterId = (await res.json()).id;
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Affaire des Amandiers/ }).click();
  await openMatterSection(page, "aide");
  const aid = page.getByRole("region", { name: "Aide juridictionnelle" });
  const modal = page.getByRole("dialog");
  await aid.getByRole("button", { name: "Ajouter une mission" }).click();
  await modal.getByLabel("Intitulé de la mission").fill("Audience de renvoi");
  await modal
    .getByLabel("Attestation de fin de mission")
    .selectOption("correction");
  await modal
    .getByLabel("Correction à demander")
    .fill("Faire rectifier la référence");
  await modal.getByLabel("Interlocuteur à relancer").fill("Greffe civil");
  await modal.getByLabel("Prochaine relance").fill("2020-05-04");
  await modal.getByRole("button", { name: "Enregistrer la mission" }).click();
  await expect(aid).toContainText("Attestation à corriger");
  await openMatterSection(page, "options");
  const panel = page.getByRole("region", { name: "Premier rendez-vous" });
  await panel.getByRole("button", { name: "Comparer les options" }).click();
  await modal
    .getByLabel("Objectif du client")
    .fill("Maintenir la relation commerciale");
  await modal.getByRole("checkbox", { name: "Négociation" }).check();
  await modal.getByRole("checkbox", { name: "Médiation" }).check();
  const mediation = modal.getByRole("group", {
    name: "Médiation",
    exact: true,
  });
  await mediation
    .getByLabel("Déroulement proposé")
    .fill("Rencontre avec un tiers");
  await mediation.getByLabel("Coût estimé").fill("Devis à demander");
  await mediation.getByLabel("Délai estimé").fill("Quatre semaines");
  await modal.getByLabel("Choix du client").selectOption("mediation");
  await modal.getByLabel("Prochaine démarche").fill("Contacter le médiateur");
  await modal.getByRole("button", { name: "Enregistrer la fiche" }).click();
  await expect(modal).toHaveCount(0);
  const superseded = await context.request.get(
    "/api/matters/" + matterId + "/options.pdf?revision=0",
    {
      headers: { "x-peritumia-client": "local" },
    },
  );
  expect(superseded.status()).toBe(409);
  const download = page.waitForEvent("download");
  await panel
    .getByRole("button", { name: /Télécharger la fiche client/ })
    .click();
  const file = await (await download).path();
  const task = getDocument({
    data: new Uint8Array(await readFile(file!)),
    useSystemFonts: true,
  });
  const pdf = await task.promise;
  try {
    expect(pdf.numPages).toBe(1);
    const text = (await (await pdf.getPage(1)).getTextContent()).items
      .map((x) => ("str" in x ? x.str : ""))
      .join(" ");
    expect(text).toContain("Quatre semaines");
    expect(text).toContain("Contacter le médiateur");
  } finally {
    await task.destroy();
  }
  await page.getByRole("button", { name: /Tous les dossiers/ }).click();
  await page
    .getByRole("button", { name: "Aide juridictionnelle", exact: true })
    .click();
  await expect(aid).toContainText("Greffe civil");
  await aid.getByRole("button", { name: "Modifier la mission" }).click();
  await modal
    .getByLabel("Attestation de fin de mission")
    .selectOption("received");
  await modal.getByLabel("Transmission à la CARPA").fill("2026-05-02");
  await modal.getByLabel("Date du paiement reçu").fill("2026-05-28");
  await modal.getByLabel("Montant reçu").fill("255,25");
  await modal.getByRole("button", { name: "Enregistrer la mission" }).click();
  await expect(aid).toContainText("Aucune relance");
  await aid.getByLabel("Afficher les missions").selectOption("all");
  await expect(aid).toContainText("Paiement reçu");
  await expect(aid).toContainText("255,25");
});

test("Le cabinet dispose des mêmes parcours sur mobile et conserve son propre suivi", async ({
  page,
  context,
}) => {
  const request = context.request;
  const headers = { "x-peritumia-client": "local" };
  const personal = await request.post("/api/matters", {
    headers,
    data: { title: "Dossier personnel", client: "Client privé", area: "Civil" },
  });
  expect(personal.ok()).toBe(true);
  const individualId = (await personal.json()).id;
  expect(
    (
      await request.post("/api/account/teams", {
        headers,
        data: { name: "Cabinet mobile" },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.post("/api/account/onboarding", {
        headers,
        data: { step: 0, status: "deferred" },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.get("/api/matters/" + individualId + "/legal-aid", {
        headers,
      })
    ).status(),
  ).toBe(404);
  const record = await request.post("/api/matters", {
    headers,
    data: {
      title: "Dossier partagé",
      client: "Client fictif",
      area: "Civil",
      visibility: "team",
    },
  });
  expect(record.ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app");
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page
    .getByRole("button", { name: /Dossier partagé.*Client fictif/ })
    .click();
  await openMatterSection(page, "remises");
  for (const name of ["Préparer la remise", "Préparer un dépôt Télérecours"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await openMatterSection(page, "aide");
  await expect(
    page.getByRole("button", { name: "Ajouter une mission", exact: true }),
  ).toBeVisible();
  await openMatterSection(page, "options");
  const compare = page.getByRole("button", {
    name: "Comparer les options",
    exact: true,
  });
  await expect(compare).toBeVisible();
  await compare.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Objectif du client").fill("Éviter une rupture");
  await dialog.getByRole("checkbox", { name: "Négociation" }).check();
  await expect(dialog.getByLabel("Coût estimé")).toBeVisible();
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await dialog.getByRole("button", { name: "Enregistrer la fiche" }).click();
  await expect(
    page.getByRole("region", { name: "Premier rendez-vous" }),
  ).toContainText("Éviter une rupture");
});
