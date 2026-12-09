import { test, expect, register } from "./fixtures";
import mammoth from "mammoth";
const headers = { "x-peritumia-client": "local" };
test("Publier une trame de cabinet, puis terminer une fiche ouverte sur une publication antérieure", async ({
  page,
  context,
  playwright,
}) => {
  const api = context.request;
  expect(
    (
      await api.post("/api/account/teams", {
        headers,
        data: { name: "Cabinet rédacteur" },
      })
    ).ok(),
  ).toBe(true);
  await api.post("/api/account/onboarding", {
    headers,
    data: { step: 0, status: "deferred" },
  });
  let calls = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/chat")) calls++;
  });
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Gérer les modèles du cabinet" })
    .click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Nom du modèle").fill("Note du cabinet");
  const fields = modal
    .locator("fieldset")
    .filter({ has: page.locator("legend", { hasText: /^Champ / }) });
  while ((await fields.count()) > 1)
    await fields
      .last()
      .getByRole("button", { name: /Retirer le champ/ })
      .click();
  await fields
    .first()
    .getByLabel("Libellé", { exact: true })
    .fill("Mandat initial");
  await modal.getByLabel("Titre de rubrique").first().fill("Analyse initiale");
  await modal.getByRole("button", { name: "Publier la version 1" }).click();
  await expect(modal).toHaveCount(0);
  await page.getByRole("button", { name: /Note du cabinet/ }).click();
  await modal.getByLabel("Mandat initial").fill("Vérifier la facture 127.");
  const version = (await (await api.get("/api/state", { headers })).json())
    .teamTemplates[0];
  const next = {
    ...version,
    previousId: version.id,
    title: "Note du cabinet actualisée",
    fields: [{ ...version.fields[0], label: "Mandat actualisé" }],
    sections: [
      { title: "Analyse actualisée", instruction: "Relire le montant." },
    ],
  };
  const published = await api.post("/api/team-templates", {
    headers,
    data: next,
  });
  expect(published.status(), await published.text()).toBe(201);
  expect(
    (
      await api.post("/api/team-templates", {
        headers,
        data: { ...next, title: "Concurrent" },
      })
    ).status(),
  ).toBe(409);
  const outside = await playwright.request.newContext({
    baseURL: "http://127.0.0.1:5175",
  });
  try {
    await register(outside);
    await outside.post("/api/account/teams", {
      headers,
      data: { name: "Autre cabinet" },
    });
    expect(
      (await (await outside.get("/api/state", { headers })).json())
        .teamTemplates,
    ).toEqual([]);
    expect(
      (
        await outside.post("/api/team-templates", { headers, data: next })
      ).status(),
    ).toBe(404);
  } finally {
    await outside.dispose();
  }
  await modal.getByRole("button", { name: "Créer une trame Word" }).click();
  await expect(page.getByLabel("Titre du document")).toHaveValue(
    "Note du cabinet — trame",
  );
  const state = await (await api.get("/api/state", { headers })).json();
  const draft = state.drafts.find(
    (d: { title: string }) => d.title === "Note du cabinet — trame",
  );
  const path = "/api/office/drafts/" + draft.id + "/versions";
  const versions = await (await api.get(path, { headers })).json();
  const word = await api.get(path + "/" + versions[0].id + "/docx", {
    headers,
  });
  const text = (await mammoth.extractRawText({ buffer: await word.body() }))
    .value;
  for (const term of [
    "Mandat initial",
    "Analyse initiale",
    "Vérifier la facture 127.",
  ])
    expect(text).toContain(term);
  expect(text).not.toContain("Analyse actualisée");
  await page.reload();
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: /Note du cabinet actualisée/ })
    .click();
  await expect(modal.getByLabel("Mandat actualisé")).toBeVisible();
  expect(calls).toBe(0);
});

