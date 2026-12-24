import { cabinetTest, test, expect, seedModel } from "./fixtures";
const headers = { "x-peritumia-client": "local" };

cabinetTest(
  "Trame Word · une fiche modifiée dans un autre onglet reste intacte",
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Parcourir les modèles", exact: true })
      .click();
    const search = page.getByLabel("Rechercher un modèle");
    await search.fill("accord de confidentialite");
    const card = page
      .locator(".workflow-item")
      .filter({ hasText: "Accord de confidentialité" });
    await card.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Dossier de travail")).toBeFocused();
    const assemble = dialog.getByRole("button", {
      name: "Assembler avec le clausier",
    });
    await assemble.press("Enter");
    await dialog
      .getByRole("button", { name: "Retour à la préparation" })
      .press("Enter");
    await expect(assemble).toBeFocused();
    const fields = dialog.locator(
      ".workflow-fields textarea[required],.workflow-fields input[required]",
    );
    const count = await fields.count();
    expect(count).toBeGreaterThanOrEqual(3);
    for (let n = 0; n < count; n++)
      await fields.nth(n).fill("Projet initial " + n);
    const scope = {
      userId: "",
      workspaceId: "",
      matterId: "",
      key: "workflow:accord-confidentialite",
    };
    const newer = {
      answers: { parties: "Nouvelle saisie conservée" },
      documentIds: [],
      guided: true,
    };
    await page.route(
      "**/api/drafts",
      async (route) => {
        const { workflowDraft } = route.request().postDataJSON();
        scope.userId = workflowDraft.userId;
        scope.workspaceId = workflowDraft.workspaceId;
        const change = await page.request.post("/api/input-drafts", {
          headers,
          data: { ...scope, revision: workflowDraft.revision, values: newer },
        });
        expect(change.ok()).toBe(true);
        await route.continue();
      },
      { times: 1 },
    );
    const response = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname === "/api/drafts",
    );
    await dialog
      .getByRole("button", { name: "Créer une trame Word" })
      .press("Enter");
    expect((await response).status()).toBe(409);
    await expect(dialog.getByRole("alert")).toBeFocused();
    await expect(fields.first()).toHaveValue("Projet initial 0");
    const read = await page.request.get("/api/input-drafts", {
      headers,
      params: scope,
    });
    expect((await read.json()).values).toEqual(newer);
    const state = await (
      await page.request.get("/api/state", { headers })
    ).json();
    expect(state.drafts).toHaveLength(0);
    // A second edit exposes the autosave conflict. Prevent submission of
    // the old answers with the revision about to arrive from the server.
    await fields.first().fill("Modification après conflit");
    const reload = dialog.getByRole("button", {
      name: "Recharger la version enregistrée",
    });
    await expect(reload).toBeVisible();
    let release!: () => void;
    const delayed = new Promise<void>((done) => {
      release = done;
    });
    const reading = page.waitForRequest("**/api/input-drafts?*");
    await page.route(
      "**/api/input-drafts?*",
      async (route) => {
        await delayed;
        await route.continue();
      },
      { times: 1 },
    );
    const create = dialog.getByRole("button", { name: "Créer une trame Word" });
    try {
      page.once("dialog", (prompt) => prompt.accept());
      await reload.click();
      await reading;
      await expect(create).toBeDisabled({ timeout: 1500 });
      await expect(fields.first()).toBeDisabled();
    } finally {
      release();
    }
    await expect(fields.first()).toHaveValue(newer.answers.parties);
    await expect(create).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(card).toBeFocused();
    await expect(search).toHaveValue("accord de confidentialite");
  },
);

test("Bibliothèque mobile : filtres, fiche requise et trame Word sans IA", async ({
  page,
  request,
}) => {
  const title = "Note juridique — trame";
  const marker = `Faits trame ${Date.now()}`;
  let draftId = "";
  let chatCalls = 0;
  await page.route("**/api/chat", () => {
    chatCalls++;
  });
  try {
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Modèles juridiques", exact: true })
      .click();
    await page.getByRole("button", { name: "Contrats", exact: true }).click();
    await expect(page.locator(".workflow-item")).toHaveCount(15);
    await page.getByRole("button", { name: "Conseil", exact: true }).click();
    await page.getByLabel("Rechercher un modèle").fill("note juridique");
    await expect(page.locator(".workflow-item")).toHaveCount(1);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".workflow-item").click();
    const modal = page.getByRole("dialog");
    await modal.getByRole("button", { name: "Créer une trame Word" }).click();
    await expect(modal).toBeVisible();
    await modal
      .getByLabel("Question juridique")
      .fill("Quel cadre contractuel retenir ?");
    await modal.getByLabel("Faits et chronologie").fill(marker);
    await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 390);
    expect(
      await modal.evaluate(
        (element) => element.scrollWidth <= element.clientWidth + 1,
      ),
    ).toBe(true);
    await modal
      .getByLabel("Valider le plan d’abord", { exact: false })
      .scrollIntoViewIfNeeded();
    await expect(
      modal.getByLabel("Valider le plan d’abord", { exact: false }),
    ).toBeInViewport();
    await page.screenshot({
      path: "test-results/workflow-mobile.png",
      fullPage: true,
      animations: "disabled",
    });
    await modal.getByRole("button", { name: "Créer une trame Word" }).click();
    await expect(page.getByLabel("Titre du document")).toHaveValue(title);
    const state = await (await request.get("/api/state", { headers })).json();
    const draft = state.drafts.find((d: any) => d.html.includes(marker));
    draftId = draft?.id;
    expect(draft.title).toBe(title);
    expect(draft.html).toContain(
      "aucune recherche juridique ni génération IA effectuée",
    );
    expect(draft.html).toContain("À COMPLÉTER");
    expect(chatCalls).toBe(0);
  } finally {
    if (!draftId) {
      const state = await (await request.get("/api/state", { headers })).json();
      draftId = state.drafts.find((d: any) => d.html.includes(marker))?.id;
    }
    if (draftId) await request.delete(`/api/drafts/${draftId}`, { headers });
  }
});

