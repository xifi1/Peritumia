import { cabinetTest as test, expect, register } from "./fixtures";
import type { StorageStatus } from "../../shared/security";

const headers = { "x-peritumia-client": "local" };
const endpoint = "/api/security/storage";

test("Seul un administrateur de l’espace peut lire l’état du chiffrement", async ({
  page,
  browser,
  baseURL,
}) => {
  const author = page.request;
  const details = await author.get(endpoint, { headers });
  expect(details.status()).toBe(200);
  expect(details.headers()["cache-control"]).toContain("no-store");
  expect(await details.json()).toEqual({
    encrypted: true,
    engine: expect.stringContaining("SQLCipher"),
    profile: "Essai local",
    recoveryId: "",
    initializedAt: expect.any(String),
    rotatedAt: expect.any(String),
    mode: "test",
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Paramètres", exact: true }).click();
  await page.getByRole("button", { name: "Sécurité", exact: true }).click();
  await expect(page.getByText("Environnement de test")).toBeVisible();
  await expect(page.getByText(/pas de kit de secours/)).toBeVisible();
  await expect(page.getByText("Empreinte publique")).toHaveCount(0);

  const member = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  try {
    expect((await member.request.get(endpoint, { headers })).status()).toBe(
      401,
    );
    const email = `securite-${crypto.randomUUID()}@example.test`;
    const invite = await author.post("/api/account/invitations", {
      headers,
      data: { email, role: "reader" },
    });
    expect(invite.ok()).toBe(true);
    const { identity } = await register(member.request, {
      email,
      invitation: (await invite.json()).token,
    });
    expect((await member.request.get(endpoint, { headers })).status()).toBe(
      403,
    );
    const reader = await member.newPage();
    await reader.goto("/app");
    await reader
      .getByRole("button", { name: "Paramètres", exact: true })
      .click();
    const settings = reader.getByRole("group", {
      name: "Rubriques des paramètres",
    });
    await expect(settings).toBeVisible();
    await expect(
      settings.getByRole("button", { name: "Sécurité" }),
    ).toHaveCount(0);
    const promote = await author.patch(
      `/api/account/members/${identity.user.id}`,
      {
        headers,
        data: { role: "editor" },
      },
    );
    expect(promote.ok()).toBe(true);
    expect((await member.request.get(endpoint, { headers })).status()).toBe(
      403,
    );
  } finally {
    await member.close();
  }
});

test("Le guide de récupération ne demande aucun secret et ne modifie pas le serveur", async ({
  page,
}) => {
  const fixture: StorageStatus = {
    encrypted: true,
    engine: "SQLCipher 4.21.0 · AES-256",
    profile: "ML-KEM-1024 + P-384 · AES-256-GCM",
    recoveryId: "abc123".repeat(16),
    initializedAt: "2026-10-12T12:00:00Z",
    rotatedAt: "",
    mode: "automatic",
  };
  const requests: string[] = [];
  let outage = true;
  await page.route("**" + endpoint, async (route) => {
    requests.push(route.request().method());
    if (outage)
      return route.fulfill({ status: 503, json: { error: "indisponible" } });
    return route.fulfill({ json: fixture });
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Paramètres", exact: true }).click();
  await page.getByRole("button", { name: "Sécurité", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Impossible de vérifier le chiffrement",
  );
  outage = false;
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByText("Base de données chiffrée")).toBeVisible();
  await expect(page.getByText("Clé initiale")).toBeVisible();
  await expect(page.getByText(fixture.profile)).toBeVisible();
  await page.setViewportSize({ width: 320, height: 720 });
  await page.getByText("Empreinte publique").click();
  await expect(
    page.getByText(fixture.recoveryId, { exact: true }),
  ).toBeVisible();
  await page.getByText("Comment renouveler la clé", { exact: false }).click();
  await expect(
    page.getByText("./scripts/peritumia.sh rotate-key"),
  ).toBeVisible();
  const noOverflow = () =>
    page.evaluate(() =>
      Array.from(
        document.querySelectorAll("html, main, .security-panel, dialog[open]"),
      ).every((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  expect(await noOverflow()).toBe(true);
  const trigger = page.getByRole("button", {
    name: "Préparer une récupération",
  });
  await trigger.click();
  const dialog = page.getByRole("dialog", {
    name: "Préparer une récupération",
  });
  await expect(dialog.getByText("./scripts/peritumia.sh stop")).toBeVisible();
  await expect(
    dialog.getByText(/recovery-check FICHIER_SECOURS/),
  ).toBeVisible();
  for (const action of ["Suivant", "Retour", "Suivant", "Suivant"]) {
    if (action === "Retour")
      await expect(
        dialog.getByText(/check-backup DOSSIER_SAUVEGARDE FICHIER_SECOURS/),
      ).toBeVisible();
    await expect(
      dialog.locator("input,textarea,[contenteditable]"),
    ).toHaveCount(0);
    expect(await noOverflow()).toBe(true);
    await dialog.getByRole("button", { name: action }).click();
  }
  await expect(
    dialog.getByText(/restore DOSSIER_SAUVEGARDE FICHIER_SECOURS/),
  ).toBeVisible();
  await expect(dialog.getByText("--manual")).toBeVisible();
  expect(await noOverflow()).toBe(true);
  await dialog.getByRole("button", { name: "Fermer le guide" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(new Set(requests)).toEqual(new Set(["GET"]));
});
