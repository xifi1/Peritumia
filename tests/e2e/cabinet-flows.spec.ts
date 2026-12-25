import { trialReceipts, verifyReceipt } from "./trial-receipts";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

const headers = { "x-peritumia-client": "local" };
test("Questionnaire avant ouverture, reprise chiffrée, contrôle et projet de courrier", async ({
  page,
  browser,
}) => {
  const prior = await page.request.post("/api/matters", {
    headers,
    data: {
      title: "Antécédent fictif",
      client: "Fournisseur test",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(prior.ok()).toBe(true);
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page
    .getByRole("button", { name: "Premiers contacts et conflits" })
    .click();
  await page.getByRole("button", { name: "Nouveau premier contact" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Client ou organisation").fill("Alice Exemple");
  await dlg
    .getByRole("button", { name: "Enregistrer le premier contact" })
    .click();
  await expect(dlg.getByText("Proposer un questionnaire")).toHaveCount(0);
  await dlg
    .getByRole("combobox", { name: "Décision", exact: true })
    .selectOption("cleared");
  await dlg.getByLabel("Motif de ma décision").fill("Parties vérifiées");
  await dlg.getByRole("button", { name: "Enregistrer ma décision" }).click();
  await dlg.getByText("Proposer un questionnaire").click();
  await dlg.getByLabel("Questionnaire client").selectOption("unpaid");
  const publishConfirmation = dlg.getByLabel("J’ai vérifié les questions");
  const createLink = dlg.getByRole("button", {
    name: "Créer le lien du questionnaire",
  });
  await expect(createLink).toBeDisabled();
  await publishConfirmation.check();
  await expect(createLink).toBeEnabled();
  await dlg.getByLabel("Durée de l’accès en jours").fill("8");
  await expect(publishConfirmation).not.toBeChecked();
  await expect(createLink).toBeDisabled();
  await publishConfirmation.check();
  await createLink.click();
  const url = await dlg.getByLabel("Lien du questionnaire").inputValue();
  const code = await dlg.getByLabel("Code du questionnaire").inputValue();
  expect(url).not.toContain(code);
  const external = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 375, height: 812 },
  });
  try {
    const client = await external.newPage();
    const login = async () => {
      await client.goto(url);
      await client.getByLabel("Code d’accès").fill(code);
      await client.getByRole("button", { name: "Ouvrir mon espace" }).click();
    };
    await login();
    await expect(
      client.getByRole("heading", { name: "Mon espace client" }),
    ).toBeFocused();
    const notice = client.getByRole("region", {
      name: "Vos données personnelles",
    });
    await expect(notice).toContainText(
      "Le cabinet peut lire les réponses envoyées",
    );
    await expect(
      client
        .locator(".deposit-privacy ~ form, .deposit-privacy ~ section")
        .getByLabel("Quel est le nom de l’autre partie"),
    ).toBeVisible();
    await client
      .getByLabel("Quel est le nom de l’autre partie")
      .fill("Fournisseur test");
    await expect(client.getByRole("progressbar")).toHaveJSProperty("value", 1);
    await client.getByLabel("Quelle est la référence").fill("Fac-73");
    await client
      .getByLabel("Quel montant reste impayé")
      .fill("500 euros depuis le 3 juin");
    await client.getByLabel("Un paiement partiel").selectOption("Oui");
    await client.getByLabel("Précisez le montant").fill("100 euros le 5 juin");
    await expect(
      client.getByLabel("Disposez-vous du bon de réception"),
    ).toHaveCount(0);
    await client
      .getByLabel("La livraison est-elle contestée")
      .selectOption("Oui");
    await client.getByLabel("Quel est le motif").selectOption("Retard");
    await client
      .getByLabel("Disposez-vous du bon de réception")
      .selectOption("Oui");
    await expect(
      client.getByText(/Brouillon chiffré enregistré/),
    ).toBeVisible();
    await client.getByRole("button", { name: "Fermer l’espace" }).click();
    await login();
    await expect(client.getByLabel("Quelle est la référence")).toHaveValue(
      "Fac-73",
    );
    await client.getByLabel("Quelles réserves").fill("Aucune");
    await client.getByLabel("Quels échanges").fill("Courrier du 5 juin");
    await client.getByLabel("Quel résultat").fill("Une réponse");
    await expect(
      client.getByText("Correspondance relative à la livraison"),
    ).toBeVisible();
    expect(
      await client.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
    await client.getByLabel("J’ai relu mes réponses").check();
    await client
      .getByRole("button", { name: "Transmettre mes réponses" })
      .click();
    await expect(
      client.getByText(/Réponses transmises au cabinet/),
    ).toBeFocused();
  } finally {
    await external.close();
  }
  await dlg.getByRole("button", { name: "Actualiser les réponses" }).click();
  await dlg.getByRole("checkbox", { name: /Référence.*Fac-73/ }).check();
  await dlg.getByLabel("Valeur retenue pour « Référence »").fill("Facture 73");
  await dlg.getByRole("checkbox", { name: /Paiement partiel.*Oui/ }).check();
  const payment = dlg.getByRole("checkbox", { name: /Règlements intervenus/ });
  const proof = dlg.getByRole("checkbox", {
    name: "Justificatifs des paiements partiels",
  });
  await payment.check();
  await proof.check();
  const correction = dlg.getByLabel("Valeur retenue pour « Paiement partiel »");
  await correction.selectOption("Non");
  await expect(payment).toHaveCount(0);
  await expect(proof).toHaveCount(0);
  await correction.selectOption("Oui");
  await expect(payment).not.toBeChecked();
  await expect(proof).not.toBeChecked();
  await correction.selectOption("Non");
  await dlg
    .getByRole("checkbox", { name: "Bon de réception", exact: true })
    .check();
  const verify = dlg.getByRole("button", { name: "Contrôler l’autre partie" });
  await verify.click();
  const reviewCheck = dlg.getByLabel("J’ai vérifié les conflits");
  const approve = dlg.getByRole("button", {
    name: "Valider pour l’ouverture du dossier",
  });
  await expect(approve).toBeDisabled();
  await reviewCheck.check();
  await expect(approve).toBeEnabled();
  await verify.click();
  await expect(reviewCheck).toBeVisible();
  await expect(reviewCheck).not.toBeChecked();
  await expect(approve).toBeDisabled();
  await reviewCheck.check();
  await approve.click();
  await expect(dlg.getByText(/Réponses validées/)).toBeVisible();
  await dlg
    .getByRole("button", { name: "Ouvrir un dossier pour ce contact" })
    .click();
  await dlg.getByLabel("Intitulé du dossier").fill("Suivi de la livraison");
  const select = dlg.getByLabel("Courrier à préparer à l’ouverture");
  await select.selectOption({ index: 1 });
  await expect(dlg.getByText(/Vérifier la sélection/)).toBeVisible();
  const createMatter = dlg.getByRole("button", { name: "Créer le dossier" });
  const recheck = dlg.getByLabel("J’ai réexaminé ces rapprochements");
  await expect(recheck).toBeVisible();
  await expect(createMatter).toBeDisabled();
  await recheck.check();
  await expect(createMatter).toBeEnabled();
  await select.selectOption({ index: 0 });
  await expect(createMatter).toBeEnabled();
  await select.selectOption({ index: 1 });
  await expect(recheck).not.toBeChecked();
  await expect(createMatter).toBeDisabled();
  await recheck.check();
  await dlg.getByRole("button", { name: "Ajouter une partie" }).click();
  await dlg.getByLabel("Nom de la partie 2").fill("Fournisseur test");
  await expect(createMatter).toBeDisabled();
  await dlg.getByRole("button", { name: "Vérifier les noms" }).click();
  await expect(createMatter).toBeDisabled();
  await dlg.getByLabel("J’ai revérifié les parties modifiées").check();
  await createMatter.click();
  await expect(
    page.getByRole("heading", { name: "Suivi de la livraison", exact: true }),
  ).toBeVisible();
  await openMatterSection(page, "client");
  await expect(
    page.getByText("Bon de réception", { exact: true }).first(),
  ).toBeVisible();
});

test("Préfacturation, export répété, paiement partiel et relance contrôlée", async ({
  page,
  context,
}) => {
  await trialReceipts(context.request);
  const m = await (
    await context.request.post("/api/matters", {
      headers,
      data: {
        title: "Suivi des règlements",
        client: "Client fictif",
        area: "Civil",
        visibility: "private",
      },
    })
  ).json();
  const entry = (kind: string, label: string, cents: number) => ({
    id: randomUUID(),
    date: "2025-03-04",
    kind,
    label,
    cents,
    approval: "",
  });
  const entries = [
    entry("service", "Recherche", 10000),
    entry("service", "Entretien", 8000),
    entry("service", "Suivi", 5000),
    entry("expense", "Transport", 4000),
    {
      ...entry("advance", "Provision", 5000),
      receipt: {
        payer: "Client fictif",
        capacity: "client",
        mandate: "",
        basis: "instructions",
        instructions: "Convention",
        accounting: "AC0",
      },
    },
  ];
  expect(
    (
      await context.request.post("/api/matters/" + m.id + "/fees", {
        headers,
        data: {
          expected: 0,
          content: { scope: "", convention: "", terms: "", entries },
        },
      })
    ).ok(),
  ).toBeTruthy();
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Suivi des règlements/ }).click();
  await openMatterSection(page, "honoraires");
  const dlg = page.getByRole("dialog");
  const panel = page.getByRole("region", {
    name: "Préfacturation et règlements",
  });
  await panel
    .getByRole("button", { name: "Préparer la préfacturation" })
    .click();
  await dlg.getByLabel("Décision pour Entretien").selectOption("gift");
  await dlg.getByLabel("Décision pour Suivi").selectOption("defer");
  await dlg.getByLabel("Motif commun").fill("Geste commercial et décalage");
  await expect(dlg.getByText(/Net à payer · 90,00/)).toBeVisible();
  const confirm = async (name: string) => {
    const submit = dlg.getByRole("button", { name });
    const check = dlg.getByLabel("J’ai vérifié ces données");
    await expect(check).not.toBeChecked();
    await expect(submit).toBeDisabled();
    await check.check();
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(dlg).toHaveCount(0);
  };
  await dlg.getByLabel("J’ai vérifié ces données").check();
  const advances = dlg.getByLabel("Déduire les provisions disponibles");
  await advances.uncheck();
  await expect(dlg.getByLabel("J’ai vérifié ces données")).not.toBeChecked();
  await advances.check();
  await confirm("Valider la préfacturation");
  const csv = async () => {
    const download = page.waitForEvent("download");
    await panel.getByRole("button", { name: "Exporter en CSV" }).click();
    return readFile((await (await download).path())!, "utf8");
  };
  expect(await csv()).toEqual(await csv());
  await panel.getByRole("button", { name: "Rattacher une facture" }).click();
  await dlg.getByLabel("Référence de la facture").fill("F-01");
  await dlg.getByLabel("Date d’échéance").fill("2025-04-04");
  await dlg.getByLabel("J’ai vérifié ces données").check();
  await expect(dlg.getByText("Brouillon enregistré")).toBeVisible();
  await dlg
    .locator("form")
    .getByRole("button", { name: "Fermer", exact: true })
    .click();
  await panel.getByRole("button", { name: "Rattacher une facture" }).click();
  await expect(dlg.getByLabel("Référence de la facture")).toHaveValue("F-01");
  await confirm("Rattacher une facture");
  await panel.getByRole("button", { name: "Enregistrer un règlement" }).click();
  await dlg.getByLabel("Référence unique du règlement").fill("VIR-01");
  await dlg.getByLabel("Montant reçu").fill("50");
  await verifyReceipt(dlg);
  await confirm("Enregistrer un règlement");
  await expect(panel.getByText(/En retard · 40,00/)).toBeVisible();
  await panel.getByRole("button", { name: "Préparer une relance" }).click();
  await expect(dlg.getByLabel("Texte à transmettre")).toHaveValue(/40,00/);
  await confirm("Confirmer la relance");
  await expect(
    panel.getByText("Relance du jour à transmettre manuellement"),
  ).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Préparer une relance" }),
  ).toHaveCount(0);
});
