import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect, register } from "./fixtures";

const headers = { "x-peritumia-client": "local" };
const sol = "gpt-6.2-sol";

test.beforeEach(async ({ page }) => {
  const saved = await page.request.post("/api/keys", {
    headers,
    data: { provider: "openai", key: "test-only-model-choice" },
  });
  expect(saved.ok()).toBe(true);
  await page.route("**/api/chat", (route) => route.abort());
});

test("Un seul modèle disponible reste facultatif et le choix explicite survit au changement de catalogue", async ({
  page,
}) => {
  await page.addInitScript((sol) => {
    localStorage.setItem("pt.provider", "ollama");
    localStorage.setItem("pt.model.openai", sol);
  }, sol);
  let offered = sol;
  await page.route("**/api/models", (route) =>
    route.fulfill({ json: { models: [{ id: offered, name: offered }] } }),
  );
  const previews: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/chat/preview"))
      previews.push(request.postDataJSON().model);
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const model = page.getByLabel("Modèle de texte");
  const list = button("Tester et lister les modèles");
  const ask = async () => {
    await page.getByLabel("Votre demande juridique").fill("Demande fictive");
    await button("Envoyer la demande").click();
  };
  await page.goto("/app");
  await expect(button("Choisir un modèle")).toBeVisible();
  await ask();
  await expect(model).toHaveValue("");
  await list.click();
  await expect(page.locator("#available-models option")).toHaveAttribute(
    "value",
    sol,
  );
  await expect(model).toHaveValue("");
  await model.fill("   ");
  await page.reload();
  await expect(button("Choisir un modèle")).toBeVisible();
  await ask();
  await expect(model).toHaveValue("");
  expect(previews).toEqual([]);
  await model.fill(sol);
  await page.reload();
  await expect(
    page.getByText("IA sélectionnée · OpenAI · " + sol),
  ).toBeVisible();
  await button("Changer de modèle").click();
  offered = "autre-modele";
  await list.click();
  await expect(page.getByText(/Ce modèle ne figure pas/)).toBeVisible();
  await expect(model).toHaveValue(sol);
  await model.fill(offered);
  await expect(page.getByText(/Ce modèle ne figure pas/)).toHaveCount(0);
  await page.reload();
  await expect(button("Changer de modèle")).toBeVisible();
  await ask();
  await expect(page.getByRole("dialog")).toContainText(
    "OpenAI · Clé API · " + offered,
  );
  expect(previews).toEqual([offered]);
});

test("L’assistant distingue la connexion du modèle et conserve la demande au retour des réglages", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const prompt = page.getByLabel("Votre demande juridique");
  await page.goto("/app");
  await button("Assistant juridique").click();
  await prompt.fill("Texte à conserver pendant le choix du modèle");
  await button("Choisir un modèle").click();
  const cards = page.locator(".provider-card");
  await expect(cards.and(page.locator('[aria-pressed="false"]'))).toHaveCount(4);
  const active = page.locator('.provider-card[aria-pressed="true"]');
  await expect(active).toContainText("OpenAI");
  await page.getByRole("button", { name: /^Mistral/ }).click();
  await expect(active).toContainText("Mistral");
  await button("Revenir à la demande").click();
  await button("Configurer mon IA").click();
  await page.getByRole("button", { name: /^OpenAI/ }).click();
  const model = page.getByLabel("Modèle de texte");
  await expect(model).toHaveValue("");
  await model.fill("modele-choisi");
  await button("Revenir à la demande").click();
  await expect(prompt).toHaveValue("Texte à conserver pendant le choix du modèle");
  await expect(prompt).toBeFocused();
  await expect(button("Changer de modèle")).toBeVisible();
});

