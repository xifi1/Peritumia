import { test, expect, type Page } from "./fixtures";
import mammoth from "mammoth";
const headers = { "x-peritumia-client": "local" };

async function openDraft(page: Page) {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page
    .locator(".document-preview")
    .filter({ hasText: "Contrat du clausier" })
    .click();
}
async function seed(page: Page) {
  const request = page.context().request;
  const response = await request.post("/api/drafts", {
    headers,
    data: {
      title: "Contrat du clausier",
      matterId: "",
      html: "<p>Contrat de prestation</p><p>Ouverture</p><p>Fin du contrat</p>",
    },
  });
  expect(response.ok()).toBe(true);
  await openDraft(page);
}

test("Créer, relire et publier une variante de réversibilité sans IA", async ({
  page,
}) => {
  await seed(page);
  await page.getByRole("button", { name: "Clausier", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Nouvelle clause" }).click();
  const examples = dialog.getByLabel("Point de départ");
  await expect(examples).toBeFocused();
  await expect(examples.locator("optgroup")).toHaveCount(13);
  await expect(
    examples.locator('optgroup[label="Accord de confidentialité"] option'),
  ).toHaveCount(3);
  await dialog
    .getByLabel("Point de départ")
    .selectOption("Réversibilité · restitution simple");
  await expect(
    dialog.getByText("Brouillon enregistré", { exact: false }),
  ).toBeVisible();
  await openDraft(page);
  await page.getByRole("button", { name: "Clausier", exact: true }).click();
  await expect(dialog.getByLabel("Point de départ")).toHaveValue(
    "Réversibilité · restitution simple",
  );
  await expect(examples).toBeFocused();
  await dialog
    .getByRole("button", { name: "Enregistrer le brouillon" })
    .click();
  await expect(
    dialog.getByText("Brouillon enregistré pour relecture."),
  ).toBeFocused();
  // Hold the response so closing during publication is tested even on fast hosts.
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/clauses/publish",
    async (route) => {
      await pending;
      await route.continue();
    },
    { times: 1 },
  );
  const close = dialog.getByRole("button", { name: "Fermer", exact: true });
  try {
    await dialog.getByRole("button", { name: "Publier la version 1" }).click();
    await expect(close).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
  } finally {
    release();
  }
  await expect(
    dialog.getByText("Version publiée dans cet espace."),
  ).toBeVisible();
  await expect(
    dialog.getByText("Version publiée dans cet espace."),
  ).toBeFocused();
  await expect(close).toBeEnabled();
  await dialog.getByLabel("Rechercher une clause").fill("reversibilite");
  await dialog.getByLabel("Partie représentée").selectOption("Client");
  await expect(
    dialog.getByRole("heading", { name: "Réversibilité · restitution simple" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
});

test("Variante mobile · une préparation reste privée et le retour retrouve l’action d’origine", async ({
  page,
}) => {
  // Finish opening the real editor only after the user returns from the library.
  let startOffice: (() => void) | undefined;
  if (process.env.CLAUSE_OFFICE_TEST === "1") {
    const closed = new Promise<void>((resolve) => {
      startOffice = resolve;
    });
    await page.route("**/api/office/sessions", async (route) => {
      await closed;
      await route.continue();
    });
  }
  await seed(page);
  await page.setViewportSize({ width: 320, height: 740 });
  const open = page.getByRole("button", { name: "Clausier", exact: true });
  await open.press("Enter");
  const modal = page.getByRole("dialog", { name: "Clausier" });
  const button = (name: string) =>
    modal.getByRole("button", { name, exact: true });
  const create = button("Nouvelle clause");
  const resume = button("Reprendre la préparation de la clause");
  const back = button("Retour au clausier");
  const example = modal.getByLabel("Point de départ");
  const title = modal.getByLabel("Titre de la variante");
  await expect(create).toBeEnabled();
  await create.press("Enter");
  await expect(example).toBeFocused();
  await expect(example).toBeInViewport();
  await back.press("Enter");
  await expect(create).toBeFocused();
  await expect(modal.getByText("Brouillon enregistré")).toHaveCount(0);
  await resume.press("Enter");
  await example.selectOption("Réversibilité · restitution simple");
  await title.fill("Variante à relire");
  let question = "";
  page.once("dialog", async (d) => {
    question = d.message();
    await d.dismiss();
  });
  await example.selectOption("Réversibilité · reprise accompagnée");
  expect(question).toContain("point de départ");
  await expect(example).toHaveValue("Réversibilité · restitution simple");
  await expect(title).toHaveValue("Variante à relire");
  await back.press("Enter");
  await expect(resume).toBeFocused();
  await resume.press("Enter");
  await expect(example).toBeFocused();
  await expect(title).toHaveValue("Variante à relire");
  await expect(modal.getByText("Brouillon enregistré")).toBeVisible();
  expect(
    await modal.evaluate((e) => e.scrollWidth - e.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await open.press("Enter");
  await expect(title).toHaveValue("Variante à relire");
  await expect(example).toBeFocused();
  await button("Enregistrer le brouillon").press("Enter");
  await expect(
    modal.getByText("Brouillon enregistré pour relecture."),
  ).toBeFocused();
  const search = modal.getByLabel("Rechercher une clause");
  await search.fill("relire");
  await button("Modifier le brouillon").press("Enter");
  await expect(title).toBeFocused();
  await back.press("Enter");
  await expect(button("Modifier le brouillon")).toBeFocused();
  await expect(search).toHaveValue("relire");
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  if (startOffice) {
    startOffice();
    await expect(
      page.getByText("Euro-Office connecté", { exact: true }),
    ).toBeVisible({ timeout: 30000 });
    await expect(open).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: /l’assistant de rédaction$/ }),
    ).toBeFocused();
  }
});

test("Word conserve la clause au curseur, sa version et la mise à jour choisie", async ({
  page,
}) => {
  test.skip(
    process.env.CLAUSE_OFFICE_TEST !== "1",
    "Serveur Euro-Office de test requis.",
  );
  test.setTimeout(180000);
  await seed(page);
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({ timeout: 90000 });
  const editor = page.frameLocator(".office-frame iframe").locator("#area_id");
  await editor.focus();
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  const open = () =>
    page.getByRole("button", { name: "Clausier", exact: true }).click();
  await open();
  const dialog = page.getByRole("dialog");
  const take = dialog.getByRole("button", {
    name: "Reprendre la sélection Word",
  });
  await expect(take).toBeEnabled({ timeout: 30000 });
  await take.click();
  await expect(dialog.getByLabel("Titre de la variante")).toBeFocused();
  await expect(dialog.getByLabel("Texte de la clause")).toHaveValue(
    /Ouverture/,
  );
  await dialog
    .getByLabel("Titre de la variante")
    .fill("Passage de réversibilité");
  await dialog.getByLabel("Famille", { exact: true }).fill("Réversibilité");
  await dialog.getByLabel("Type de contrat").fill("Prestation");
  await dialog.getByLabel("Partie représentée").fill("Client");
  await dialog.getByLabel("Quand l’utiliser").fill("Reprise autonome");
  await dialog
    .getByLabel("Texte de la clause")
    .fill("Restitution en {{Format}}.\nTransmission sécurisée.");
  await dialog
    .getByRole("button", { name: "Enregistrer le brouillon" })
    .click();
  await dialog.getByRole("button", { name: "Publier la version 1" }).click();
  await expect(
    dialog.getByText("Version publiée dans cet espace."),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  // Inserting after a selected passage must preserve the passage.
  await open();
  await dialog.getByRole("button", { name: "Préparer l’insertion" }).click();
  const insert = dialog.getByRole("button", { name: "Insérer au curseur" });
  await expect(insert).toBeDisabled();
  await expect(dialog.getByLabel("Format", { exact: true })).toBeFocused();
  await dialog.getByLabel("Format", { exact: true }).fill("CSV");
  await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await open();
  await expect(dialog.getByLabel("Format", { exact: true })).toHaveValue("CSV");
  await insert.click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(
    page.getByText("Document enregistré", { exact: true }),
  ).toBeVisible({ timeout: 60000 });
  await openDraft(page);
  await open();
  await dialog.getByRole("button", { name: "Dans ce document" }).click();
  await expect(dialog.getByText("Version insérée · v1")).toBeVisible();
  await expect(dialog.locator(".clause-text")).toContainText(
    "Restitution en CSV.",
  );
  await dialog
    .getByRole("button", { name: "Publications", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Réviser", exact: true }).click();
  await dialog
    .getByLabel("Texte de la clause")
    .fill("Restitution chiffrée en {{Format}}.");
  await dialog
    .getByRole("button", { name: "Enregistrer le brouillon" })
    .click();
  await dialog.getByRole("button", { name: "Publier la version 2" }).click();
  await expect(
    dialog.getByText("Version publiée dans cet espace."),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Dans ce document" }).click();
  await dialog.getByText("Comparer avec la version 2").click();
  await expect(dialog.getByText("Formulation publiée en v1")).toBeVisible();
  await dialog.getByRole("button", { name: "Préparer la mise à jour" }).click();
  await dialog.getByLabel("Format", { exact: true }).fill("JSON");
  await dialog.getByRole("button", { name: "Remplacer ce passage" }).click();
  await expect(dialog).toHaveCount(0);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter en Word" }).click();
  const word = await mammoth.extractRawText({
    path: (await (await downloading).path())!,
  });
  expect(word.value).toMatch(
    /Contrat de prestation[\s\S]*Ouverture[\s\S]*Restitution chiffrée en JSON\.[\s\S]*Fin du contrat/,
  );
  expect(word.value).not.toContain("CSV");
});
