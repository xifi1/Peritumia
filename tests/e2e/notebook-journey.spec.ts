import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect, type Page } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

const headers = { "x-peritumia-client": "local" };
const book = (p: Page) => p.getByRole("region", { name: "Suivi du dossier" });
const button = (p: Page, name: string) =>
  book(p).getByRole("button", { name, exact: true });

async function create(page: Page, title: string) {
  const res = await page.request.post("/api/matters", {
    headers,
    data: { title, client: "Client fictif", area: "Civil" },
  });
  expect(res.ok(), await res.text()).toBe(true);
  return (await res.json()).id as string;
}

async function open(page: Page, title: string, fromHome = true) {
  if (fromHome) {
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Mes dossiers", exact: true })
      .click();
  } else {
    await page
      .getByRole("button", { name: "Tous les dossiers", exact: true })
      .click();
  }
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "suivi");
  await expect(book(page)).toBeVisible();
  await expect(book(page).getByText("Chargement du suivi…")).toHaveCount(0);
}

test("Suivi · le clavier suit la modification et le retour à la chronologie filtrée", async ({
  page,
}) => {
  const mid = await create(page, "Affaire Orme");
  const response = await page.request.post("/api/matters/" + mid + "/notes", {
    headers,
    data: {
      id: randomUUID(),
      expected: 0,
      content: {
        kind: "fact",
        date: "",
        status: "Allégué",
        text: "Accusé reçu",
        people: "Société Orme",
        source: null,
      },
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await open(page, "Affaire Orme");
  const search = book(page).getByLabel("Personne ou organisation");
  const edit = button(page, "Modifier");
  const description = page.getByLabel("Description du fait");
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await search.fill("societe");
    await edit.press("Enter");
    await expect(description).toBeFocused();
    const updated = page.waitForResponse("**/api/matters/" + mid + "/notes");
    await page.keyboard.press("Escape");
    await updated;
    await expect(edit).toBeFocused();
    await expect(edit).toBeInViewport();
    await expect(search).toHaveValue("societe");
    await search.fill("inconnu");
    await expect(edit).toHaveCount(0);
    await button(page, "Effacer les filtres").press("Enter");
    await expect(search).toBeFocused();
    await expect(edit).toBeVisible();
  }
  await edit.press("Enter");
  await description.fill("Accusé vérifié");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Enregistrer", exact: true })
    .press("Enter");
  await expect(book(page).getByText("Accusé vérifié")).toBeVisible();
  await expect(edit).toBeFocused();
});

test("Passation · clore puis rouvrir le point conserve le clavier sur sa liste", async ({
  page,
}) => {
  await create(page, "Passation Mistral");
  await open(page, "Passation Mistral");
  await button(page, "À vérifier").press("Enter");
  await button(page, "Ajouter un point").press("Enter");
  const field = page.getByLabel("Point à transmettre");
  await expect(field).toBeFocused();
  await field.fill("Relire la réponse");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Enregistrer", exact: true })
    .press("Enter");
  const filter = book(page).getByLabel("Afficher les points");
  await button(page, "Marquer comme traité").press("Enter");
  await expect(book(page).getByText("Aucun point ouvert.")).toBeVisible();
  await expect(filter).toBeFocused();
  await filter.selectOption("closed");
  await button(page, "Rouvrir le point").press("Enter");
  await expect(book(page).getByText("Aucun point traité.")).toBeVisible();
  await expect(filter).toBeFocused();
});

test("Suivi · réessayer la lecture et ne jamais reprendre le brouillon dans un autre dossier", async ({
  page,
}) => {
  const mid = await create(page, "Dossier Calanque");
  await create(page, "Dossier Brume");
  await open(page, "Dossier Calanque");
  await page.route(
    (url) =>
      url.pathname === "/api/input-drafts" &&
      url.searchParams.get("matterId") === mid,
    (route) =>
      route.fulfill({ status: 503, json: { error: "Lecture indisponible" } }),
    { times: 1 },
  );
  await button(page, "Ajouter un fait").press("Enter");
  const form = page.getByRole("dialog", { name: "Fait de la chronologie" });
  const field = form.getByLabel("Description du fait");
  await expect(
    form.getByText(/Impossible de charger le brouillon/),
  ).toBeVisible();
  await expect(field).toHaveCount(0);
  await form.getByRole("button", { name: "Réessayer" }).press("Enter");
  await expect(field).toBeFocused();
  await field.fill("Courrier reçu pour Calanque");
  await expect(form.getByText("Brouillon enregistré")).toBeVisible();
  await page.keyboard.press("Escape");
  await open(page, "Dossier Brume", false);
  await button(page, "Ajouter un fait").press("Enter");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await page.keyboard.press("Escape");
  await open(page, "Dossier Calanque", false);
  await button(page, "Ajouter un fait").press("Enter");
  await expect(field).toHaveValue("Courrier reçu pour Calanque");
});

test("Suivi · une saisie reprise dans deux onglets ne permet pas de publier la révision périmée", async ({
  page,
  context,
}) => {
  const title = "Dossier Aurore";
  const mid = await create(page, title);
  await open(page, title);
  const form = page.getByRole("dialog", { name: "Fait de la chronologie" });
  const field = form.getByLabel("Description du fait");
  const submit = form.getByRole("button", { name: "Enregistrer", exact: true });
  await button(page, "Ajouter un fait").press("Enter");
  await field.fill("Première formulation");
  await expect(form.getByText("Brouillon enregistré")).toBeVisible();
  const other = await context.newPage();
  await open(other, title);
  await button(other, "Ajouter un fait").press("Enter");
  const current = other.getByLabel("Description du fait");
  await expect(current).toHaveValue("Première formulation");
  await current.fill("Nouvelle version");
  await expect(
    other.getByRole("dialog").getByText("Brouillon enregistré"),
  ).toBeVisible();
  await page.bringToFront();
  await submit.press("Enter");
  await expect(
    form.getByText("Cette saisie a été modifiée dans un autre onglet."),
  ).toBeFocused();
  await expect(field).toHaveValue("Première formulation");
  const notes = await page.request.get("/api/matters/" + mid + "/notes", {
    headers,
  });
  expect(await notes.json()).toEqual([]);
  await field.fill("Texte à conserver");
  await expect(
    form.getByText(/Brouillon modifié dans un autre onglet/),
  ).toBeVisible();
  let published = 0;
  await page.route("**/api/matters/" + mid + "/notes", async (route) => {
    if (route.request().method() === "POST") published++;
    await route.continue();
  });
  await submit.press("Enter");
  await expect(
    form.getByText("Vérifiez le brouillon avant d’enregistrer la note."),
  ).toBeFocused();
  await expect(field).toHaveValue("Texte à conserver");
  expect(published).toBe(0);
  page.once("dialog", (dialog) => dialog.accept());
  await form
    .getByRole("button", { name: "Recharger la version enregistrée" })
    .click();
  await expect(field).toHaveValue("Nouvelle version");
  await submit.press("Enter");
  await expect(book(page).getByText("Nouvelle version")).toBeVisible();
  await button(page, "Ajouter un fait").press("Enter");
  await expect(field).toHaveValue("");
  await other.close();
});
