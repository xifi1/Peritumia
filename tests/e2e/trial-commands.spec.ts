import { test, expect } from "@playwright/test";
import { register } from "./fixtures";
const headers = { "x-peritumia-client": "local" };

test("Cabinet fictif · reprise, commandes du dossier, filtres et clavier sur mobile", async ({
  page,
  context,
  request,
}) => {
  const { identity, email, password } = await register(
    context.request,
    {},
    true,
  );
  const post = (path: string, data: unknown) =>
    context.request.post("/api/account/" + path, { headers, data });
  expect(
    (
      await post("teams/trial", {
        workspaceId: identity.workspace.id,
        confirmed: false,
      })
    ).status(),
  ).toBe(400);
  const forbidden: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/(chat|search)$/.test(r.url())) forbidden.push(r.url());
  });
  await page.goto("/app");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const ready = page.waitForResponse((r) =>
    r.url().endsWith("/api/account/teams/trial"),
  );
  await button("Essayer avec des dossiers fictifs").click();
  const response = await ready;
  expect(response.ok(), await response.text()).toBe(true);
  const trial = await response.json();
  expect(trial.trialWorkspaceId).toBe(trial.workspace.id);
  await expect(
    page.getByRole("region", { name: "Parcours d’essai" }),
  ).toBeVisible();
  await button("Vérifier la date de livraison").click();
  await expect(
    page.getByRole("heading", {
      name: "Atelier des Brumes c. Mobilier Solance",
      exact: true,
    }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Recherche dans l’espace" });
  const input = dialog.getByLabel("Texte à retrouver");
  await expect(input).toBeFocused();
  await input.fill(">jugement");
  await expect(
    dialog.getByRole("option", { name: /Exécution des décisions/ }),
  ).toBeVisible();
  await input.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: /Exécution des décisions/ }).first(),
  ).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await button("Recherche dans tout l’espace").click();
  await input.fill(">");
  await input.press("ArrowDown");
  await expect(dialog.locator("[aria-selected=true]")).toContainText("Pièces");
  expect(
    await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await input.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button("Recherche dans tout l’espace")).toBeFocused();
  await page.keyboard.press("Meta+k");
  await input.fill(">facturation");
  await input.press("Enter");
  await expect(button("Facturation")).toHaveAttribute("aria-current", "page");
  await button("Fiches clients").click();
  await expect(button("Fiches clients")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.keyboard.press("Control+k");
  await input.fill(">facturation");
  await input.press("Enter");
  await expect(button("Facturation")).toHaveAttribute("aria-current", "page");
  expect(forbidden).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 940 });
  await button("Assistant juridique").click();
  const prompt = page.getByLabel("Votre demande juridique");
  await prompt.fill("Préparation fictive sans transmission");
  await expect(prompt).toHaveAccessibleDescription(/Envoi à l’IA désactivé/);
  await expect(button("Envoyer la demande")).toBeDisabled();
  await expect(page.getByLabel("Fournisseur IA")).toHaveCount(0);
  await prompt.press("Enter");
  await expect(prompt).toHaveValue("Préparation fictive sans transmission");
  await expect(button("Configurer l’IA pour envoyer")).toHaveCount(0);
  await button("Mon compte").click();
  await page.getByLabel("Espace actif").selectOption(identity.workspace.id);
  await expect(button("Reprendre l’essai")).toBeVisible();
  const state = await (
    await context.request.get("/api/state", { headers })
  ).json();
  expect(state.matters).toHaveLength(0);
  await button("Reprendre l’essai").click();
  await expect(
    page.getByRole("region", { name: "Parcours d’essai" }),
  ).toBeVisible();
  const restored = await (
    await context.request.get("/api/state", { headers })
  ).json();
  expect(restored.matters).toHaveLength(2);
  expect(restored.pieces).toHaveLength(5);
  expect(
    (
      await post("teams/trial", {
        workspaceId: identity.workspace.id,
        confirmed: true,
      })
    ).status(),
  ).toBe(409);
  const login = await request.post("/api/auth/login", {
    headers,
    data: { email, password },
  });
  expect(login.ok()).toBe(true);
  expect((await login.json()).workspace.id).toBe(identity.workspace.id);
});

