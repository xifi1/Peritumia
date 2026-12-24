import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import { reviewViewports } from "../helpers/viewports";
const headers = { "x-peritumia-client": "local" };
test("Espace client sur mobile · version partagée, commentaire, instruction, justificatif et révocation", async ({
  page,
  context,
  browser,
}) => {
  const matter = await (
    await context.request.post("/api/matters", {
      headers,
      data: {
        title: "Espace confidentiel fictif",
        client: "Client test",
        area: "Civil",
        visibility: "private",
      },
    })
  ).json();
  const post = async (path: string, data: unknown) =>
    expect((await context.request.post(path, { headers, data })).ok()).toBe(
      true,
    );
  for (const title of ["Lettre publique", "Projet réservé"])
    await post("/api/drafts", {
      title,
      matterId: matter.id,
      html: "<p>Contenu de la lettre de juin</p>",
    });
  await post("/api/matters/" + matter.id + "/client/requests", {
    id: randomUUID(),
    expected: 0,
    label: "Reçu de livraison",
    provider: "Client",
    received: false,
    pieceId: null,
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page
    .getByRole("button", { name: /Espace confidentiel fictif/ })
    .click();
  await openMatterSection(page, "client");
  await page
    .getByRole("button", { name: "Espace client", exact: true })
    .click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("button", { name: "Créer un accès client" }).click();
  await dlg.getByLabel("Prochaines étapes").fill("Audience en avril");
  await dlg
    .getByLabel("Instruction à faire confirmer")
    .fill("Solliciter un renvoi");
  await dlg.getByRole("checkbox", { name: /Lettre publique/ }).check();
  await dlg.getByRole("checkbox", { name: /Reçu de livraison/ }).check();
  const confirm = dlg.getByRole("checkbox", { name: /J’ai contrôlé/ });
  const publish = dlg.getByRole("button", { name: "Publier la sélection" });
  await expect(publish).toBeDisabled();
  await confirm.check();
  await expect(publish).toBeEnabled();
  await dlg.getByLabel("Prochaines étapes").fill("Audience prévue en avril");
  await expect(confirm).not.toBeChecked();
  await expect(publish).toBeDisabled();
  await dlg.getByLabel("Prochaines étapes").fill("Audience en avril");
  await confirm.check();
  await publish.click();
  const url = await dlg.getByLabel("Lien de l’espace client").inputValue();
  const code = await dlg.getByLabel("Code de l’espace client").inputValue();
  expect(url).not.toContain(code);
  const mobile = { width: 375, height: 812 };
  const client = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: mobile,
    hasTouch: true,
  });
  try {
    const p = await client.newPage();
    await p.goto(url);
    await expect(p.getByText("Audience en avril")).toHaveCount(0);
    await p.getByLabel("Code d’accès").fill(code);
    await p.getByRole("button", { name: "Ouvrir mon espace" }).click();
    await expect(p.getByText("Audience en avril")).toBeVisible();
    await expect(
      p.getByText(/Projet réservé|Espace confidentiel fictif/),
    ).toHaveCount(0);
    const read = p.getByRole("button", { name: "Consulter le texte" });
    for (const { width, height } of [...reviewViewports, mobile]) {
      await test.step(`Accès au document à ${width} × ${height}`, async () => {
        await p.setViewportSize({ width, height });
        await read.scrollIntoViewIfNeeded();
        await expect(read).toBeInViewport({ ratio: 0.99 });
        expect(
          await p.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
      });
    }
    await read.tap();
    await expect(p.getByText("Contenu de la lettre de juin")).toBeVisible();
    const downloaded = p.waitForEvent("download");
    await p.getByRole("button", { name: "Télécharger le Word" }).click();
    expect((await downloaded).suggestedFilename()).toMatch(/\.docx$/);
    await p.getByRole("button", { name: "Commenter" }).click();
    await p.getByRole("checkbox", { name: /Je confirme/ }).check();
    await p.getByLabel("Votre message").fill("D’accord pour la lettre");
    await expect(
      p.getByText(/Brouillon chiffré dans cet onglet/),
    ).toBeVisible();
    const stored = () =>
      p.evaluate(() =>
        Object.entries(sessionStorage).filter(([key]) =>
          key.startsWith("pt.portal."),
        ),
      );
    const first = await stored();
    expect(first).toHaveLength(1);
    expect(JSON.stringify(first)).not.toContain("D’accord pour la lettre");
    expect(JSON.stringify(first)).not.toContain(code);
    await p.reload();
    await expect(p.getByLabel("Votre message")).toHaveCount(0);
    await p.getByLabel("Code d’accès").fill(code);
    await p.getByRole("button", { name: "Ouvrir mon espace" }).click();
    await expect(p.getByLabel("Votre message")).toHaveValue(
      "D’accord pour la lettre",
    );
    await expect(p.getByLabel("Objet").locator("option:checked")).toContainText(
      "Lettre publique",
    );
    await expect(
      p.getByRole("checkbox", { name: /Je confirme/ }),
    ).not.toBeChecked();
    await dlg.getByRole("button", { name: /J’ai conservé/ }).click();
    await dlg.getByRole("button", { name: "Actualiser les échanges" }).click();
    await expect(dlg.getByText("D’accord pour la lettre")).toHaveCount(0);
    await p.getByRole("button", { name: "Envoyer au cabinet" }).click();
    await expect(p.getByText("Message transmis au cabinet.")).toBeVisible();
    expect(await stored()).toHaveLength(0);
    await p.getByRole("checkbox", { name: /Je confirme/ }).check();
    await p
      .getByRole("button", { name: "Transmettre ma confirmation" })
      .click();
    await expect(
      p.getByText("Instruction confirmée.", { exact: true }).first(),
    ).toBeVisible();
    await p.getByLabel(/Fichier pour Reçu de livraison/).setInputFiles({
      name: "recu.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Reçu fictif"),
    });
    await p.getByRole("button", { name: "Transmettre le fichier" }).click();
    await expect(p.getByText(/Transmis · en attente/)).toBeVisible();
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
    await dlg.getByRole("button", { name: "Actualiser les échanges" }).click();
    await expect(dlg.getByText("D’accord pour la lettre")).toBeVisible();
    await expect(dlg.getByText("Instruction confirmée")).toBeVisible();
    await expect(dlg.getByText("Justificatif transmis")).toBeVisible();
    await p.getByLabel("Votre message").fill("Autre note privée");
    await expect(
      p.getByText(/Brouillon chiffré dans cet onglet/),
    ).toBeVisible();
    page.once("dialog", (d) => d.accept());
    await dlg.getByRole("button", { name: "Révoquer l’accès" }).click();
    await expect(dlg.getByText("Accès révoqué.")).toBeVisible();
    await p.getByRole("button", { name: "Actualiser mon espace" }).click();
    await expect(p.getByRole("alert")).toContainText("Accès indisponible");
    await expect(p.getByText("Audience en avril")).toHaveCount(0);
    expect(await stored()).toHaveLength(0);
  } finally {
    await client.close();
  }
});
