import { test, expect } from "@playwright/test";
import { register } from "./fixtures";
import { trialReceipts, verifyReceipt } from "./trial-receipts";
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
  await button("Recherche et commandes").click();
  await input.fill(">");
  await input.press("ArrowDown");
  await expect(dialog.locator("[aria-selected=true]")).toContainText("Pièces");
  expect(
    await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await input.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button("Recherche et commandes")).toBeFocused();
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
  await button("Assistant juridique").click();
  await expect(prompt).toHaveValue("Préparation fictive sans transmission");
  expect(forbidden).toEqual([]);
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

test("Cabinet des Alizés · règlement ventilé, reprise et suppression de l’essai", async ({
  page,
  context,
  request,
}) => {
  const { identity, email, password } = await register(context.request);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const prompt = page.getByLabel("Votre demande juridique");
  await page.goto("/app");
  await prompt.fill("Brouillon de mon espace personnel");
  await button("Mon compte").click();
  await button("Essayer avec des dossiers fictifs").click();
  await expect(
    page.getByRole("region", { name: "Parcours d’essai" }),
  ).toBeVisible();
  await button("Assistant juridique").click();
  await expect(prompt).toBeEnabled();
  await expect(prompt).toHaveValue("");
  await button("Clients et cabinet").click();
  await page
    .getByRole("button", { name: /Atelier des Brumes.*ESSAI-01/ })
    .click();
  await button("Rapprocher ou séparer des dossiers").click();
  const verify = page.getByRole("dialog", {
    name: "Vérifier l’identité du client",
  });
  const target = await verify
    .locator("option")
    .filter({ hasText: "ESSAI-02" })
    .getAttribute("value");
  await verify.getByLabel("Dossier à vérifier").selectOption(target!);
  await verify.getByRole("checkbox").check();
  await button("Rattacher le dossier").click();
  await expect(
    page.getByRole("heading", { name: /Atelier des Brumes · Maintenance/ }),
  ).toBeVisible();
  await button("Facturation").click();
  await button("Ventiler un règlement").click();
  const dialog = page.getByRole("dialog", { name: "Ventiler un règlement" });
  await dialog.getByLabel("Référence du règlement").fill("ESSAI-500");
  await dialog.getByLabel("Montant reçu").fill("500");
  await dialog.getByLabel(/Montant pour FAC-ESSAI-01/).fill("360");
  await dialog.getByLabel(/Montant pour FAC-ESSAI-02/).fill("140");
  await verifyReceipt(dialog);
  await dialog.getByRole("checkbox").check();
  const sent = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/api/cabinet/billing"),
  );
  await button("Enregistrer le règlement").click();
  const data = (await sent).postDataJSON();
  await expect(
    page.getByText("Règlement ESSAI-500 enregistré sur 2 facture(s)."),
  ).toBeVisible();

  // Replay the accepted request after the switch, as a stale tab could do.
  await button("Mon compte").click();
  await page.getByLabel("Espace actif").selectOption(identity.workspace.id);
  await expect(prompt).toHaveValue("Brouillon de mon espace personnel");
  await button("Clients et cabinet").click();
  await button("Facturation").click();
  await expect(
    page.getByText(/Les règlements et provisions se saisissent/),
  ).toBeVisible();
  await expect(button("Ventiler un règlement")).toHaveCount(0);
  const blocked = await context.request.post("/api/cabinet/billing", {
    headers,
    data,
  });
  expect(blocked.status()).toBe(403);
  expect((await blocked.json()).error).toMatch(/réservés à l’espace d’essai/);

  await button("Mon compte").click();
  await button("Reprendre l’essai").click();
  await button("Répartir un règlement").click();
  const bill = (id: string) =>
    page.locator(".hub-row").filter({ hasText: "FAC-ESSAI-" + id });
  await expect(bill("01")).toContainText("Soldé");
  await expect(bill("02")).toContainText("100,00");
  await bill("02").getByText("Règlements (1)").click();
  await expect(bill("02").getByText(/ESSAI-500/)).toBeVisible();

  const login = await request.post("/api/auth/login", {
    headers,
    data: { email, password },
  });
  expect(login.ok(), await login.text()).toBe(true);
  await trialReceipts(request);
  expect((await request.get("/api/state", { headers })).status()).toBe(200);
  await button("Mon compte").click();
  await button("Effacer l’essai").click();
  await expect(button("Confirmer l’effacement")).toBeDisabled();
  await page.getByLabel("Saisissez EFFACER pour confirmer").fill("EFFACER");
  await button("Confirmer l’effacement").click();
  await expect(prompt).toHaveValue("Brouillon de mon espace personnel");
  expect((await request.get("/api/state", { headers })).status()).toBe(401);

  await button("Mon compte").click();
  await button("Essayer avec des dossiers fictifs").click();
  await button("Répartir un règlement").click();
  await expect(bill("01")).toContainText("360,00");
  await expect(bill("02")).toContainText("240,00");
  await expect(page.getByText("Règlements (1)")).toHaveCount(0);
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
  const reviewed = modal.getByRole("checkbox");
  const createCopy = modal.getByRole("button", {
    name: "Créer le projet relu",
  });
  await expect(createCopy).toBeDisabled();
  await reviewed.check();
  await expect(createCopy).toBeEnabled();
  await modal
    .getByLabel("Titre du nouveau projet")
    .fill("Lettre revue et corrigée");
  await expect(reviewed).not.toBeChecked();
  await expect(createCopy).toBeDisabled();
  await reviewed.check();
  const created = page.waitForResponse((r) =>
    r.url().endsWith("/reviewed-copy"),
  );
  await createCopy.click();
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
