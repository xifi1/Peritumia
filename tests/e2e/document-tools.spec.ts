import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cabinetTest as test, expect, register } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import type { Piece } from "../../src/types";

const headers = { "x-peritumia-client": "local" };

test("Vérifier une arborescence avant ajout des originaux et retrouver les sous-répertoires", async ({
  page,
  request,
}, info) => {
  const root = info.outputPath("Affaire");
  const name = "Reprise du dossier témoin";
  const first = "Virement de 3 000 euros.";
  await mkdir(join(root, "Factures"), { recursive: true });
  await mkdir(join(root, "Contrats"));
  await writeFile(join(root, "Factures", "01.txt"), first);
  await writeFile(join(root, "Factures", "02.txt"), first);
  await writeFile(
    join(root, "Contrats", "acte.md"),
    "Signature du bail commercial.",
  );
  await writeFile(join(root, "refus.csv"), "exemple");
  await writeFile(join(root, "existant.md"), "Déjà importé.");
  const { id } = await (
    await request.post("/api/matters", {
      headers,
      data: { title: name, client: "Horizon", area: "Civil" },
    })
  ).json();
  const prior = await request.post("/api/import", {
    headers,
    multipart: {
      matterId: id,
      file: {
        name: "déjà-présent.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Déjà importé."),
      },
    },
  });
  expect(prior.ok()).toBeTruthy();
  const list = async () =>
    (await (await request.get("/api/state", { headers })).json())
      .pieces as Piece[];
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await openMatterSection(page, "pieces");
  await page.getByRole("button", { name: "Importer une arborescence" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Importer une arborescence",
  });
  await dialog.getByLabel("Répertoire à importer").setInputFiles(root);
  await expect(dialog.getByText(/Déjà au dossier · pièce n° 1/)).toBeVisible();
  await expect(dialog.getByText(/Format non pris en charge/)).toBeVisible();
  await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(2);
  expect(await list()).toHaveLength(1);
  await dialog.getByRole("checkbox", { name: /02.txt/ }).check();
  await expect(
    dialog.getByRole("checkbox", { name: /01.txt/ }),
  ).not.toBeChecked();
  const category = dialog.getByLabel(/Classement de .*02.txt/);
  await expect(category).toHaveValue("Factures et paiements");
  await category.selectOption("Justificatifs");
  await dialog.getByLabel(/Libellé de .*02.txt/).fill("Virement confirmé");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await dialog.getByRole("button", { name: /Vérifier la sélection/ }).click();
  const keepPaths = dialog.getByLabel(/Conserver les chemins relatifs/);
  await expect(keepPaths).not.toBeChecked();
  await keepPaths.check();
  await dialog
    .getByRole("button", { name: /Importer la sélection \(2\)/ })
    .click();
  await expect(dialog.getByRole("status")).toContainText(
    "Import terminé · 2 ajout(s)",
    { timeout: 25000 },
  );
  const all = await list();
  expect(all).toHaveLength(3);
  expect(all.find((p) => p.name === "02.txt")?.communicationLabel).toBeNull();
  expect(all.find((p) => p.name === "02.txt")?.folderImport).toEqual({
    sourcePath: "Affaire/Factures/02.txt",
    category: "Justificatifs",
  });
  await dialog
    .getByRole("button", { name: "Fermer", exact: true })
    .last()
    .click();
  await page.reload();
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await openMatterSection(page, "pieces");
  await expect(
    page
      .locator(".folder-path")
      .filter({ hasText: "Justificatifs · Affaire/Factures/02.txt" }),
  ).toBeVisible();
  await page.getByLabel("Classement des pièces").selectOption("Justificatifs");
  await expect(
    page.getByText("Virement confirmé", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("acte.md", { exact: true })).toHaveCount(0);
  await page.getByLabel("Rechercher dans les pièces").fill("Factures/");
  await expect(
    page.getByRole("button", { name: /Virement confirmé/ }),
  ).toBeVisible();
});

