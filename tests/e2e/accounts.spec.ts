import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { mockOpenlegi } from "../helpers/mock-openlegi";
const headers = { "x-peritumia-client": "local" };
test("Comptes : inscription, cabinet, invitation, accès partagés, lecteur et reconnexion", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(15000);
  const suffix = randomUUID(),
    email = `admin-${suffix}@example.test`,
    memberEmail = `member-${suffix}@example.test`,
    password = "browser-account-test-123";
  const mock = await mockOpenlegi();
  mock.labels.set("cabinet-browser-test", "Cabinet navigateur");
  const context = await browser.newContext({
    baseURL: "http://127.0.0.1:5175",
    viewport: { width: 390, height: 844 },
  });
  const member = await context.newPage();
  member.setDefaultTimeout(15000);
  // Keep the onboarding save in flight long enough to expose navigation races
  // even on a fast local machine. This delays the response, not the UI actions.
  await member.route("**/api/account/onboarding", async (route) => {
    if (
      route.request().method() === "POST" &&
      route.request().postDataJSON()?.status === "deferred"
    ) {
      const response = await route.fetch();
      await delay(1000);
      await route.fulfill({ response });
    } else await route.continue();
  });
  try {
    await page.goto("/app");
    await expect(
      page.getByRole("heading", { name: "Bienvenue" }),
    ).toBeVisible();
    await page.getByLabel("Adresse e-mail").fill(email);
    await page.getByLabel("Mot de passe", { exact: true }).fill("essai local");
    await page
      .getByRole("button", { name: "Créer un compte", exact: true })
      .click();
    await expect(page.getByLabel("Nom complet")).toBeFocused();
    await expect(page.getByLabel("Adresse e-mail")).toHaveValue(email);
    await expect(page.getByLabel("Mot de passe", { exact: true })).toHaveValue(
      "",
    );
    await page.getByLabel("Nom complet").fill("Camille Admin");
    await page.getByLabel("Adresse e-mail").fill(email);
    await page.getByLabel("Mot de passe", { exact: true }).fill(password);
    await page.getByLabel("Type de compte").selectOption("team");
    await page.setViewportSize({ width: 320, height: 700 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page
      .getByLabel("Nom du cabinet", { exact: true })
      .fill("Cabinet de test");
    await page.getByRole("button", { name: "Créer mon compte" }).click();
    await page.getByRole("button", { name: "Reprendre plus tard" }).click();
    await expect(
      page.getByRole("heading", { name: "Votre espace de travail" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Paramètres", exact: true }).click();
    await page
      .getByLabel("Clé API", { exact: true })
      .fill("cabinet-browser-fake-key");
    await page.getByRole("button", { name: "Enregistrer la clé" }).click();
    await expect(
      page.getByRole("button", { name: "Retirer la clé" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Données & Openlegi", exact: true })
      .click();
    await page.getByLabel("URL du serveur MCP").fill(mock.url);
    await page
      .getByLabel("Token Openlegi", { exact: false })
      .fill("cabinet-browser-test");
    await page.getByRole("button", { name: "Tester et enregistrer" }).click();
    await expect(
      page.getByText("Connexion établie", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Compte & équipe", exact: true })
      .click();
    await page.getByLabel("E-mail du membre").fill(memberEmail);
    await page
      .getByRole("combobox", { name: "Rôle", exact: true })
      .selectOption("reader");
    await page
      .getByRole("button", { name: "Créer le lien d’invitation" })
      .click();
    const invitation = page.getByLabel("Lien d’invitation", { exact: true });
    await expect(invitation).toBeVisible();
    const link = await invitation.inputValue();
    await member.goto(link);
    await expect(
      member.getByText("Invitation à rejoindre", { exact: false }),
    ).toBeVisible();
    await member
      .getByRole("button", { name: "Créer un compte", exact: true })
      .click();
    await member.getByLabel("Nom complet").fill("Alex Lecteur");
    await member.getByLabel("Mot de passe", { exact: true }).fill(password);
    await expect(member.getByLabel("Nom complet")).toHaveValue("Alex Lecteur");
    await expect(
      member.getByLabel("Mot de passe", { exact: true }),
    ).toHaveValue(password);
    await member.getByRole("button", { name: "Créer mon compte" }).click();
    await member.getByRole("button", { name: "Reprendre plus tard" }).click();
    // The read-only banner is also visible during onboarding. Wait for the
    // completed save and return home before opening a menu that onClose closes.
    await expect(
      member.getByRole("heading", { name: "Votre espace de travail" }),
    ).toBeVisible();
    await expect(
      member.getByText("Lecture seule · Vous pouvez consulter", {
        exact: false,
      }),
    ).toBeVisible();
    await expect(member).toHaveURL(/\/app$/);
    await member.getByRole("button", { name: "Ouvrir le menu" }).click();
    await expect(
      member.getByRole("button", { name: "Nouvelle recherche", exact: true }),
    ).toBeDisabled();
    await member
      .getByRole("button", { name: "Paramètres", exact: true })
      .click();
    await expect(
      member.getByText("Les accès sont gérés par l’administrateur du cabinet."),
    ).toBeVisible();
    await expect(member.getByLabel("Clé API", { exact: true })).toHaveCount(0);
    await expect(
      member.getByRole("button", { name: "Tester et lister les modèles" }),
    ).toBeEnabled();
    await member.getByRole("button", { name: "Données & Openlegi" }).click();
    await expect(
      member.getByRole("heading", { name: "Connexion Openlegi du cabinet" }),
    ).toBeVisible();
    await expect(member.getByLabel("URL du serveur MCP")).toHaveCount(0);
    await member.route("**/api/legi/status", (route) =>
      route.fulfill({ json: { ready: false } }),
    );
    const searches: string[] = [];
    member.on("request", (request) => {
      if (request.url().endsWith("/api/openlegi/search"))
        searches.push(request.postDataJSON().query);
    });
    await member.getByRole("button", { name: "Ouvrir le menu" }).click();
    await member
      .getByRole("button", { name: "Sources juridiques", exact: true })
      .click();
    const help = member.locator(".legi-import-help");
    await expect(help).toContainText("Openlegi reçoit vos termes");
    await expect(help).not.toContainText("npm run");
    await help
      .getByRole("button", { name: "Ouvrir la recherche Openlegi" })
      .click();
    await member.getByLabel("Recherche Openlegi").fill("contrat");
    expect(searches).toEqual([]);
    await member
      .getByRole("button", { name: "Rechercher", exact: true })
      .click();
    await expect(member.locator(".source-results")).toContainText(
      "Cabinet navigateur",
    );
    expect(searches).toEqual(["contrat"]);
    await member.getByRole("button", { name: "Ouvrir le menu" }).click();
    await member
      .getByRole("button", { name: "Paramètres", exact: true })
      .click();
    await member.getByRole("button", { name: "Compte & équipe" }).click();
    await expect(
      member.getByRole("region", {
        name: "Notice de confidentialité des dépôts",
      }),
    ).toHaveCount(0);
    for (const width of [390, 320]) {
      await member.setViewportSize({ width, height: 844 });
      expect(
        await member.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    await expect
      .poll(() =>
        member
          .locator(".sidebar")
          .evaluate((el) => el.getBoundingClientRect().right),
      )
      .toBeLessThanOrEqual(0);
    await member.screenshot({
      animations: "disabled",
      path: "test-results/account-member-mobile.png",
      fullPage: true,
    });
    const personal = await member
      .getByLabel("Espace actif")
      .locator("option")
      .allTextContents();
    expect(personal.some((s) => s.startsWith("Espace personnel"))).toBe(true);
    const who = await (
      await context.request.get("/api/auth/me", { headers })
    ).json();
    await member
      .getByLabel("Espace actif")
      .selectOption(
        who.workspaces.find((w: any) => w.kind === "individual").id,
      );
    await member.getByRole("button", { name: "Ouvrir le menu" }).click();
    await member
      .getByRole("button", { name: "Paramètres", exact: true })
      .click();
    await expect(member.getByLabel("Clé API", { exact: true })).toBeVisible();
    await expect(
      member.getByRole("button", { name: "Tester et lister les modèles" }),
    ).toBeDisabled();
    await member.getByRole("button", { name: "Compte & équipe" }).click();
    await member.getByRole("button", { name: "Se déconnecter" }).click();
    await expect(
      member.getByRole("heading", { name: "Bienvenue" }),
    ).toBeVisible();
    await member.getByLabel("Adresse e-mail").fill(memberEmail);
    await member.getByLabel("Mot de passe", { exact: true }).fill(password);
    await member
      .getByRole("button", { name: "Se connecter", exact: true })
      .click();
    await expect(
      member.getByText("Lecture seule · Vous pouvez consulter", {
        exact: false,
      }),
    ).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: "Mon compte", exact: true }).click();
    await expect(page.getByText(memberEmail, { exact: true })).toBeVisible();
    await expect(page.getByLabel("Rôle de Alex Lecteur")).toHaveValue("reader");
    await page.mouse.move(1100, 30);
    const sidebarWidth = async () => (await page.locator(".sidebar").boundingBox())!.width;
    await expect.poll(sidebarWidth).toBe(238);
    await page.screenshot({
      animations: "disabled",
      path: "test-results/account-admin-desktop.png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "Réduire le menu" }).click();
    await expect.poll(sidebarWidth).toBe(64);
    const remove = page
      .locator(".account-member")
      .filter({ hasText: memberEmail })
      .getByRole("button", { name: "Retirer", exact: true });
    const preview = page.waitForEvent("dialog");
    const action = remove.click();
    const dialog = await preview;
    const message = dialog.message();
    await dialog.dismiss();
    await action;
    expect(message).toContain("Retirer Alex Lecteur du cabinet");
    expect(message).toContain("Liens clients");
    expect(message).toContain("Abonnements à l’agenda");
    await expect(remove).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await remove.click();
    await expect(remove).toHaveCount(0);
    expect(
      (await context.request.get("/api/state", { headers })).status(),
    ).toBe(401);
  } finally {
    await context.close();
    await mock.close();
  }
});
