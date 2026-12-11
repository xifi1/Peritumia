import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect } from "./fixtures";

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
    await submit("Contrat signé", "Pages du contrat", "contrat.txt");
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
    await expect(mail.getByRole("alert")).toContainText("Pièce acceptée.");
    await mail.getByRole("button", { name: "Actualiser les dépôts" }).click();
    await expect(mail.getByRole("alert")).toHaveCount(0);
    await mail.getByRole("button", { name: "Révoquer le lien" }).click();
    await expect(mail).toContainText("Lien révoqué");
    await mobile.reload();
    await expect(mobile.getByRole("alert")).toContainText("indisponible");
    await expect(mobile.getByRole("listitem")).toHaveCount(0);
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