test("Commenter un passage enregistré, mentionner une collègue puis suivre sa réponse", async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  const email = "test-" + crypto.randomUUID() + "@example.test";
  const invitation = await (
    await request.post("/api/account/invitations", {
      headers,
      data: { email, role: "editor" },
    })
  ).json();
  expect(invitation.token).toBeTruthy();
  const colleague = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  try {
    await register(colleague.request, {
      email,
      name: "Juliette Garnier",
      invitation: invitation.token,
    });
    const { id } = await (
      await request.post("/api/matters", {
        headers,
        data: {
          title: "Convention de test",
          client: "Horizon",
          area: "Civil",
          visibility: "team",
        },
      })
    ).json();
    expect(id).toBeTruthy();
    const title = "Lettre avant envoi";
    const draft = await (
      await request.post("/api/drafts", {
        headers,
        data: { title, matterId: id, html: "<p>Prix hors taxes.</p>" },
      })
    ).json();
    expect(draft.id).toBeTruthy();
    // The local selection fallback is also available on installations without an editor.
    await page.route("**/api/office/sessions", (route) =>
      route.fulfill({ status: 503, json: { error: "Éditeur indisponible" } }),
    );
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Mes documents", exact: true })
      .click();
    await page.locator(".document-preview").filter({ hasText: title }).click();
    await page.getByRole("button", { name: "Commentaires internes" }).click();
    const dialog = page.getByRole("dialog", { name: "Commentaires internes" });
    await dialog
      .getByLabel(/Sélectionner dans le texte enregistré/)
      .selectText();
    await dialog
      .getByRole("button", { name: "Reprendre la sélection du texte" })
      .click();
    await dialog.getByLabel("Votre commentaire").fill("Montant à confirmer.");
    await dialog.getByText("Mentionner des collègues").click();
    await dialog.getByLabel("@Juliette Garnier").check();
    await dialog
      .getByRole("button", { name: "Publier le commentaire" })
      .click();
    await expect(
      dialog.getByRole("button", { name: "Répondre" }),
    ).toBeVisible();
    const member = await colleague.newPage();
    await member.route("**/api/office/sessions", (route) =>
      route.fulfill({ status: 503, json: { error: "Éditeur indisponible" } }),
    );
    await member.goto("/app");
    await member
      .getByRole("region", { name: "Mes mentions dans Word" })
      .getByRole("button", { name: new RegExp(title) })
      .click();
    await member.getByRole("button", { name: "Commentaires internes" }).click();
    const review = member.getByRole("dialog", {
      name: "Commentaires internes",
    });
    await expect(review.getByText("Vous êtes mentionné")).toBeVisible();
    await review.getByRole("button", { name: "Répondre" }).click();
    await review.getByLabel("Votre réponse").fill("Montant vérifié.");
    await review
      .getByRole("button", { name: "Publier le commentaire" })
      .click();
    await expect(review.getByText("Montant vérifié.")).toBeVisible();
    await dialog.getByRole("button", { name: "Actualiser" }).click();
    await expect(dialog.getByText("Montant vérifié.")).toBeVisible();
    await dialog
      .getByRole("button", { name: "Résoudre la discussion" })
      .click();
    await expect(
      dialog.getByRole("button", { name: "Rouvrir la discussion" }),
    ).toBeVisible();
    expect(
      await (
        await colleague.request.get("/api/office/document-mentions", {
          headers,
        })
      ).json(),
    ).toEqual([]);
    const state = await (await request.get("/api/state", { headers })).json();
    expect(
      state.drafts.find((d: { id: string }) => d.id === draft.id).html,
    ).toBe("<p>Prix hors taxes.</p>");
  } finally {
    await colleague.close();
  }
});

test("Commenter et retrouver la sélection dans Euro-Office", async ({
  page,
  request,
}) => {
  test.skip(
    process.env.CLAUSE_OFFICE_TEST !== "1",
    "Serveur Euro-Office de test requis.",
  );
  test.setTimeout(180000);
  const title = "Contrat à commenter";
  const { id } = await (
    await request.post("/api/matters", {
      headers,
      data: {
        title: "Contrat test",
        client: "Horizon",
        area: "Civil",
        visibility: "team",
      },
    })
  ).json();
  const response = await request.post("/api/drafts", {
    headers,
    data: {
      title,
      matterId: id,
      html: "<p>Fournitures</p><p>Paiement sous 30 jours</p><p>Fin du contrat</p>",
    },
  });
  expect(response.ok()).toBe(true);
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page.locator(".document-preview").filter({ hasText: title }).click();
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({ timeout: 90000 });
  const editor = page.frameLocator(".office-frame iframe").locator("#area_id");
  await editor.focus();
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  const open = page.getByRole("button", { name: "Commentaires internes" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Commentaires internes" });
  const selection = dialog.getByRole("button", {
    name: "Commenter la sélection Word",
  });
  await expect(selection).toBeVisible({ timeout: 30000 });
  await selection.click();
  await expect(dialog.locator("blockquote")).toHaveText(
    "Paiement sous 30 jours",
  );
  await dialog
    .getByLabel("Votre commentaire")
    .fill("Vérifier le délai convenu.");
  await dialog.getByRole("button", { name: "Publier le commentaire" }).click();
  await expect(dialog.getByText("Vérifier le délai convenu.")).toBeVisible();
  await dialog.getByRole("button", { name: "Retrouver dans Word" }).click();
  await expect(dialog).toHaveCount(0);
  await open.click();
  await selection.click();
  await expect(dialog.locator(".thread-selection blockquote")).toHaveText(
    "Paiement sous 30 jours",
  );
});
