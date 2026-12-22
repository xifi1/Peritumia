import { cabinetTest as test, expect, seedModel, type Page } from "./fixtures";
import { mockCustomAI } from "../helpers/mock-custom-ai";

const headers = { "x-peritumia-client": "local" };
const question =
  "Résume la date de livraison et les réserves figurant au dossier.";
const field = (page: Page) =>
  page.getByLabel("Préparer une demande sur ce dossier");
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function showMatter(page: Page) {
  await button(page, "Mes dossiers").click();
  await page
    .getByRole("button", { name: /Livraison de recette/ })
    .first()
    .click();
  await expect(field(page)).toBeEnabled();
}

async function prepare(page: Page, url: string) {
  const request = page.context().request;
  const key = await request.post("/api/keys", {
    headers,
    data: { provider: "ollama", baseUrl: url },
  });
  expect(key.ok()).toBe(true);
  await seedModel(page, "ollama", "local-test-model");
  const created = await request.post("/api/matters", {
    headers,
    data: { title: "Livraison de recette", client: "Fictif", area: "Civil" },
  });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  async function add(name: string) {
    const imported = await request.post("/api/import", {
      headers,
      multipart: {
        matterId: id,
        file: {
          name,
          mimeType: "text/markdown",
          buffer: Buffer.from("Livraison fictive du 16 novembre. " + name),
        },
      },
    });
    expect(imported.ok()).toBe(true);
  }
  await add("Bon.md");
  await add("Note.md");
  await page.goto("/app");
  await showMatter(page);
  await field(page).fill(question);
  await expect(page.locator("#matter-request")).toContainText(
    "Brouillon enregistré",
  );
  await button(page, "Ouvrir l’assistant").click();
  await expect(page.getByLabel("Votre demande juridique")).toHaveValue(
    question,
  );
  await page
    .getByLabel("Mission juridique")
    .selectOption({ label: "Synthèse de dossier" });
  await button(page, "Envoyer la demande").click();
  const dialog = page.getByRole("dialog", {
    name: "Relire avant l’envoi à l’IA",
  });
  await expect(dialog).toBeVisible();
  return { add, dialog, id };
}

test("Après une réponse conservée, le dossier ne reprend pas la demande envoyée", async ({
  page,
  context,
}) => {
  const mock = await mockCustomAI();
  try {
    const { add, dialog, id } = await prepare(page, mock.url);
    await dialog.getByRole("button", { name: "Confirmer l’envoi" }).click();
    await expect(page.locator(".message.assistant .markdown")).toContainText(
      "Réponse IA simulée.",
    );
    const state = await (
      await context.request.get("/api/state", { headers })
    ).json();
    const conversation = state.conversations.find(
      (c: { matterId: string }) => c.matterId === id,
    );
    expect(conversation.messages.at(-1).content).toContain(
      "Réponse IA simulée.",
    );
    expect(conversation.pieceIds).toHaveLength(2);
    await showMatter(page);
    await expect(field(page)).toHaveValue("");
    await expect(page.locator("#matter-request")).not.toContainText(
      "Brouillon repris",
    );
    await add("Complement.md");
    await page.reload();
    await showMatter(page);
    await expect(field(page)).toHaveValue("");
    await button(page, "Ouvrir l’assistant").click();
    await expect(page.getByLabel("Votre demande juridique")).toHaveValue("");
    expect(mock.requests).toHaveLength(1);
  } finally {
    await mock.close();
  }
});

test("Une annulation conserve le brouillon et une nouvelle pièce attend un choix explicite", async ({
  page,
}) => {
  const mock = await mockCustomAI();
  try {
    const { add, dialog } = await prepare(page, mock.url);
    await dialog.getByRole("button", { name: "Revenir sans envoyer" }).click();
    await add("Complement.md");
    await page.reload();
    await showMatter(page);
    await expect(field(page)).toHaveValue(question);
    await expect(
      page.getByTitle("Choisir les pièces de la demande"),
    ).toHaveText("2 pièces sur 3");
    await button(page, "Vérifier la sélection").click();
    const extra = page.getByRole("checkbox", { name: /Complement.md/ });
    await expect(extra).not.toBeChecked();
    await extra.check();
    await button(page, "Appliquer la sélection").click();
    await button(page, "Ouvrir l’assistant").click();
    await expect(page.locator(".attachment-chips > span")).toHaveCount(3);
    expect(mock.requests).toHaveLength(0);
  } finally {
    await mock.close();
  }
});

test("Un envoi en échec laisse la demande du dossier disponible pour réessayer", async ({
  page,
}) => {
  const mock = await mockCustomAI();
  try {
    const { dialog } = await prepare(page, mock.url);
    await page.route("**/api/chat", (route) =>
      route.fulfill({
        status: 503,
        json: { error: "Indisponibilité simulée" },
      }),
    );
    await dialog.getByRole("button", { name: "Confirmer l’envoi" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "Indisponibilité simulée",
    );
    await showMatter(page);
    await expect(field(page)).toHaveValue(question);
    await expect(page.locator("#matter-request")).toContainText(
      "Brouillon repris",
    );
    expect(mock.requests).toHaveLength(0);
  } finally {
    await mock.close();
  }
});

test("Une révision concurrente du dossier survit à la réponse de l’assistant", async ({
  page,
  context,
}) => {
  const mock = await mockCustomAI();
  try {
    const { dialog } = await prepare(page, mock.url);
    const other = await context.newPage();
    await other.goto("/app");
    await showMatter(other);
    await expect(field(other)).toHaveValue(question);
    const revision = "Qui a signé le bon de livraison ?";
    await field(other).fill(revision);
    await expect(other.locator("#matter-request")).toContainText(
      "Brouillon enregistré",
    );
    await dialog.getByRole("button", { name: "Confirmer l’envoi" }).click();
    await expect(page.locator(".message.assistant .markdown")).toContainText(
      "Réponse IA simulée.",
    );
    await expect(
      page.getByText(/Le brouillon du dossier a changé/),
    ).toBeVisible();
    await showMatter(page);
    await expect(field(page)).toHaveValue(revision);
  } finally {
    await mock.close();
  }
});