test("Comparer les paragraphes et retrouver la relecture LEGI sur la seule version concernée", async ({
  page,
  context,
  browser,
}) => {
  test.skip(
    process.env.PERITUMIA_TEST_LEGI !== "1",
    "Index de test LEGI requis.",
  );
  const request = context.request;
  await request.post("/api/account/teams", {
    headers,
    data: { name: "Cabinet de relecture" },
  });
  await request.post("/api/account/onboarding", {
    headers,
    data: { step: 0, status: "deferred" },
  });
  const matter = await (
    await request.post("/api/matters", {
      headers,
      data: {
        title: "Dossier de relecture",
        client: "Client fictif",
        area: "Civil",
        visibility: "team",
      },
    })
  ).json();
  const citation = "LEGIARTI000000000002";
  const seed = {
    title: "Note sur les montants",
    matterId: matter.id,
    html: "<p>Prix 1 200 euros.</p><p>" + citation + "</p>",
  };
  const draft = await (
    await request.post("/api/drafts", { headers, data: seed })
  ).json();
  await request.post("/api/drafts", {
    headers,
    data: {
      ...seed,
      id: draft.id,
      html: seed.html.replace("1 200", "1 450") + "<p>Échéance ajoutée.</p>",
    },
  });
  const path = "/api/office/drafts/" + draft.id + "/versions";
  const versions = await (await request.get(path, { headers })).json();
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Historique de Note sur les montants" })
    .click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Version de référence").selectOption(versions[1].id);
  await expect(modal.locator("del")).toContainText("1 200");
  await expect(modal.locator("ins").first()).toContainText("1 450");
  await expect(modal.locator("ins").last()).toContainText("Échéance ajoutée");
  await modal.getByRole("button", { name: "Consigner une relecture" }).click();
  await expect(
    modal.getByRole("link", { name: /Consulter cette version/ }),
  ).toHaveAttribute("href", new RegExp(citation));
  await modal.getByLabel("Date retenue pour le dossier").fill("2022-01-03");
  await modal
    .getByLabel("Date du contrôle sur la source officielle")
    .fill("2026-12-01");
  await modal
    .getByLabel("Conclusion de la relecture")
    .fill("Version examinée pour les faits du dossier fictif.");
  await modal.getByRole("button", { name: "Enregistrer la relecture" }).click();
  await expect(modal.locator(".source-review")).toContainText("Compte test");
  await modal.getByRole("button", { name: /Version 1 / }).click();
  await expect(
    modal.getByText("Aucune relecture consignée sur cette version."),
  ).toBeVisible();
  await modal.getByRole("button", { name: /Version 2 / }).click();
  await modal.getByText("Relire la version de l’article conservée").click();
  await expect(modal.locator(".source-review pre")).toContainText(
    "Deuxième paragraphe conservé.",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  const email = "lecteur-" + crypto.randomUUID() + "@example.test";
  const invitation = await (
    await request.post("/api/account/invitations", {
      headers,
      data: { email, role: "reader" },
    })
  ).json();
  const reader = await browser.newContext({ baseURL: "http://127.0.0.1:5175" });
  try {
    await register(reader.request, { email, invitation: invitation.token });
    const readerPage = await reader.newPage();
    await readerPage.goto("/app");
    await readerPage
      .getByRole("button", { name: "Mes documents", exact: true })
      .click();
    await readerPage
      .getByRole("button", { name: "Historique de Note sur les montants" })
      .click();
    const history = readerPage.getByRole("dialog");
    await history
      .getByLabel("Version de référence")
      .selectOption(versions[1].id);
    await expect(history.locator("del")).toContainText("1 200");
    await expect(history.locator(".source-review")).toContainText(
      "Version examinée",
    );
    await expect(
      history.getByRole("button", { name: "Consigner une relecture" }),
    ).toHaveCount(0);
  } finally {
    await reader.close();
  }
  expect(await (await request.get(path, { headers })).json()).toEqual(versions);
});
