import { cabinetTest as test, expect, type Page } from "./fixtures";
import type { Locator } from "@playwright/test";

const headers = { "x-peritumia-client": "local" };

async function focused(control: Locator) {
  await expect(control).toBeFocused();
  await expect(control).toBeInViewport();
}

async function open(page: Page) {
  const { user, workspace } = await (
    await page.request.get("/api/auth/me", { headers })
  ).json();
  const params = {
    userId: user.id as string,
    workspaceId: workspace.id as string,
    matterId: "",
    key: "template-editor:create",
  };
  const current = async () => {
    const result = await page.request.get("/api/input-drafts", {
      headers,
      params,
    });
    expect(result.ok()).toBe(true);
    return result.json();
  };
  await page.goto("/app");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Modèles juridiques").press("Enter");
  await page.setViewportSize({ width: 320, height: 740 });
  const dialog = page.getByRole("dialog");
  const title = dialog.getByLabel("Nom du modèle");
  const add = button("Créer un modèle");
  await add.press("Enter");
  await focused(title);
  return { dialog, button, title, add, current, params };
}

test("Modèle du cabinet · les champs et les rubriques gardent le clavier à 320 px", async ({
  page,
}) => {
  const { dialog, button, title, current } = await open(page);
  const group = (name: string) =>
    dialog.getByRole("group", { name, exact: true });
  const label = (index: number) =>
    group("Champ " + index).getByLabel("Libellé", { exact: true });
  const section = (index: number) =>
    group("Rubrique " + index).getByLabel("Titre de rubrique");
  const addField = button("Ajouter un champ");
  const addSection = button("Ajouter une rubrique");
  await title.fill("Copie de travail");
  await label(1).fill("Code de référence");
  await addField.press("Enter");
  await focused(label(2));
  await page.keyboard.press("Tab");
  await focused(group("Champ 2").getByLabel("Indication de saisie"));
  const checkbox = group("Champ 2").getByLabel("Champ obligatoire");
  const rect = await checkbox.boundingBox();
  expect(Math.min(rect!.height, rect!.width)).toBeGreaterThanOrEqual(20);
  await button("Retirer le champ 2").press("Enter");
  await focused(addField);
  await section(1).fill("Adresse");
  await addSection.press("Enter");
  await focused(section(2));
  await section(2).fill("Objet");
  await button("Monter la rubrique 2").press("Enter");
  await focused(section(1));
  await expect(section(1)).toHaveValue("Objet");
  await button("Descendre la rubrique 1").press("Enter");
  await focused(section(2));
  await expect(section(2)).toHaveValue("Objet");
  await button("Retirer la rubrique 2").press("Enter");
  await focused(addSection);
  await button("Insérer le champ").press("Enter");
  const body = dialog.getByLabel("Texte de la rubrique");
  await focused(body);
  await expect(body).toHaveValue("{{Code de référence}}");
  await button("Aperçu du modèle").press("Enter");
  await focused(button("Modifier le modèle"));
  expect(
    await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect((await current()).values.draft.sections).toHaveLength(1);
});

test("Publication du cabinet · le serveur refuse une saisie dépassée et conserve le brouillon de l’autre onglet", async ({
  page,
}) => {
  const { dialog, button, title, add, current, params } = await open(page);
  await button("Aperçu du modèle").press("Enter");
  await button("Fermer le modèle").press("Enter");
  await expect(dialog).toBeHidden();
  expect((await current()).values).toBeNull();
  await add.press("Enter");
  await title.fill("Original");
  await dialog
    .getByLabel("Description", { exact: true })
    .fill("Essai de publication");
  await dialog.getByLabel("Livrable attendu").fill("Lettre");
  await dialog.getByLabel("Libellé", { exact: true }).fill("Client");
  await dialog.getByLabel("Titre de rubrique").fill("Objet");
  await dialog.getByLabel("Texte de la rubrique").fill("Pour {{Client}}.");
  await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
  const row = await current();
  const values = {
    ...row.values,
    draft: { ...row.values.draft, title: "Version à conserver" },
  };
  const changed = await page.request.post("/api/input-drafts", {
    headers,
    data: { ...params, revision: row.revision, values },
  });
  expect(changed.ok()).toBe(true);
  const save = button("Publier la version 1");
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith("/api/team-templates"),
    ),
    save.press("Enter"),
  ]);
  expect(response.status()).toBe(409);
  const error = dialog.getByRole("alert");
  await expect(error).toContainText("autre onglet");
  await focused(error);
  await expect(title).toHaveValue("Original");
  expect((await current()).values).toEqual(values);
  await title.fill("Saisie en conflit");
  const reload = button("Recharger la version enregistrée");
  await expect(reload).toBeVisible();
  page.once("dialog", (prompt) => prompt.dismiss());
  await page.keyboard.press("Escape");
  await focused(reload);
  await expect(title).toHaveValue("Saisie en conflit");
  page.once("dialog", (prompt) => prompt.accept());
  await reload.press("Enter");
  await expect(title).toHaveValue("Version à conserver");
  await save.press("Enter");
  await expect(dialog).toBeHidden();
  expect((await current()).values).toBeNull();
});
