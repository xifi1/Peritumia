import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

const headers = { "x-peritumia-client": "local" };
test("Du courrier de relance au dépôt mobile, puis à la vérification des originaux", async ({
  page,
  context,
  browser,
}) => {
  const matter = await (
    await context.request.post("/api/matters", {
      headers,
      data: {
        title: "Collecte des justificatifs",
        client: "Camille Durand",
        area: "Civil",
        visibility: "private",
      },
    })
  ).json();
  for (const [label, provider] of [
    ["Contrat signé", "Client"],
    ["Décompte", "Client"],
    ["Annexe privée", "Autre destinataire"],
  ]) {
    const response = await context.request.post(
      `/api/matters/${matter.id}/client/requests`,
      {
        headers,
        data: {
          id: randomUUID(),
          expected: 0,
          label,
          provider,
          received: false,
          pieceId: null,
        },
      },
    );
    expect(response.ok()).toBe(true);
  }
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page
    .getByRole("button", { name: /Collecte des justificatifs/ })
    .click();
  await openMatterSection(page, "client");
  const followup = page.getByRole("region", { name: "Suivi client" });
  await followup.getByRole("button", { name: "Préparer une relance" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Relire le courrier" }).click();
  await dialog
    .getByRole("button", { name: "Joindre un lien de dépôt" })
    .click();
  const message = dialog.getByLabel("Courrier à relire");
  await expect(message).toHaveValue(/\/depot#[\w-]{43}/);
  const url = (await message.inputValue()).match(
    /https?:\/\/[^\s]+\/depot#[\w-]{43}/,
  )![0];
  await page.keyboard.press("Escape");
  const client = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 375, height: 812 },
  });
  try {
    const mobile = await client.newPage();
    await mobile.goto(url);
    await expect(
      mobile.getByRole("heading", { name: "Déposer mes justificatifs" }),
    ).toBeVisible();
    const items = mobile.getByRole("listitem");
    await expect(items).toHaveCount(2);
    await expect(mobile.getByText("Annexe privée")).toHaveCount(0);
    const admin = await context.newPage();
    await admin.goto("/app");
    await admin
      .getByRole("button", { name: "Paramètres", exact: true })
      .click();
    await admin.getByRole("button", { name: "Compte & équipe" }).click();
    const settings = admin.getByRole("region", {
      name: "Notice de confidentialité des dépôts",
    });
    const contact = "confidentialite@example.test";
    const retention = "Conservation jusqu’à la clôture du dossier.";
    const policyUrl = "https://cabinet.example.test/confidentialite";
    await settings
      .getByLabel("Nom du cabinet", { exact: true })
      .fill("Cabinet Rivage");
    await settings
      .getByLabel("Contact pour les données personnelles")
      .fill(contact);
    await settings
      .getByLabel("Durée ou critères de conservation")
      .fill(retention);
    await settings.getByLabel("Lien vers la notice complète").fill(policyUrl);
    await settings
      .getByLabel("Finalités et bases légales")
      .fill("Préparation du mandat fictif.");
    await settings
      .getByLabel("Destinataires et transferts")
      .fill("Équipe en charge du dossier.");
    await settings
      .getByLabel("Exercice des droits et précisions")
      .fill("Écrire au cabinet pour rectifier un renseignement.");
    await settings.getByText("Aperçu côté client", { exact: true }).click();
    await expect(settings.getByText(contact, { exact: true })).toBeVisible();
    await mobile.reload();
    const privacy = mobile.getByRole("region", {
      name: "Vos données personnelles",
    });
    await expect(privacy).toContainText(
      "la personne qui vous a envoyé ce lien",
    );
    await expect(mobile.getByText(contact, { exact: true })).toHaveCount(0);
    await settings.getByRole("button", { name: "Publier la notice" }).click();
    await expect(settings.getByRole("status")).toContainText(/publiée/i);

    await mobile.reload();
    await expect(privacy).toContainText("Cabinet Rivage");
    await expect(privacy).toContainText("Préparation du mandat fictif.");
    await expect(privacy).toContainText("Équipe en charge du dossier.");
    await expect(privacy).toContainText(
      "Écrire au cabinet pour rectifier un renseignement.",
    );
    await expect(privacy).toContainText(contact);
    await expect(privacy).toContainText(retention);
    await expect(
      privacy.getByRole("link", { name: "Consulter la notice complète" }),
    ).toHaveAttribute("href", policyUrl);
    const beforeFile = await privacy.evaluate((section) => {
      const file = document.querySelector('input[type="file"]');
      return (
        !!file &&
        !!(
          section.compareDocumentPosition(file) &
          Node.DOCUMENT_POSITION_FOLLOWING
        )
      );
    });
    expect(beforeFile).toBe(true);
    expect(
      await mobile.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
    const submit = async (label: string, text: string, name: string) => {
      const slot = items.filter({
        has: mobile.getByRole("heading", { name: label, exact: true }),
      });
      await slot.getByLabel("Fichier pour " + label).setInputFiles({
        name,
        buffer: Buffer.from(text),
        mimeType: "text/plain",
      });
      await slot
        .getByRole("button", { name: "Transmettre le fichier" })
        .click();
      await expect(slot).toContainText("en attente de vérification");
    };
    const emptyFile = mobile.getByLabel("Fichier pour Contrat signé");
    await emptyFile.setInputFiles({
      name: "vide.txt",
      buffer: Buffer.alloc(0),
      mimeType: "text/plain",
    });
    const contractSlot = items.filter({
      has: mobile.getByRole("heading", { name: "Contrat signé", exact: true }),
    });
    await contractSlot
      .getByRole("button", { name: "Transmettre le fichier" })
      .click();
    await expect(contractSlot.getByRole("alert")).toContainText(
      "fichier non vide",
    );
    await expect(emptyFile).toHaveAccessibleDescription(/fichier non vide/);
    await expect(mobile.getByLabel("Fichier pour Décompte")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    await submit("Contrat signé", "Pages du contrat", "contrat.txt");
    await expect(contractSlot.getByRole("alert")).toHaveCount(0);
    await submit("Décompte", "Page un", "décompte.txt");
    const mail = followup.getByRole("region", { name: "Dépôts clients" });
    await mail.getByRole("button", { name: "Actualiser les dépôts" }).click();
    const contract = mail
      .getByRole("listitem")
      .filter({ hasText: "Contrat signé" });
    const bill = mail.getByRole("listitem").filter({ hasText: "Décompte" });
    const download = page.waitForEvent("download");
    await contract
      .getByRole("button", { name: "Télécharger pour vérification" })
      .click();
    expect((await download).suggestedFilename()).toBe("contrat.txt");
    await contract.getByRole("button", { name: "Accepter au dossier" }).click();
    await expect(contract).toContainText("Accepté");
    await bill
      .getByRole("button", { name: "Demander une nouvelle copie" })
      .click();
    await bill
      .getByLabel("Indication au client")
      .fill("Veuillez joindre la seconde page.");
    await bill.getByRole("button", { name: "Confirmer la demande" }).click();
    await expect(bill).toContainText("Nouvelle copie demandée");
    await mobile.getByRole("button", { name: "Actualiser le dépôt" }).click();
    await expect(
      mobile.getByText("Veuillez joindre la seconde page.", { exact: false }),
    ).toBeVisible();
    await expect(mobile.getByLabel("Fichier pour Contrat signé")).toHaveCount(
      0,
    );
    await submit("Décompte", "Pages un et deux", "décompte-complet.txt");
    await mail.getByRole("button", { name: "Actualiser les dépôts" }).click();
    // Both follow-up reads can fail after the server has committed an acceptance.
    // The receipt count must be available from the successful write itself.
    await page.route(`**/api/matters/${matter.id}/client`, (route) =>
      route.fulfill({
        status: 503,
        json: { error: "Suivi momentanément indisponible." },
      }),
    );
    await page.route(
      "**/api/state",
      (route) =>
        route.fulfill({
          status: 503,
          json: { error: "Actualisation momentanément indisponible." },
        }),
      { times: 1 },
    );
    await bill.getByRole("button", { name: "Accepter au dossier" }).click();
    await expect(followup.getByText("2 sur 3 reçues")).toBeVisible();
    await expect(
      followup.getByRole("button", { name: "Remettre en attente Décompte" }),
    ).toBeVisible();
    await expect(mail.getByRole("alert")).toContainText("Pièce acceptée.");
    await page.unroute(`**/api/matters/${matter.id}/client`);
    await mail.getByRole("button", { name: "Actualiser les dépôts" }).click();
    await expect(mail.getByRole("alert")).toHaveCount(0);
    admin.once("dialog", (dialog) => dialog.accept());
    await settings.getByRole("button", { name: "Retirer la notice" }).click();
    await expect(settings.getByRole("status")).toContainText(/retirée/i);
    await mobile.reload();
    await expect(privacy).toContainText(
      "la personne qui vous a envoyé ce lien",
    );
    await expect(privacy).not.toContainText(contact);
    await mail.getByRole("button", { name: "Révoquer le lien" }).click();
    await expect(mail).toContainText("Lien révoqué");
    await mobile.reload();
    await expect(mobile.getByRole("alert")).toContainText("indisponible");
    await expect(mobile.getByRole("listitem")).toHaveCount(0);
    await expect(privacy).toHaveCount(0);
  } finally {
    await client.close();
  }
});

test("Changer de lien dans le même onglet remplace immédiatement les demandes visibles", async ({
  context,
  browser,
  baseURL,
}) => {
  const matter = await (
    await context.request.post("/api/matters", {
      headers,
      data: {
        title: "Deux collectes",
        client: "Camille Durand",
        area: "Civil",
        visibility: "private",
      },
    })
  ).json();
  const links: string[] = [];
  for (const name of ["Contrat Martin", "Décompte Dupont"]) {
    const request = await (
      await context.request.post(`/api/matters/${matter.id}/client/requests`, {
        headers,
        data: {
          id: randomUUID(),
          expected: 0,
          label: name,
          provider: name,
          received: false,
          pieceId: null,
        },
      })
    ).json();
    const { token } = await (
      await context.request.post(`/api/matters/${matter.id}/client/deposits`, {
        headers,
        data: { days: 1, requests: [request] },
      })
    ).json();
    links.push(token);
  }
  const client = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  try {
    const mobile = await client.newPage();
    await mobile.goto(`${baseURL}/depot#${links[0]}`);
    await expect(
      mobile.getByRole("heading", { name: "Contrat Martin" }),
    ).toBeVisible();
    // Hold a refresh from the first capability until the second link has rendered.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let report!: () => void;
    const intercepted = new Promise<void>((resolve) => {
      report = resolve;
    });
    await mobile.route("**/api/client-deposits", async (route) => {
      if (route.request().headers().authorization !== "Bearer " + links[0])
        return route.continue();
      report();
      await gate;
      try {
        await route.fulfill({
          json: {
            expiresAt: new Date().toISOString(),
            items: [
              {
                id: "late",
                label: "Ancien résultat",
                state: "waiting",
                round: "",
                message: "",
              },
            ],
          },
        });
      } catch {
        /* A cancelled request is expected when changing links. */
      }
    });
    await mobile.getByRole("button", { name: "Actualiser le dépôt" }).click();
    await intercepted;
    try {
      await mobile.evaluate((token) => {
        window.location.hash = token;
      }, links[1]);
      await expect(
        mobile.getByRole("heading", { name: "Décompte Dupont" }),
      ).toBeVisible();
    } finally {
      release();
    }
    await expect(
      mobile.getByRole("heading", { name: "Contrat Martin" }),
    ).toHaveCount(0);
    await expect(
      mobile.getByRole("heading", { name: "Ancien résultat" }),
    ).toHaveCount(0);
    await expect(
      mobile.getByLabel("Fichier pour Décompte Dupont"),
    ).toBeVisible();
  } finally {
    await client.close();
  }
});
