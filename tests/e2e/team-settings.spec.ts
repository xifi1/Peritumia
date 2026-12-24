import { cabinetTest as test, expect, type Page } from "./fixtures";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function openTeam(page: Page) {
  await page.goto("/app");
  await button(page, "Mon compte").click();
  await expect(
    page.getByRole("heading", { name: "Inviter un membre" }),
  ).toBeVisible();
  const email = page.getByLabel("E-mail du membre");
  const role = page.getByRole("combobox", { name: "Rôle", exact: true });
  const invite = button(page, "Créer le lien d’invitation");
  return { email, role, invite };
}

test("Invitation · reprendre le rôle choisi, puis repartir sans privilège hérité", async ({
  page,
}) => {
  const { email, role, invite } = await openTeam(page);
  const address = "lecteur@example.test";
  await email.fill(address);
  await role.selectOption("reader");
  await expect(
    page
      .locator(".account-settings .input-draft")
      .filter({ hasText: "Brouillon enregistré" }),
  ).toBeVisible();
  await button(page, "Données & Openlegi").click();
  await button(page, "Compte & équipe").click();
  await expect(email).toHaveValue(address);
  await expect(role).toHaveValue("reader");
  await page.setViewportSize({ width: 320, height: 800 });
  await role.selectOption("admin");
  await invite.press("Enter");
  const link = page.getByLabel("Lien d’invitation", { exact: true });
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport();
  await expect(email).toHaveValue("");
  await expect(role).toHaveValue("editor");
  const row = page.locator(".account-member").filter({ hasText: address });
  await expect(row).toContainText("Administrateur");
  await email.fill("autre@example.test");
  await expect(link).toHaveCount(0);
  await row
    .getByRole("button", { name: "Révoquer l’invitation" })
    .press("Enter");
  await expect(row).toHaveCount(0);
  await expect(page.getByText("Invitation révoquée.")).toBeFocused();
  await expect(email).toHaveValue("autre@example.test");
});

test("Invitation · le mode de livraison doit être connu avant toute soumission", async ({
  page,
}) => {
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/account/members", async (route) => {
    await delayed;
    await route.fulfill({
      json: { mailEnabled: true, members: [], invitations: [] },
    });
  });
  try {
    const { invite } = await openTeam(page);
    await expect(invite).toHaveCount(0);
    await expect(button(page, "Envoyer l’invitation par e-mail")).toHaveCount(
      0,
    );
  } finally {
    release();
  }
  await expect(button(page, "Envoyer l’invitation par e-mail")).toBeEnabled();
});

test("Invitation · conserver la saisie lors d’un conflit et bloquer l’envoi", async ({
  page,
}) => {
  let sent = 0;
  await page.route("**/api/account/invitations", async (route) => {
    sent++;
    await route.fulfill({ json: { sent: true } });
  });
  await page.route("**/api/input-drafts", async (route) => {
    if (
      route.request().method() === "POST" &&
      route.request().postDataJSON().key === "account-invitation"
    )
      return route.fulfill({
        status: 409,
        json: { error: "Brouillon modifié." },
      });
    await route.continue();
  });
  const { email, role, invite } = await openTeam(page);
  await email.fill("conflit@example.test");
  await role.selectOption("reader");
  await expect(
    page.getByText(/Brouillon modifié dans un autre onglet/),
  ).toBeVisible();
  await invite.press("Enter");
  await expect(
    page.getByRole("alert").filter({ hasText: /avant de créer ou d’envoyer/ }),
  ).toBeFocused();
  expect(sent).toBe(0);
  await expect(email).toHaveValue("conflit@example.test");
  await expect(role).toHaveValue("reader");
});

test("Compte · le clavier suit la confirmation d’identité et son annulation", async ({
  page,
}) => {
  await page.route("**/api/account/invitations", (route) =>
    route.fulfill({ status: 428, json: { code: "REAUTH_REQUIRED" } }),
  );
  const { email, invite } = await openTeam(page);
  await email.fill("verification@example.test");
  await page.setViewportSize({ width: 320, height: 800 });
  await invite.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Confirmer mon identité" });
  await expect(dialog.getByLabel("Mot de passe actuel")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Confirmation annulée/)).toBeFocused();
  await expect(email).toHaveValue("verification@example.test");
});