test("Essai partagé · lecteur identifié, révocation après recherche et effacement limité à l’essai", async ({
  page,
  context,
  request,
}) => {
  const { identity: owner } = await register(request);
  const { identity: reader, email } = await register(context.request);
  const start = await request.post("/api/account/teams/trial", {
    headers,
    data: { workspaceId: owner.workspace.id, confirmed: true },
  });
  expect(start.ok(), await start.text()).toBe(true);
  const { workspace } = await start.json();
  expect(workspace.isTrial).toBe(true);
  const invite = await request.post("/api/account/invitations", {
    headers,
    data: { email, role: "reader" },
  });
  const { token, sent } = await invite.json();
  expect(sent).toBe(false);
  const accepted = await context.request.post(
    "/api/account/invitations/accept",
    { headers, data: { token } },
  );
  const member = await accepted.json();
  expect(member.workspace.isTrial).toBe(true);
  expect(member.trialWorkspaceId).toBeUndefined();
  const data = { workspaceId: workspace.id, confirmation: "EFFACER" };
  const path = "/api/account/teams/trial";
  expect((await context.request.delete(path, { headers, data })).status()).toBe(
    403,
  );
  expect(
    (
      await request.delete(path, {
        headers,
        data: { ...data, confirmation: "" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.delete(path, {
        headers,
        data: { ...data, workspaceId: owner.workspace.id },
      })
    ).status(),
  ).toBe(403);
  for (const blocked of ["keys", "chat", "connections/device"]) {
    expect(
      (await request.post("/api/" + blocked, { headers, data: {} })).status(),
    ).toBe(403);
  }
  await page.goto("/app");
  await expect(
    page.getByRole("region", { name: "Parcours d’essai" }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  const modal = page.getByRole("dialog", { name: "Recherche dans l’espace" });
  await modal.getByLabel("Texte à retrouver").fill("Bon du transporteur");
  const hit = modal
    .locator(".search-results button")
    .filter({ hasText: "Bon du transporteur.txt" })
    .first();
  await expect(hit).toBeVisible();
  const revoke = await request.delete(
    "/api/account/members/" + reader.user.id,
    { headers },
  );
  expect(revoke.ok(), await revoke.text()).toBe(true);
  const denied = page.waitForResponse(
    (r) => r.url().endsWith("/api/state") && r.status() === 401,
  );
  await hit.click();
  await denied;
  await expect(modal).toHaveCount(0);
  expect(
    (
      await context.request.post("/api/search", {
        headers,
        data: { query: "livraison" },
      })
    ).status(),
  ).toBe(401);
  const erased = await request.delete(path, { headers, data });
  expect(erased.ok(), await erased.text()).toBe(true);
  const updated = await erased.json();
  expect(updated.workspace.id).toBe(owner.workspace.id);
  expect(updated.trialWorkspaceId).toBeUndefined();
  expect(updated.workspaces).toHaveLength(1);
});

test("Note renommée · copie rédigée séparément et contrôle de la version", async ({
  page,
  context,
}) => {
  const { identity } = await register(context.request);
  const post = async (path: string, data: unknown) => {
    const response = await context.request.post("/api/" + path, {
      headers,
      data,
    });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  await post("account/teams/trial", {
    workspaceId: identity.workspace.id,
    confirmed: true,
  });
  const state = await (
    await context.request.get("/api/state", { headers })
  ).json();
  const draft = await post("drafts", {
    internalOnly: true,
    title: "Note interne · Impact",
    html: "<h1>Secret fictif</h1>",
    matterId: state.matters[0].id,
  });
  const renamed = await post("drafts", {
    id: draft.id,
    title: "Projet renommé",
    html: draft.html,
    matterId: draft.matterId,
  });
  expect(renamed.internalOnly).toBe(true);
  await page.goto("/app");
  await expect(
    page.getByRole("region", { name: "Parcours d’essai" }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByLabel("Texte à retrouver").fill("Projet renommé");
  await page
    .locator(".search-results button")
    .filter({ hasText: "Projet renommé" })
    .first()
    .click();
  await page.getByRole("button", { name: "Préparer une copie relue" }).click();
  const modal = page.getByRole("dialog", { name: "Préparer une copie relue" });
  await modal.getByLabel("Destinataire prévu").fill("Le client");
  await modal.getByLabel("Titre du nouveau projet").fill("Lettre revue");
  await modal
    .getByLabel("Texte à communiquer")
    .fill("Votre demande sera examinée.");
  await modal.getByRole("checkbox").check();
  const created = page.waitForResponse((r) =>
    r.url().endsWith("/reviewed-copy"),
  );
  await modal.getByRole("button", { name: "Créer le projet relu" }).click();
  const response = await created;
  expect(response.status(), await response.text()).toBe(201);
  const copy = await response.json();
  expect(copy.html).not.toContain("Secret");
  expect(copy.internalOnly).toBeFalsy();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText("Note interne · diffusion bloquée")).toHaveCount(
    0,
  );
});
