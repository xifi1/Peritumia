import { cabinetTest as test, expect, seedModel, type Page } from "./fixtures";

test.skip(
  process.env.CLAUSE_OFFICE_TEST !== "1",
  "Serveur Euro-Office de test requis.",
);

const a = {
  title: "Exercice A · Port fictif",
  text: "Le lot ambre attend au quai.",
};
const b = {
  title: "Exercice B · Ferme fictive",
  text: "La serre bleue est vide.",
};
const marqueur = "MATELOT-481";

async function ouvrir(page: Page, titre: string) {
  await page
    .getByRole("button", { name: "Ouvrir " + titre, exact: true })
    .click();
  await expect(
    page.getByLabel("Titre du document", { exact: true }),
  ).toHaveValue(titre);
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({
    timeout: 90_000,
  });
}

async function reponseDifferee(page: Page, trajet: "A" | "AB" | "ABA") {
  const changer = trajet !== "A";
  test.setTimeout(240_000);
  page.setDefaultTimeout(20_000);
  await seedModel(page, "openai", "modele-fictif");
  if (trajet === "ABA") {
    // Simuler une réponse déjà en transit qui arrive malgré l’annulation.
    // Le contrôle A → B conserve au contraire le vrai signal de fetch.
    await page.addInitScript(() => {
      const request = window.fetch;
      window.fetch = (input, init) =>
        request(
          input,
          input === "/api/chat" ? { ...init, signal: null } : init,
        );
    });
  }
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.keys.openai.team = true;
    await route.fulfill({ response, json: data });
  });

  // L'aperçu utilise le serveur de test. Chaque génération reste simulée.
  let liberer!: () => void;
  const attente = new Promise<void>((resolve) => {
    liberer = resolve;
  });
  let appels = 0;
  await page.route("**/api/chat", async (route) => {
    appels++;
    await attente;
    if (route.request().failure()) return;
    await route.fulfill({
      contentType: "application/x-ndjson",
      body:
        JSON.stringify({
          type: "done",
          message: {
            role: "assistant",
            content: "Proposition du port " + marqueur,
          },
        }) + "\n",
    });
  });
  for (const { title, text } of [a, b]) {
    const result = await page.context().request.post("/api/drafts", {
      headers: { "x-peritumia-client": "local" },
      data: { title, matterId: "", html: `<p>${text}</p>` },
    });
    expect(result.ok()).toBe(true);
  }
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await ouvrir(page, a.title);
  const assistant = page.locator("#writing-assistant");
  const ajouter = assistant.getByRole("button", {
    name: "Ajouter à la fin du document",
  });
  const reviser = assistant.getByRole("button", {
    name: "Réviser des passages",
  });
  await expect(reviser).toBeEnabled({ timeout: 30_000 });
  const consigne = "Clarifier la formulation";
  await assistant.getByRole("button", { name: consigne }).click();
  await expect(assistant.getByLabel("Instruction de rédaction")).toHaveValue(
    consigne,
  );
  await assistant.getByRole("button", { name: "Envoyer", exact: true }).click();
  const confirmation = page.getByRole("button", { name: "Confirmer l’envoi" });
  await expect(confirmation).toBeEnabled({ timeout: 20_000 });
  const envoi = page.waitForRequest("**/api/chat");
  await confirmation.click();
  const demande = await envoi;
  try {
    const corps = demande.postDataJSON();
    expect(corps.editorText).toContain(a.text);
    expect(corps.editorText).not.toContain(b.text);
    expect(corps.temporary).toBe(true);
    await expect(assistant.locator(".busy")).toBeVisible();
    if (changer) {
      await page
        .getByRole("button", { name: "← Mes documents", exact: true })
        .click();
      await ouvrir(page, b.title);
      await expect(reviser).toBeEnabled({ timeout: 30_000 });
      if (trajet === "ABA") {
        await page
          .getByRole("button", { name: "← Mes documents", exact: true })
          .click();
        await ouvrir(page, a.title);
      }
    }
    await expect(assistant).toBeVisible();
    await expect(assistant).not.toContainText(marqueur);
  } finally {
    liberer();
  }

  // Attendre la réponse puis la fin du traitement React. Un contrôle négatif
  // immédiat après liberer() pourrait réussir avant la réception du marqueur.
  if (trajet === "AB") {
    // Une requête annulée n'a pas de corps à attendre.
    await expect
      .poll(() => demande.failure()?.errorText)
      .toMatch(/abort|cancel/i);
  } else {
    const reponse = await demande.response();
    if (!reponse) throw new Error("La réponse simulée n’a pas été livrée.");
    expect(reponse.ok()).toBe(true);
    await reponse.finished();
    expect(await reponse.text()).toContain(marqueur);
  }
  await expect(reviser).toBeEnabled({ timeout: 30_000 });
  await expect(assistant.locator(".busy")).toHaveCount(0);
  await expect(
    page.getByLabel("Titre du document", { exact: true }),
  ).toHaveValue(trajet === "AB" ? b.title : a.title);
  expect(appels).toBe(1);
  if (changer) {
    await expect.soft(assistant).not.toContainText(marqueur);
    await expect(ajouter).toHaveCount(0);
  } else {
    await expect(assistant).toContainText(marqueur);
    await expect(ajouter).toBeEnabled();
  }
}

test("Rédaction · la réponse différée apparaît dans le document A resté ouvert", async ({
  page,
}) => {
  await reponseDifferee(page, "A");
});

test("Rédaction · la réponse de A ne peut être affichée ou insérée dans le document B", async ({
  page,
}) => {
  await reponseDifferee(page, "AB");
});

test("Rédaction · revenir dans A après B ne réactive pas la réponse de la session précédente", async ({
  page,
}) => {
  await reponseDifferee(page, "ABA");
});