test("Accès · le clavier suit l’actualisation, son échec et la reprise", async ({
  page,
}) => {
  await page.goto("/app");
  await button(page, "Paramètres").click();
  await button(page, "Sécurité").click();
  await button(page, "Accès et appareils").click();
  const refresh = button(page, "Actualiser les sessions");
  await expect(refresh).toBeEnabled();
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const read = page.waitForResponse("**/api/account/security");
    await refresh.press("Enter");
    await read;
    await expect(refresh).toBeEnabled();
    await expect(refresh).toBeFocused();
    await expect(refresh).toBeInViewport();
  }
  await page.route(
    "**/api/account/security",
    (route) =>
      route.fulfill({
        status: 503,
        json: { error: "Accès temporairement indisponibles." },
      }),
    { times: 1 },
  );
  await refresh.press("Enter");
  const error = page.getByText("Accès temporairement indisponibles.");
  await expect(error).toBeFocused();
  await expect(error).toBeInViewport();
  await refresh.press("Enter");
  await expect(error).toBeHidden();
  await expect(refresh).toBeFocused();
});

test("Accès · ouvrir puis annuler l’ajout d’une clé sans solliciter l’appareil", async ({
  page,
  practitioner,
  baseURL,
}) => {
  // The key form requires a hostname. Only sign in to the local test server.
  const url = new URL("/app", baseURL);
  expect(url.hostname).toMatch(/^(?:127\.0\.0\.1|localhost)$/);
  url.hostname = "localhost";
  const response = await page.request.post(
    new URL("/api/auth/login", url).href,
    {
      headers: { "x-peritumia-client": "local" },
      data: practitioner,
    },
  );
  expect(response.ok()).toBeTruthy();
  let started = 0;
  await page.route("**/api/account/keys/**", (route) => {
    started++;
    return route.abort();
  });
  await page.goto(url.href);
  await button(page, "Paramètres").click();
  await button(page, "Sécurité").click();
  await button(page, "Accès et appareils").click();
  const keys = page.getByRole("region", { name: "Mes clés d’accès" });
  const add = button(page, "Ajouter une clé d’accès");
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await add.press("Enter");
    const name = keys.getByLabel("Nom de la clé");
    await expect(name).toBeFocused();
    await expect(name).toBeInViewport();
    await expect(name).toHaveValue("");
    await name.fill("Clé fictive");
    await keys.getByRole("button", { name: "Annuler" }).press("Enter");
    await expect(add).toBeFocused();
    await expect(add).toBeInViewport();
    expect(
      await keys.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
  expect(started).toBe(0);
});

test("Compte · les membres restent consultables après reprise et sur petit écran", async ({
  page,
}) => {
  let outage = true;
  const address = "membre-" + "a".repeat(54) + "@example.test";
  await page.route("**/api/account/members", (route) =>
    outage
      ? route.fulfill({
          status: 503,
          json: { error: "Membres indisponibles." },
        })
      : route.fulfill({
          json: {
            mailEnabled: false,
            members: [
              {
                id: "fictif",
                name: "N".repeat(90),
                email: address,
                role: "reader",
              },
            ],
            invitations: [],
          },
        }),
  );
  const { invite } = await openTeam(page);
  const retry = button(page, "Actualiser les membres");
  await expect(page.getByText("Membres indisponibles.")).toBeFocused();
  await expect(invite).toHaveCount(0);
  outage = false;
  await retry.press("Enter");
  await expect(page.getByText("Membres actualisés.")).toBeFocused();
  await expect(invite).toBeEnabled();
  await expect(page.getByText(address)).toBeVisible();
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(() =>
        page
          .locator(".account-settings, .account-member, .account-members")
          .evaluateAll((nodes) =>
            Math.max(...nodes.map((el) => el.scrollWidth - el.clientWidth)),
          ),
      )
      .toBeLessThanOrEqual(1);
  }
});