test("Comparaison temporaire : imports A/B, validation puis rédaction, aucun stockage", async ({
  page,
  request,
}) => {
  const requests: any[] = [];
  const filenameA = `reference-${Date.now()}.txt`;
  const filenameB = `nouveau-${Date.now()}.txt`;
  await seedModel(page, "openai", "test-model");
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.keys.openai.personal = true;
    await route.fulfill({ response, json: data });
  });
  await page.route("**/api/chat", async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({
      contentType: "application/x-ndjson",
      body:
        JSON.stringify({
          type: "done",
          message: {
            role: "assistant",
            content:
              requests.length === 1
                ? "Plan simulé : comparer le prix et les obligations des versions A et B."
                : "| Clause | Impact |\n| --- | --- |\n| Prix | Hausse à négocier |",
          },
        }) + "\n",
    });
  });
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: /Comparaison de deux contrats/ })
    .click();
  const modal = page.getByRole("dialog");
  await modal
    .getByLabel("Partie représentée et objectif")
    .fill("Client : maîtriser le coût");
  await modal
    .getByLabel("Objectif de la comparaison")
    .fill("Comparer les prix");
  await modal.getByLabel("Session temporaire").check();
  await modal.getByLabel("Importer une pièce pour le modèle").setInputFiles({
    name: filenameA,
    mimeType: "text/plain",
    buffer: Buffer.from("Prix : 100 euros."),
  });
  await expect(modal.getByLabel("Version A — référence")).not.toHaveValue("");
  await expect(
    modal.getByLabel("Importer une pièce pour le modèle"),
  ).toBeEnabled();
  await modal.getByLabel("Importer une pièce pour le modèle").setInputFiles({
    name: filenameB,
    mimeType: "text/plain",
    buffer: Buffer.from("Prix : 200 euros."),
  });
  await expect(modal.getByLabel("Version B — à comparer")).not.toHaveValue("");
  const a = await modal.getByLabel("Version A — référence").inputValue();
  const b = await modal.getByLabel("Version B — à comparer").inputValue();
  await modal.getByLabel("Version B — à comparer").selectOption(a);
  await modal.getByRole("button", { name: "Préparer avec l’IA" }).click();
  await expect(modal.getByRole("alert")).toContainText(
    "deux documents distincts",
  );
  // Reverse the import order deliberately to exercise explicit reference selection.
  await modal.getByLabel("Version A — référence").selectOption(b);
  await modal.getByRole("button", { name: "Préparer avec l’IA" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Comparaison de deux contrats",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Envoyer la demande", exact: true })
    .click();
  const payload = modal.locator("details").filter({
    has: page.getByText("Voir le contenu complet du premier envoi", {
      exact: true,
    }),
  });
  await payload.locator("summary").click();
  await expect(payload).toContainText(filenameA);
  const excerpt = modal.locator("details").filter({
    has: page.locator("summary", { hasText: filenameA }),
  });
  await excerpt.locator("summary").click();
  await excerpt.getByRole("button", { name: "Retirer de l’envoi" }).click();
  await expect(payload).not.toContainText(filenameA);
  await expect(payload).not.toContainText("100 euros");
  await expect(payload).toContainText(filenameB);
  await expect(payload).toContainText("200 euros");
  await modal
    .getByRole("button", { name: "Rétablir le passage initial" })
    .click();
  await expect(payload).toContainText(filenameA);
  await expect(payload).toContainText("100 euros");
  await page.getByRole("button", { name: "Confirmer l’envoi" }).click();
  await expect(
    page.getByRole("button", { name: "Valider le plan et lancer l’analyse" }),
  ).toBeVisible();
  expect(requests[0].workflow.documentIds).toEqual([b, a]);
  expect(requests[0].workflow.planApproved).toBe(false);
  expect(requests[0].temporary).toBe(true);
  await page
    .getByRole("button", { name: "Valider le plan et lancer l’analyse" })
    .click();
  await page.getByRole("button", { name: "Confirmer l’envoi" }).click();
  await expect(
    page.getByRole("cell", { name: "Hausse à négocier" }),
  ).toBeVisible();
  expect(requests[1].workflow.planApproved).toBe(true);
  expect(requests[1].workflow.answers.position).toBe(
    "Client : maîtriser le coût",
  );
  await expect(
    page.getByRole("button", { name: "Valider le plan et lancer l’analyse" }),
  ).toHaveCount(0);
  const state = await (await request.get("/api/state", { headers })).json();
  expect(JSON.stringify(state)).not.toContain(filenameA);
  expect(JSON.stringify(state)).not.toContain(filenameB);
  await page
    .getByRole("button", { name: "Nouvelle session", exact: true })
    .click();
  await expect(page.locator(".workflow-context")).toHaveCount(0);
  await expect(page.getByLabel("Votre demande juridique")).toHaveValue("");
});