test("Sur serveur, un ancien choix ChatGPT n’active jamais la clé API sans action du membre", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const api = page.getByRole("radio", { name: /Clé API OpenAI/ });
  const plan = page.getByRole("radio", { name: /Forfait ChatGPT/ });
  const model = page.getByLabel("Modèle de texte");
  const list = button("Tester et lister les modèles");
  await page.goto("/app");
  await button("Choisir un modèle").click();
  await model.fill("modele-api");
  await plan.check();
  await expect(model).toHaveValue("");
  await button("Données & Openlegi").click();
  await expect(page.getByText("Sur cette machine", { exact: true })).toBeVisible();

  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      json: {
        ...(await response.json()),
        localOnly: false,
        openaiOAuth: { available: false, connected: false, pending: false },
      },
    });
  });
  await page.reload();
  await page.getByLabel("Votre demande juridique").fill("Demande fictive");
  await button("Envoyer la demande").click();
  await expect(plan).toBeDisabled();
  await expect(plan).toHaveAccessibleDescription(/installation locale/);
  await expect(plan).not.toBeChecked();
  await expect(api).not.toBeChecked();
  await expect(list).toBeDisabled();
  await expect(model).toBeDisabled();
  await expect(page.getByText(/Le forfait mémorisé est indisponible/)).toBeVisible();
  await api.check();
  await expect(list).toBeEnabled();
  await expect(model).toHaveValue("modele-api");
  await api.press("ArrowRight");
  await expect(api).toBeChecked();
  await page.reload();
  await button("Changer de modèle").click();
  await expect(api).toBeChecked();
  await expect(plan).toBeDisabled();
  await button("Données & Openlegi").click();
  await expect(page.getByText("Sur le serveur du cabinet", { exact: true })).toBeVisible();
  await expect(page.locator(".settings-page")).not.toContainText("cette machine");
});

test("Un membre choisit son modèle sur le même navigateur que l’administrateur, indépendamment des autres cabinets", async ({
  page,
}) => {
  const post = async (path: string, data = {}) => {
    const response = await page.request.post("/api/" + path, { headers, data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  const settings = page.getByRole("button", {
    name: "Paramètres",
    exact: true,
  });
  const model = page.getByLabel("Modèle de texte");
  const email = `editor-${randomUUID()}@example.test`;
  const invitation = await post("account/invitations", {
    email,
    role: "editor",
  });
  await page.goto("/app");
  await settings.click();
  await expect(page.getByLabel("Clé API", { exact: true })).toBeVisible();
  await model.fill(sol);

  await page.goto("about:blank");
  await post("account/teams", { name: "Autre cabinet" });
  await post("account/onboarding", { step: 0, status: "deferred" });
  await page.goto("/app");
  await settings.click();
  await expect(model).toHaveValue("");

  await page.goto("about:blank");
  await post("auth/logout");
  const member = await register(page.request, {
    email,
    invitation: invitation.token,
  });
  expect(member.identity.workspace.role).toBe("editor");
  await page.goto("/app");
  await settings.click();
  await expect(page.getByLabel("Clé API", { exact: true })).toHaveCount(0);
  await expect(model).toHaveValue("");
  await model.fill("modele-du-membre");
  await page.reload();
  await expect(
    page.getByText("IA sélectionnée · OpenAI · modele-du-membre"),
  ).toBeVisible();
});

test("Un onglet resté sur l’ancien cabinet ne peut pas utiliser son choix avec la nouvelle session", async ({
  page,
}) => {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Choisir un modèle", exact: true })
    .click();
  await page.getByLabel("Modèle de texte").fill("modele-du-premier");
  await page.reload();
  await expect(
    page.getByText("IA sélectionnée · OpenAI · modele-du-premier"),
  ).toBeVisible();

  // Le cookie est commun aux deux onglets. La vue du premier ne s’est pas
  // encore actualisée lorsque le membre ouvre un deuxième cabinet.
  const second = await page.context().newPage();
  const created = await second.request.post("/api/account/teams", {
    headers,
    data: { name: "Deuxième cabinet" },
  });
  expect(created.ok()).toBe(true);
  const saved = await second.request.post("/api/keys", {
    headers,
    data: { provider: "openai", key: "test-only-second-cabinet" },
  });
  expect(saved.ok()).toBe(true);
  await second.close();
  await page.getByLabel("Votre demande juridique").fill("Demande fictive");
  const pending = page.waitForResponse("**/api/chat/preview");
  await page
    .getByRole("button", { name: "Envoyer la demande", exact: true })
    .click();
  expect((await pending).status()).toBe(409);
  await expect(
    page.getByText(/Actualisez cet onglet et vérifiez le modèle choisi/),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
