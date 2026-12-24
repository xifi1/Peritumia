import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect, type Page } from "./fixtures";

async function openContact(page: Page) {
  const headers = { "x-peritumia-client": "local" };
  const id = randomUUID();
  for (const [path, data] of [
    [
      "contacts",
      {
        id,
        parties: [{ name: "Camille Rivière", role: "client", aliases: [] }],
      },
    ],
    [
      "files/" + id + "/decisions",
      {
        id: randomUUID(),
        expected: 1,
        outcome: "cleared",
        note: "Vérification fictive",
      },
    ],
  ] as const) {
    const r = await page.request.post("/api/intake/" + path, { headers, data });
    expect(r.ok()).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page
    .getByRole("button", { name: "Premiers contacts et conflits" })
    .click();
  await page.getByRole("button", { name: /Camille Rivière/ }).click();
  await page.setViewportSize({ width: 320, height: 844 });
  const dlg = page.getByRole("dialog");
  const open = dlg.getByText("Proposer un questionnaire", { exact: true });
  const submit = dlg.getByRole("button", {
    name: "Créer le lien du questionnaire",
  });
  const confirm = dlg.getByLabel("J’ai vérifié les questions");
  const link = dlg.getByLabel("Lien du questionnaire", { exact: true });
  const button = (name: string) =>
    dlg.getByRole("button", { name, exact: true });
  await open.press("Enter");
  await expect(confirm).toBeEnabled();
  return { dlg, open, submit, confirm, link, button };
}

async function resume(page: Page) {
  await page.reload();
  await page
    .getByRole("button", {
      name: /^Reprendre · Questionnaire de premier contact/,
    })
    .press("Enter");
}

async function publish(page: Page) {
  const { dlg, confirm, submit, link, button } = await openContact(page);
  await confirm.press("Space");
  await submit.press("Enter");
  const url = await link.inputValue();
  const code = await dlg.getByLabel("Code du questionnaire").inputValue();
  await button("Masquer le lien et le code").press("Enter");
  async function login(client: Page) {
    await client.goto(url);
    await client.getByLabel("Code d’accès").fill(code);
    await client.getByRole("button", { name: "Ouvrir mon espace" }).click();
    const reference = client.getByLabel("Quelle est la référence");
    await expect(reference).toBeEditable();
    return reference;
  }
  return { dlg, button, login };
}

test("Questionnaire · publication, masquage et révocation au clavier", async ({
  page,
}) => {
  const { dlg, open, submit, confirm, link, button } = await openContact(page);
  await confirm.press("Space");
  const extra = dlg.getByLabel("Question complémentaire du cabinet");
  await extra.fill("À quelle date ?");
  await expect(confirm).not.toBeChecked();
  await expect(dlg.getByText("Brouillon enregistré")).toBeVisible();
  await resume(page);
  await expect(dlg.getByLabel("Questionnaire client")).toBeFocused();
  await expect(extra).toHaveValue("À quelle date ?");
  await expect(confirm).not.toBeChecked();
  await confirm.press("Space");
  await submit.press("Enter");
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport();
  await button("Masquer le lien et le code").press("Enter");
  await expect(open).toBeFocused();
  await expect(link).toHaveCount(0);
  await open.press("Enter");
  await expect(extra).toHaveValue("");
  await expect(confirm).not.toBeChecked();
  expect((await confirm.boundingBox())!.width).toBeGreaterThanOrEqual(20);
  await page.setViewportSize({ width: 1440, height: 900 });
  const control = await confirm.boundingBox();
  expect(Math.min(control!.width, control!.height)).toBeGreaterThanOrEqual(20);
  await page.setViewportSize({ width: 320, height: 844 });
  expect(
    await dlg.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  page.once("dialog", (d) => d.accept());
  await button("Révoquer le lien").press("Enter");
  await expect(dlg.getByText("Révoqué", { exact: true })).toBeFocused();
  await expect(button("Révoquer le lien")).toHaveCount(0);
});

test("Questionnaire · conserver les réponses non enregistrées et contrôler la sélection", async ({
  page,
  browser,
}) => {
  const { dlg, button, login } = await publish(page);
  const client = await browser.newPage({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 320, height: 844 },
  });
  try {
    const reference = await login(client);
    const cb = client.getByLabel("J’ai relu mes réponses");
    await client
      .getByLabel("Quel est le nom de l’autre partie")
      .fill("Partie fictive");
    await expect(
      client.getByText(/Brouillon chiffré enregistré/),
    ).toBeVisible();
    await client.route(
      "**/api/client-portal/questionnaire",
      (route) =>
        route.fulfill({
          status: 503,
          json: { error: "Indisponibilité fictive." },
        }),
      { times: 1 },
    );
    await reference.fill("Facture 12");
    await expect(client.getByRole("alert")).toContainText(
      "Brouillon non enregistré",
    );
    const canUnload = () =>
      client.evaluate(() =>
        window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
      );
    expect(await canUnload()).toBe(false);
    for (const name of ["Actualiser mon espace", "Fermer l’espace"]) {
      let warned = false;
      client.once("dialog", async (d) => {
        warned = d.type() === "confirm";
        await d.dismiss();
      });
      await client.getByRole("button", { name }).click();
      expect(warned).toBe(true);
      await expect(reference).toHaveValue("Facture 12");
    }
    await client
      .getByRole("button", { name: "Réessayer l’enregistrement" })
      .press("Enter");
    await expect(
      client.getByText(/Brouillon chiffré enregistré/),
    ).toBeFocused();
    expect(await canUnload()).toBe(true);
    await client.getByLabel("Quel montant reste impayé").fill("75 euros");
    await client.getByLabel("Un paiement partiel").selectOption("Non");
    await client
      .getByLabel("La livraison est-elle contestée")
      .selectOption("Non");
    const objective = client.getByLabel("Quel résultat");
    await objective.fill("   ");
    await expect(cb).toBeDisabled();
    await objective.fill("Réponse");
    await cb.check();
    await objective.fill("Projet de courrier");
    await expect(cb).not.toBeChecked();
    await cb.check();
    expect((await cb.boundingBox())!.width).toBeGreaterThanOrEqual(20);
    await client
      .getByRole("button", { name: "Transmettre mes réponses" })
      .press("Enter");
    await expect(
      client.getByText(/Réponses transmises au cabinet/),
    ).toBeFocused();
  } finally {
    await client.close();
  }
  await button("Actualiser les réponses").press("Enter");
  const select = dlg.getByRole("checkbox", { name: /Référence.*Facture 12/ });
  await select.press("Space");
  await button("Contrôler l’autre partie").press("Enter");
  await expect(
    dlg.getByText("Aucun rapprochement visible pour ce nom."),
  ).toBeFocused();
  const checked = dlg.getByLabel("J’ai vérifié les conflits");
  await page.keyboard.press("Tab");
  await expect(checked).toBeFocused();
  await page.keyboard.press("Space");
  await expect(checked).toBeChecked();
  await dlg.getByLabel("Valeur retenue pour « Référence »").fill("   ");
  await expect(checked).toHaveCount(0);
  await dlg.getByLabel("Valeur retenue pour « Référence »").fill("Facture 012");
  await expect(dlg.getByText("Brouillon enregistré")).toBeVisible();
  await resume(page);
  await expect(dlg.getByText(/Réponses à vérifier/)).toBeFocused();
  await expect(dlg.getByLabel("Valeur retenue pour « Référence »")).toHaveValue(
    "Facture 012",
  );
  await button("Contrôler l’autre partie").press("Enter");
  await expect(checked).toBeEnabled();
  await checked.press("Space");
  await expect(checked).toBeChecked();
  await button("Valider pour l’ouverture du dossier").press("Enter");
  await expect(dlg.getByText(/Réponses validées/)).toBeFocused();
  expect(
    await dlg.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});

test("Questionnaire · conflit de saisie entre onglets et verrouillage automatique", async ({
  page,
  browser,
}) => {
  const { login } = await publish(page);
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  try {
    const first = await context.newPage();
    const second = await context.newPage();
    await second.clock.install();
    const answer1 = await login(first);
    const answer2 = await login(second);
    await answer1.fill("Version initiale");
    await expect(first.getByText(/Brouillon chiffré enregistré/)).toBeVisible();
    await answer2.fill("Autre version");
    await expect(second.getByRole("alert")).toContainText("Une autre saisie");
    await expect(answer2).toHaveValue("Autre version");
    await expect(answer2).not.toBeEditable();
    await expect(
      second.getByRole("button", { name: "Réessayer l’enregistrement" }),
    ).toHaveCount(0);
    await second.clock.fastForward(601000);
    await expect(second.getByRole("alert")).toContainText(
      "10 minutes d’inactivité",
    );
    await expect(answer2).toHaveCount(0);
    await expect(await login(second)).toHaveValue("Version initiale");
  } finally {
    await context.close();
  }
});

test("Questionnaire · reprendre la bonne relecture parmi deux accès du même dossier", async ({
  page,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const post = async (path: string, data: object, token?: string) => {
    const response = await page.request.post("/api/" + path, {
      headers: token
        ? { ...headers, Authorization: "Bearer " + token }
        : headers,
      data,
    });
    expect(response.ok(), path).toBe(true);
    return response.json();
  };
  const matter = await post("matters", {
    title: "Recouvrement fictif",
    client: "Client fictif",
    area: "Civil",
    visibility: "private",
  });
  const { user, workspace } = await (
    await page.request.get("/api/auth/me", { headers })
  ).json();
  for (const reference of ["Facture cible", "Facture distincte"]) {
    const access = await post("matters/" + matter.id + "/client/portal", {
      recipient: reference,
      days: 2,
      confirmed: true,
      next: "",
      instruction: "",
      fees: null,
      documents: [],
      requests: [],
      questionnaire: { kind: "unpaid", extra: "" },
    });
    await post(
      "client-portal/questionnaire",
      {
        kind: "submit",
        expected: 0,
        confirmed: true,
        answers: {
          counterparty: "Partie fictive",
          reference,
          amount: "75 euros",
          partial: "Non",
          dispute: "Non",
          objective: "Réponse écrite",
        },
      },
      access.token + access.code,
    );
    if (reference === "Facture cible") {
      await post("input-drafts", {
        userId: user.id,
        workspaceId: workspace.id,
        matterId: matter.id,
        key: "questionnaire:" + access.id,
        revision: 0,
        values: { values: { reference: "Référence reprise" }, pieces: [] },
      });
    }
  }
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/app");
  await page
    .getByRole("button", { name: /^Reprendre · Relecture de questionnaire/ })
    .press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Réponses à vérifier/)).toHaveCount(2);
  const target = dialog.locator("details").filter({ hasText: "Facture cible" });
  await expect(target.locator("summary")).toBeFocused();
  await expect(
    target.getByLabel("Valeur retenue pour « Référence »"),
  ).toHaveValue("Référence reprise");
  await expect(dialog.getByLabel("J’ai vérifié les conflits")).toHaveCount(0);
  await expect(
    dialog.getByRole("checkbox", { name: /Référence.*Facture distincte/ }),
  ).not.toBeChecked();
});