test("Relire une demande, masquer un nom et le rétablir dans le brouillon", async ({
  page,
}) => {
  await seedModel(page, "openai", "test-model");
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.keys.openai.personal = true;
    await route.fulfill({ response, json });
  });
  let calls = 0;
  await page.route("**/api/chat", async (route) => {
    calls++;
    const { review } = route.request().postDataJSON();
    expect(review.aliases).toEqual([
      { original: "Anne Durand", alias: "Client A" },
    ]);
    await route.fulfill({
      contentType: "application/x-ndjson",
      body:
        JSON.stringify({
          type: "done",
          message: {
            role: "assistant",
            content: "Bonjour ⟦Client A⟧.",
            privateAliases: review.aliases,
          },
        }) + "\n",
    });
  });
  await page.goto("/app");
  const prompt = page.getByLabel("Votre demande juridique");
  const question = "Préparer une lettre pour Anne Durand.";
  await prompt.fill(question);
  const send = page.getByRole("button", { name: "Envoyer la demande" });
  await send.click();
  const dialog = page.getByRole("dialog", {
    name: "Relire avant l’envoi à l’IA",
  });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Destinataire/)).toContainText(
    "https://api.openai.com",
  );
  expect(calls).toBe(0);
  await dialog.getByRole("button", { name: "Revenir sans envoyer" }).click();
  await expect(prompt).toHaveValue(question);
  expect(calls).toBe(0);
  await send.click();
  await dialog.getByLabel("Texte à masquer").fill("Anne Durand");
  await dialog.getByLabel("Pseudonyme", { exact: true }).fill("Client A");
  await dialog.getByRole("button", { name: "Appliquer partout" }).click();
  await expect(
    dialog
      .getByText("Préparer une lettre pour ⟦Client A⟧.", { exact: true })
      .first(),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Confirmer l’envoi" }).click();
  await page
    .getByRole("button", { name: "Ouvrir avec les noms rétablis" })
    .click();
  await expect(page.getByLabel("Titre du document")).toBeVisible();
  const state = await (
    await page.context().request.get("/api/state", { headers })
  ).json();
  expect(
    state.drafts.some((d: { html: string }) =>
      d.html.includes("Bonjour Anne Durand."),
    ),
  ).toBe(true);
  expect(calls).toBe(1);
});

test("Le masquage obligatoire signale le passage qui contient une variante du nom", async ({
  page,
}) => {
  await seedModel(page, "openai", "test-model");
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.keys.openai.personal = true;
    await route.fulfill({ response, json });
  });
  await page.route("**/api/chat/preview", (route) =>
    route.fulfill({
      json: {
        digest: "a".repeat(64),
        hasTools: false,
        requiredMask: "Élodie Durand",
        blocks: [
          {
            id: "request",
            label: "Question du client",
            role: "user",
            text: "Revoir le courrier de Elodie Durand.",
          },
        ],
      },
    }),
  );
  let sent = false;
  await page.route("**/api/chat", (route) => {
    sent = true;
    return route.abort();
  });
  await page.goto("/app");
  await page
    .getByLabel("Votre demande juridique")
    .fill("Revoir le courrier de Elodie Durand.");
  await page.getByRole("button", { name: "Envoyer la demande" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Relire avant l’envoi à l’IA",
  });
  const button = dialog.getByRole("button", { name: "Confirmer l’envoi" });
  await expect(dialog.getByRole("alert")).toContainText("Question du client");
  await expect(button).toBeDisabled();
  await dialog.getByLabel("Texte à masquer").fill("Elodie Durand");
  await dialog.getByLabel("Pseudonyme", { exact: true }).fill("Mandante");
  await dialog.getByRole("button", { name: "Appliquer partout" }).click();
  await expect(button).toBeEnabled();
  await dialog.getByRole("button", { name: "Revenir sans envoyer" }).click();
  expect(sent).toBe(false);
});
