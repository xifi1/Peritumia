import { test, expect } from "@playwright/test";
import { register } from "./fixtures";
import { mockOpenlegi } from "../helpers/mock-openlegi";
import mammoth from "mammoth";
const headers = { "x-peritumia-client": "local" };

test("Premiers pas : reprise persistante, mobile et premier document sans IA", async ({
  page,
  context,
}) => {
  await register(context.request, {}, true);
  let calls = 0;
  await page.route("**/api/chat", async (route) => {
    calls++;
    await route.abort();
  });
  await page.goto("/app");
  await expect(
    page.getByRole("heading", { name: "Vos premiers pas" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirmer mon espace" }).click();
  await expect(
    page.getByRole("heading", { name: "Votre IA", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reprendre plus tard" }).click();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Votre espace de travail" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Reprendre la configuration" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Votre IA", exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Continuer", exact: true }).click();
  await expect(page.getByLabel("URL du serveur MCP")).toBeVisible();
  await page.getByRole("button", { name: "Continuer", exact: true }).click();
  await page.route("**/api/office/status", (route) =>
    route.fulfill({ json: { configured: false, ready: false } }),
  );
  await page.getByRole("button", { name: "Vérifier Euro-Office" }).click();
  await expect(
    page.getByText("Euro-Office n’est pas configuré sur cette installation."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continuer", exact: true }).click();
  await expect(
    page.getByText("Une connexion IA est nécessaire pour envoyer votre demande.", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Titre du premier document")
    .fill("Premier essai sans IA");
  await page.screenshot({
    path: "test-results/onboarding-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Créer et ouvrir mon document" })
    .click();
  await expect(page.getByLabel("Titre du document")).toHaveValue(
    "Premier essai sans IA",
  );
  const state = await (
    await context.request.get("/api/state", { headers })
  ).json();
  expect(state.drafts).toHaveLength(1);
  expect(state.drafts[0].html).toContain("Trame sans génération IA");
  expect(state.drafts[0].matterId).toBe("");
  expect(
    (
      await (
        await context.request.get("/api/account/onboarding", { headers })
      ).json()
    ).status,
  ).toBe("completed");
  expect(calls).toBe(0);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Votre espace de travail" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "Paramètres", exact: true }).click();
  await page
    .getByRole("button", { name: "Assistant de configuration", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Premier document", exact: true }),
  ).toBeVisible();
});

test("Premiers pas cabinet : accès partagés, vérifications et lecteur", async ({
  page,
  context,
  browser,
}) => {
  const account = await register(context.request, {}, true);
  const mock = await mockOpenlegi();
  mock.labels.set("onboarding-test-token", "Cabinet accueil");
  let models = 0;
  await page.route("**/api/models", (route) => {
    models++;
    if (models === 1)
      return route.fulfill({
        status: 400,
        json: { error: "Connexion de test indisponible. Réessayez." },
      });
    return route.fulfill({
      json: { models: [{ id: "test-text-model", name: "Modèle de test" }] },
    });
  });
  await page.route("**/api/chat", (route) => route.abort());
  try {
    await page.goto("/app");
    await page.getByRole("radio", { name: /Cabinet \/ équipe/ }).check();
    await page
      .getByLabel("Nom du cabinet", { exact: true })
      .fill("Cabinet accueil");
    await page.getByRole("button", { name: "Confirmer mon espace" }).click();
    await expect(
      page.getByRole("heading", { name: "Votre IA", exact: true }),
    ).toBeVisible();
    const who = await (
      await context.request.get("/api/auth/me", { headers })
    ).json();
    expect(who.workspace.kind).toBe("team");
    await page
      .getByLabel("Clé API", { exact: true })
      .fill("onboarding-fake-key");
    await page.getByRole("button", { name: "Enregistrer la clé" }).click();
    await expect(
      page.getByRole("button", { name: "Tester et lister les modèles" }),
    ).toBeEnabled();
    await page
      .getByRole("button", { name: "Tester et lister les modèles" })
      .click();
    await expect(page.getByRole("alert")).toContainText(
      "Connexion de test indisponible",
    );
    await page
      .getByRole("button", { name: "Tester et lister les modèles" })
      .click();
    await expect(
      page.getByText(
        "Connexion validée. Choisissez un modèle de texte dans la liste.",
      ),
    ).toBeVisible();
    await page.getByLabel("Modèle de texte").fill("test-text-model");
    expect(models).toBe(2);
    const connection = await (
      await context.request.get("/api/status", { headers })
    ).json();
    expect(connection.keys.openai).toEqual({ personal: false, team: true });
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await page.getByLabel("URL du serveur MCP").fill(mock.url);
    await page
      .getByLabel("Token Openlegi", { exact: false })
      .fill("onboarding-test-token");
    await page.getByRole("button", { name: "Tester et enregistrer" }).click();
    await expect(
      page.getByText("Connexion établie", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await page.route("**/api/office/status", (route) =>
      route.fulfill({ json: { configured: true, ready: true } }),
    );
    await page.getByRole("button", { name: "Vérifier Euro-Office" }).click();
    await expect(
      page.getByText("Euro-Office répond au contrôle du serveur."),
    ).toBeVisible();
    await page.screenshot({
      path: "test-results/onboarding-office.png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await expect(
      page.getByText("IA sélectionnée · OpenAI · test-text-model", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Terminer sans créer de document" })
      .click();

    const email = `reader-${Date.now()}@example.test`;
    const invitation = await (
      await context.request.post("/api/account/invitations", {
        headers,
        data: { email, role: "reader" },
      })
    ).json();
    const memberContext = await browser.newContext({
      baseURL: "http://127.0.0.1:5175",
    });
    try {
      await register(
        memberContext.request,
        { email, invitation: invitation.token },
        true,
      );
      const member = await memberContext.newPage();
      await member.goto("/app");
      await member
        .getByRole("button", { name: "2 Votre IA", exact: true })
        .click();
      await expect(member.getByLabel("Clé API", { exact: true })).toHaveCount(
        0,
      );
      await expect(
        member.getByText(
          "Les accès sont gérés par l’administrateur du cabinet.",
        ),
      ).toBeVisible();
      await member
        .getByRole("button", { name: "3 Openlegi", exact: true })
        .click();
      await expect(member.getByLabel("URL du serveur MCP")).toHaveCount(0);
      await member
        .getByRole("button", { name: "5 Premier document", exact: true })
        .click();
      await expect(
        member.getByRole("button", { name: "Créer et ouvrir mon document" }),
      ).toHaveCount(0);
      await member.getByRole("button", { name: "Terminer la visite" }).click();
    } finally {
      await memberContext.close();
    }
    const personal = account.identity.workspace.id;
    await context.request.post("/api/account/workspace", {
      headers,
      data: { workspaceId: personal },
    });
    expect(
      (await (await context.request.get("/api/status", { headers })).json())
        .keys.openai.personal,
    ).toBe(false);
    expect(
      (
        await (
          await context.request.get("/api/account/onboarding", { headers })
        ).json()
      ).step,
    ).toBe(0);
  } finally {
    await mock.close();
  }
});

test("Premier document : contrôle et export depuis Euro-Office réel", async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  await register(context.request, {}, true);
  const office = await (
    await context.request.get("/api/office/status", { headers })
  ).json();
  test.skip(
    !office.ready,
    "Euro-Office local doit être démarré pour ce contrôle réel.",
  );
  await page.goto("/app");
  await page
    .getByRole("button", { name: "4 Euro-Office", exact: true })
    .click();
  await page.getByRole("button", { name: "Vérifier Euro-Office" }).click();
  await expect(
    page.getByText("Euro-Office répond au contrôle du serveur."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continuer", exact: true }).click();
  await page
    .getByRole("button", { name: "Créer et ouvrir mon document" })
    .click();
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({ timeout: 60000 });
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Exporter en Word", exact: true })
    .click();
  const docx = await download;
  const text = (await mammoth.extractRawText({ path: (await docx.path())! }))
    .value;
  expect(text).toContain("Trame sans génération IA");
  expect(text).toContain("[À COMPLÉTER]");
});

test("OpenAI : choix du forfait personnel, envoi, déconnexion et reprise de la clé API", async ({
  page,
  context,
}) => {
  await register(context.request);
  const accountId = "81d12678-60b2-4c97-83a3-4f2dc77d68d6";
  let connected = false;
  let pending = false;
  let firstAttempt = true;
  const billing: string[] = [];
  const status = () => ({
    available: true,
    connected,
    pending,
    registered: connected,
    ...(connected && {
      email: "avocat@example.test",
      accountId,
    }),
  });
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      json: { ...(await response.json()), openaiOAuth: status() },
    });
  });
  await context.route("https://auth.openai.com/**", (route) => {
    if (firstAttempt) {
      const request = new URL(route.request().url());
      const callback = new URL(request.searchParams.get("redirect_uri")!);
      expect(callback.hostname).toBe("127.0.0.1");
      expect(callback.pathname).toBe("/auth/callback");
      callback.search = new URLSearchParams({
        state: request.searchParams.get("state")!,
        error: "access_denied",
      }).toString();
      return route.fulfill({
        contentType: "text/html",
        body: `<a href="${callback.href}">Refuser</a>`,
      });
    }
    return route.fulfill({
      contentType: "text/html",
      body: "<title>Autorisation simulée</title>",
    });
  });
  await page.route("**/api/openai/oauth/start", (route) => {
    if (firstAttempt) return route.continue();
    pending = true;
    return route.fulfill({
      json: {
        url: "https://auth.openai.com/api/accounts/authorize?state=fictif",
      },
    });
  });
  await page.route("**/api/openai/oauth", (route) => {
    if (firstAttempt) return route.continue();
    if (route.request().method() === "DELETE") {
      pending = connected = false;
      return route.fulfill({ json: { revoked: true } });
    }
    pending = false;
    connected = true;
    return route.fulfill({ json: status() });
  });
  await page.route("**/api/models", (route) => {
    const request = route.request().postDataJSON();
    const mode = request.openaiAuthMode;
    expect(request.openaiAccountId).toBe(
      mode === "oauth" ? accountId : undefined,
    );
    billing.push("models-" + mode);
    return route.fulfill({
      json: { models: [{ id: mode + "-model", name: mode + "-model" }] },
    });
  });
  await page.route("**/api/chat/preview", (route) => {
    expect(route.request().postDataJSON().openaiAccountId).toBe(accountId);
    billing.push("preview-" + route.request().postDataJSON().openaiAuthMode);
    return route.fulfill({
      json: {
        hasTools: false,
        digest: "fictif",
        blocks: [
          {
            id: "question",
            label: "Question",
            role: "user",
            text: "Demande fictive",
          },
        ],
      },
    });
  });
  await page.route("**/api/chat", (route) => {
    expect(route.request().postDataJSON().openaiAccountId).toBe(accountId);
    billing.push("chat-" + route.request().postDataJSON().openaiAuthMode);
    return route.fulfill({
      contentType: "application/x-ndjson",
      body:
        JSON.stringify({
          type: "error",
          error: "Une limite d’usage ChatGPT est atteinte.",
        }) + "\n",
    });
  });

  await page.goto("/app");
  const settings = page.getByRole("button", {
    name: "Paramètres",
    exact: true,
  });
  await settings.click();
  const apiMethod = page.getByRole("radio", { name: /Clé API OpenAI/ });
  const planMethod = page.getByRole("radio", { name: /Forfait ChatGPT/ });
  const models = page.getByRole("button", {
    name: "Tester et lister les modèles",
  });
  const model = page.getByLabel("Modèle de texte");
  expect(await apiMethod.isChecked()).toBe(true);
  await page
    .getByLabel("Clé API", { exact: true })
    .fill("cle-de-test-sans-valeur");
  await page.getByRole("button", { name: "Enregistrer la clé" }).click();
  await models.click();
  await model.fill("apiKey-model");
  await planMethod.check();
  await expect(model).toHaveValue("");
  await expect(models).toBeDisabled();
  await expect(page.getByLabel("Clé API", { exact: true })).toHaveCount(0);

  const signIn = page.getByRole("button", { name: "Continuer avec ChatGPT" });
  const popup = context.waitForEvent("page");
  await signIn.click();
  const authorizationPage = await popup;
  await authorizationPage.getByRole("link", { name: "Refuser" }).click();
  await expect(
    authorizationPage.getByText(/la connexion a été refusée/i),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toContainText(
    /connexion a été refusée/i,
  );
  firstAttempt = false;
  await signIn.click();
  await page.getByRole("button", { name: "Compris" }).click();
  await expect(
    page.getByText("avocat@example.test", { exact: false }),
  ).toBeVisible();
  await models.click();
  await model.fill("oauth-model");
  await page.reload();
  await expect(page.getByText("Forfait ChatGPT utilisé")).toBeVisible();
  await page.getByLabel("Votre demande juridique").fill("Demande fictive");
  await page.getByRole("button", { name: "Envoyer la demande" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "OpenAI · Forfait ChatGPT · oauth-model",
  );
  await page.getByRole("button", { name: "Confirmer l’envoi" }).click();
  await expect(
    page
      .getByRole("alert")
      .getByRole("link", { name: "Gérer mon utilisation ChatGPT" }),
  ).toHaveAttribute("href", "https://chatgpt.com/settings/usage");
  expect(billing).toEqual([
    "models-apiKey",
    "models-oauth",
    "preview-oauth",
    "chat-oauth",
  ]);

  await settings.click();
  await expect(planMethod).toBeChecked();
  await page
    .getByRole("button", { name: "Déconnecter mon compte ChatGPT" })
    .click();
  await expect(signIn).toBeVisible();
  await expect(models).toBeDisabled();
  await expect(model).toHaveValue("");
  await apiMethod.check();
  await expect(models).toBeEnabled();
  await expect(model).toHaveValue("apiKey-model");
});
