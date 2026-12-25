import { cabinetTest as test, expect, type Page } from "./fixtures";

const requestField = (page: Page) => page.getByLabel("Votre demande juridique");

test("Une modification pendant une sauvegarde reste en attente jusqu’à confirmation du serveur", async ({
  page,
}) => {
  await page.goto("/app");
  await expect(requestField(page)).toBeEnabled();
  let release!: () => void;
  const delayed = new Promise<void>((done) => {
    release = done;
  });
  const firstWrite = page.waitForRequest("**/api/input-drafts");
  await page.route(
    "**/api/input-drafts",
    async (route) => {
      await delayed;
      await route.continue();
    },
    { times: 1 },
  );
  const wouldWarn = () =>
    page.evaluate(
      () =>
        !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    );
  await requestField(page).fill("Première formulation");
  await firstWrite;
  await requestField(page).fill("Dernière formulation");
  expect(await wouldWarn()).toBe(true);
  release();
  await expect(page.getByText("Brouillon enregistré")).toBeVisible();
  expect(await wouldWarn()).toBe(false);
  await page.reload();
  await expect(requestField(page)).toHaveValue("Dernière formulation");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Effacer le brouillon" }).click();
  await expect(page.locator(".input-draft")).toHaveCount(0);
});

test("Un brouillon de dossier incomplet survit à la fermeture puis disparaît après création", async ({
  page,
}) => {
  const form = page.getByRole("dialog", { name: "Nouveau dossier" });
  async function create() {
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Mes dossiers", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Nouveau dossier", exact: true })
      .click();
    await expect(
      form.getByRole("button", { name: "Créer le dossier" }),
    ).toBeEnabled();
  }
  await create();
  const title = form.getByLabel("Intitulé du dossier");
  await title.fill("Projet de convention");
  await form.getByRole("button", { name: "Ajouter une partie" }).click();
  await form.getByLabel("Nom de la partie 2").fill("Partie fictive");
  await form.getByRole("button", { name: "Fermer", exact: true }).click();
  await create();
  await expect(title).toHaveValue("Projet de convention");
  await expect(form.getByLabel("Nom de la partie 2")).toHaveValue(
    "Partie fictive",
  );
  await form.getByLabel("Client ou organisation").fill("Société de test");
  await form.getByRole("button", { name: "Créer le dossier" }).click();
  await expect(
    page.getByRole("heading", { name: "Projet de convention" }),
  ).toBeVisible();
  await create();
  await expect(title).toHaveValue("");
  await expect(form.getByLabel("Nom de la partie 2")).toHaveCount(0);
});

test("Deux onglets conservent leurs saisies et signalent le conflit, une session temporaire reste privée", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto("/app");
    await expect(requestField(tab)).toBeEnabled();
  }
  await requestField(page).fill("Version du premier onglet");
  await expect(page.getByText("Brouillon enregistré")).toBeVisible();
  await requestField(other).fill("Texte du second onglet");
  await expect(
    other.getByText(/Brouillon modifié dans un autre onglet/),
  ).toBeVisible();
  await expect(
    other.getByRole("alert").filter({ hasText: "Brouillon modifié" }),
  ).toBeVisible();
  await expect(requestField(other)).toHaveValue("Texte du second onglet");
  const directory = other.getByRole("region", {
    name: "Reprendre mon travail",
  });
  await expect(directory.getByText("En conflit")).toBeVisible();
  await directory
    .getByRole("button", { name: /^Aperçu · Demande à l’assistant/ })
    .click();
  await expect(other.getByRole("dialog")).toContainText(
    "Texte du second onglet",
  );
  await other.keyboard.press("Escape");
  other.once("dialog", (dialog) => dialog.accept());
  await other
    .getByRole("button", { name: "Recharger la version enregistrée" })
    .click();
  await expect(requestField(other)).toHaveValue("Version du premier onglet");
  await other.getByRole("button", { name: "Conservé", exact: true }).click();
  await other
    .getByRole("button", { name: "Ouvrir une session temporaire" })
    .click();
  const requests: string[] = [];
  other.on("request", (req) => {
    if (req.method() === "POST") requests.push(req.postData() || "");
  });
  await requestField(other).fill("Question temporaire fictive");
  await other.reload();
  await expect(requestField(other)).toHaveValue("Version du premier onglet");
  expect(requests.join(" ")).not.toContain("Question temporaire fictive");
  other.once("dialog", (dialog) => dialog.accept());
  await other.getByRole("button", { name: "Effacer le brouillon" }).click();
  await expect(requestField(other)).toHaveValue("");
  await expect(other.locator(".input-draft")).toHaveCount(0);
  await page.reload();
  await expect(requestField(page)).toBeEnabled();
  await expect(requestField(page)).toHaveValue("");
});

test("Une erreur de sauvegarde laisse la dernière saisie disponible pour réessayer", async ({
  page,
}) => {
  await page.goto("/app");
  await expect(requestField(page)).toBeEnabled();
  await page.route("**/api/input-drafts", (route) => route.abort(), {
    times: 1,
  });
  await requestField(page).fill("À vérifier avant la réunion");
  await expect(
    page.getByText(/Enregistrement automatique indisponible/),
  ).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "Enregistrement automatique" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 720 });
  const retry = page.getByRole("button", { name: "Réessayer" });
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(36);
  await expect(requestField(page)).toHaveValue("À vérifier avant la réunion");
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByText("Brouillon enregistré")).toBeVisible();
  await page.reload();
  await expect(requestField(page)).toHaveValue("À vérifier avant la réunion");
});
