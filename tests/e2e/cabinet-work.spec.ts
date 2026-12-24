import { test, expect, seedModel, register } from "./fixtures";
import type { APIRequestContext, Page } from "@playwright/test";
import mammoth from "mammoth";
import { createCanvas } from "@napi-rs/canvas";
import {
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
const headers = { "x-peritumia-client": "local" };

for (const scope of ["personal", "team"] as const) {
  const space = scope === "personal" ? "Espace individuel" : "Cabinet";
  test(`${space} : importer son papier à en-tête et retrouver le logo, les mentions et le destinataire dans le Word`, async ({
    page,
    context,
  }) => {
    const api = context.request;
    if (scope === "team") {
      expect(
        (
          await api.post("/api/account/teams", {
            headers,
            data: { name: "Cabinet des Aulnes" },
          })
        ).ok(),
      ).toBe(true);
      expect(
        (
          await api.post("/api/account/onboarding", {
            headers,
            data: { step: 0, status: "deferred" },
          })
        ).ok(),
      ).toBe(true);
    }
    await checkLetterhead(page, api, scope);
  });
}

async function checkLetterhead(
  page: Page,
  api: APIRequestContext,
  scope: "personal" | "team",
) {
  const logo = createCanvas(120, 80);
  const pen = logo.getContext("2d");
  pen.fillStyle = "#24504a";
  pen.fillRect(0, 0, 120, 80);
  pen.fillStyle = "#ffffff";
  pen.font = "42px serif";
  pen.fillText("CA", 26, 55);
  const png = logo.toBuffer("image/png");
  await seedModel(page, "openai", "test-model");
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.keys.openai[scope] = true;
    await route.fulfill({ response, json });
  });
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      contentType: "application/x-ndjson",
      body:
        JSON.stringify({
          type: "done",
          message: {
            role: "assistant",
            documentStage: "draft",
            notices: "Commentaires de relecture du cabinet",
            content: "**Mission acceptée.**\n\nLa réunion est prévue mardi.",
          },
        }) + "\n",
    }),
  );
  const source = await Packer.toBuffer(
    new Document({
      sections: [
        {
          headers: {
            default: new Header({
              children: [
                new Paragraph({
                  children: [
                    new ImageRun({
                      type: "png",
                      data: png,
                      transformation: { width: 60, height: 40 },
                    }),
                    new TextRun({
                      text: "   CABINET DES AULNES",
                      bold: true,
                      color: "24504A",
                      size: 32,
                    }),
                  ],
                }),
              ],
            }),
          },
          footers: {
            default: new Footer({
              children: [
                new Paragraph(
                  "Cabinet des Aulnes · 12 rue des Tilleuls · Dossier confidentiel",
                ),
              ],
            }),
          },
          children: [
            new Paragraph({
              children: [
                new TextRun("À l’attention de {{Desti"),
                new TextRun("nataire}}"),
              ],
            }),
            new Paragraph("{{Contenu}}"),
            new Paragraph("Pour le cabinet, la direction."),
          ],
        },
      ],
    }),
  );
  await page.goto("/app");
  const library = page.getByRole("button", {
    name: "Modèles juridiques",
    exact: true,
  });
  await library.click();
  await page
    .getByRole("button", { name: "Créer un modèle", exact: true })
    .click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Importer un fichier Word").setInputFiles({
    name: "Lettre du cabinet.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: source,
  });
  await expect(modal.getByLabel("Nom du modèle")).toHaveValue(
    "Lettre du cabinet",
  );
  await modal.getByRole("button", { name: "Ajouter une rubrique" }).click();
  await modal.getByLabel("Titre de rubrique").fill("Objet de la mission");
  await modal
    .getByLabel("Texte de la rubrique")
    .fill("Nous accompagnons {{Destinataire}}.");
  if (scope === "personal") {
    await modal.getByRole("button", { name: "Aperçu du modèle" }).click();
    await modal
      .getByLabel("Destinataire", { exact: true })
      .fill("Essai conservé");
    await expect(
      modal.getByText("Brouillon enregistré", { exact: false }),
    ).toBeVisible();
    await page.reload();
    await library.click();
    await page
      .getByRole("button", { name: "Créer un modèle", exact: true })
      .click();
    await expect(modal.getByLabel("Destinataire", { exact: true })).toHaveValue(
      "Essai conservé",
    );
    const publish = modal.getByRole("button", { name: "Publier la version 1" });
    await expect(publish).toBeDisabled();
    await modal.getByRole("button", { name: "Modifier le modèle" }).click();
    const file = modal.getByLabel("Remplacer le fichier Word");
    await file.setInputFiles({
      name: "Lettre du cabinet.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: await Packer.toBuffer(
        new Document({
          sections: [{ children: [new Paragraph("Autre fichier")] }],
        }),
      ),
    });
    await expect(modal.getByRole("alert")).toContainText("fichier original");
    await expect(publish).toBeDisabled();
    await file.setInputFiles({
      name: "Lettre du cabinet.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: source,
    });
    await expect(publish).toBeEnabled();
    await expect(modal.getByLabel("Texte de la rubrique")).toHaveValue(
      "Nous accompagnons {{Destinataire}}.",
    );
  }
  await modal.getByRole("button", { name: "Publier la version 1" }).click();
  const published = page.getByRole("button", {
    name:
      scope === "team"
        ? /Cabinet · v1 .*Lettre du cabinet/
        : /Personnel · v1 .*Lettre du cabinet/,
  });
  await published.click();
  await modal.getByLabel("Destinataire").fill("Atelier du Parc");
  await modal.getByRole("button", { name: "Créer une trame Word" }).click();
  await expect(page.getByLabel("Titre du document")).toHaveValue(
    "Lettre du cabinet — trame",
  );
  await page
    .getByRole("button", { name: "Historique du document", exact: true })
    .click();
  const download = page.waitForEvent("download");
  await modal
    .getByRole("button", { name: "Télécharger cette version" })
    .click();
  const binary = await readFile((await (await download).path())!);
  const archive = await JSZip.loadAsync(binary);
  expect(
    await archive.file(/word\/header\d+\.xml$/)[0].async("string"),
  ).toContain("CABINET DES AULNES");
  expect(
    await archive.file(/word\/footer\d+\.xml$/)[0].async("string"),
  ).toContain("12 rue des Tilleuls");
  expect(
    await archive.file(/word\/media\/.+\.png$/)[0].async("nodebuffer"),
  ).toEqual(png);
  const { value: text } = await mammoth.extractRawText({ buffer: binary });
  expect(text).toMatch(
    /À l’attention de Atelier du Parc[\s\S]*Objet de la mission[\s\S]*Nous accompagnons Atelier du Parc\.[\s\S]*Pour le cabinet/,
  );
  expect(text).not.toContain("{{");
  await modal
    .getByRole("button", { name: "Fermer", exact: true })
    .first()
    .click();
  const state = async () =>
    await (await api.get("/api/state", { headers })).json();
  await library.click();
  await published.click();
  await modal.getByLabel("Destinataire").fill("Bureau des Pins");
  await modal.getByLabel("Produire un premier projet").check();
  await modal.getByRole("button", { name: "Préparer avec l’IA" }).click();
  await page
    .getByRole("button", { name: "Envoyer la demande", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirmer l’envoi" }).click();
  await page
    .getByRole("button", { name: "Ouvrir dans l’éditeur", exact: true })
    .click();
  await expect(page.getByLabel("Titre du document")).toHaveValue(
    "Lettre du cabinet",
  );
  const responseText = await savedWordText(api, "Lettre du cabinet");
  expect(responseText).toMatch(
    /Bureau des Pins[\s\S]*Mission acceptée[\s\S]*Pour le cabinet/,
  );
  expect(responseText).not.toContain("Objet de la mission");
  expect(responseText).not.toContain("Commentaires de relecture du cabinet");
  const saved = await state();
  const model = saved.teamTemplates.find(
    (t: { title: string }) => t.title === "Lettre du cabinet",
  );
  expect(
    await (
      await api.get("/api/team-templates/" + model.id + "/file", { headers })
    ).body(),
  ).toEqual(source);
  await library.click();
  const loadDraft = (url: URL) =>
    url.pathname === "/api/input-drafts" &&
    url.searchParams.get("matterId") === "" &&
    !url.searchParams.has("key");
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    loadDraft,
    async (route) => {
      await delayed;
      if (scope === "team") await route.abort();
      else await route.continue();
    },
    { times: 1 },
  );
  const recipient = modal.getByLabel("Destinataire");
  try {
    await Promise.all([
      page.waitForRequest((request) => loadDraft(new URL(request.url()))),
      published.click(),
    ]);
    await expect(recipient).toBeDisabled();
    await expect(
      modal.getByRole("button", { name: "Créer une trame Word" }),
    ).toBeDisabled();
    await expect(modal.getByLabel("Session temporaire")).toBeDisabled();
  } finally {
    release();
  }
  if (scope === "team") {
    await expect(modal.getByRole("alert")).toContainText(
      "Impossible de charger le brouillon",
    );
    await expect(recipient).toBeDisabled();
    await modal.getByRole("button", { name: "Réessayer" }).click();
  }
  await expect(recipient).toHaveValue("Bureau des Pins");
  await recipient.fill("Trame éphémère");
  await modal.getByLabel("Session temporaire").check();
  await page.route("**/api/office/sessions", (route) =>
    route.fulfill({
      status: 503,
      json: { error: "Éditeur indisponible pour cet essai." },
    }),
  );
  await modal.getByRole("button", { name: "Créer une trame Word" }).click();
  const copy = page.waitForEvent("download");
  await page.getByRole("link", { name: "Télécharger la trame Word" }).click();
  const copyPath = await (await copy).path();
  const tempText = (
    await mammoth.extractRawText({ buffer: await readFile(copyPath!) })
  ).value;
  expect(tempText).toContain("Nous accompagnons Trame éphémère.");
  expect(tempText).not.toContain("Bureau des Pins");
  expect((await state()).drafts).toEqual(saved.drafts);
}

async function savedWordText(api: APIRequestContext, title: string) {
  const state = await (await api.get("/api/state", { headers })).json();
  const draft = state.drafts.find((d: { title: string }) => d.title === title);
  expect(draft).toBeDefined();
  const path = "/api/office/drafts/" + draft.id + "/versions";
  const versions = await (await api.get(path, { headers })).json();
  const word = await api.get(path + "/" + versions[0].id + "/docx", {
    headers,
  });
  expect(word.ok()).toBe(true);
  const { value } = await mammoth.extractRawText({ buffer: await word.body() });
  return value;
}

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
  const text = await savedWordText(api, "Note du cabinet — trame");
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

test("Créer un modèle vierge, essayer ses champs et retrouver le texte personnalisé dans le Word", async ({
  page,
  context,
}) => {
  const api = context.request;
  const team = await api.post("/api/account/teams", {
    headers,
    data: { name: "Cabinet de correspondance" },
  });
  expect(team.ok()).toBe(true);
  await api.post("/api/account/onboarding", {
    headers,
    data: { step: 0, status: "deferred" },
  });
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Créer un modèle", exact: true })
    .click();
  const modal = page.getByRole("dialog");
  const name = "Lettre de mission du cabinet";
  await expect(modal.getByLabel("Nom du modèle")).toHaveValue("");
  await modal.getByLabel("Nom du modèle").fill(name);
  await modal
    .getByRole("combobox", { name: "Catégorie", exact: true })
    .selectOption("Conseil");
  await modal
    .getByLabel("Description", { exact: true })
    .fill("Confirmer le mandat du client.");
  await modal.getByLabel("Livrable attendu").fill("Lettre personnalisée");
  const fieldLabel = modal
    .getByRole("group", { name: "Champ 1", exact: true })
    .getByLabel("Libellé", { exact: true });
  await fieldLabel.fill("Destinataire");
  await modal.getByLabel("Champ obligatoire").check();
  await modal.getByRole("button", { name: "Ajouter un champ" }).click();
  await modal
    .getByRole("group", { name: "Champ 2", exact: true })
    .getByLabel("Libellé", { exact: true })
    .fill("Mandant");

  const first = modal.getByRole("group", { name: "Rubrique 1", exact: true });
  await first.getByLabel("Titre de rubrique").fill("Adresse");
  await first.getByLabel("Consigne").fill("Vérifier le destinataire.");
  const body = first.getByLabel("Texte de la rubrique");
  await body.fill("À l’attention de ");
  await body.press("End");
  await first
    .getByLabel("Champ à insérer")
    .selectOption({ label: "Destinataire" });
  await first.getByRole("button", { name: "Insérer le champ" }).click();
  await expect(body).toHaveValue("À l’attention de {{Destinataire}}");

  await modal.getByRole("button", { name: "Ajouter une rubrique" }).click();
  const second = modal.getByRole("group", { name: "Rubrique 2", exact: true });
  await second.getByLabel("Titre de rubrique").fill("Mandat");
  await second.getByLabel("Consigne").fill("Vérifier la mission confiée.");
  await second
    .getByLabel("Texte de la rubrique")
    .fill("Mandat confié par {{Mandant}}.");
  await fieldLabel.fill("Mandant");
  await fieldLabel.press("Tab");
  await fieldLabel.fill("Destinataire du courrier");
  await fieldLabel.press("Tab");
  await expect(body).toHaveValue(
    "À l’attention de {{Destinataire du courrier}}",
  );
  await expect(second.getByLabel("Texte de la rubrique")).toHaveValue(
    "Mandat confié par {{Mandant}}.",
  );
  await modal.getByRole("button", { name: "Monter la rubrique 2" }).click();
  await expect(first.getByLabel("Titre de rubrique")).toHaveValue("Mandat");
  await page.setViewportSize({ width: 390, height: 844 });
  await modal.getByRole("button", { name: "Aperçu du modèle" }).click();
  await modal
    .getByLabel("Destinataire du courrier", { exact: true })
    .fill("Société exemple");
  await modal.getByLabel("Mandant", { exact: true }).fill("Client fictif");
  const preview = modal.getByRole("region", {
    name: "Aperçu de la trame Word",
  });
  await expect(preview).toContainText("À l’attention de Société exemple");
  await expect(preview).toContainText("Mandat confié par Client fictif.");
  expect(
    await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await modal.getByRole("button", { name: "Modifier le modèle" }).click();
  await modal.getByRole("button", { name: "Publier la version 1" }).click();
  await expect(modal).toHaveCount(0);

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.reload();
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page.getByRole("button", { name: "Conseil", exact: true }).click();
  const card = page.getByRole("button", { name: new RegExp(name) });
  await expect(card).toContainText("Cabinet · v1");
  await expect(card).toContainText("Lettre personnalisée");
  await card.click();
  const recipient = modal.getByLabel("Destinataire du courrier");
  await expect(recipient).toHaveValue("");
  await recipient.fill("Marais & Associés");
  await modal.getByLabel("Mandant", { exact: true }).fill("Bellevue SAS");
  await modal.getByRole("button", { name: "Créer une trame Word" }).click();
  const title = name + " — trame";
  await expect(page.getByLabel("Titre du document")).toHaveValue(title);
  const text = await savedWordText(api, title);
  expect(text).toContain("À l’attention de Marais & Associés");
  expect(text).toContain("Mandat confié par Bellevue SAS.");
  expect(text.indexOf("Mandat confié par Bellevue SAS.")).toBeLessThan(
    text.indexOf("À l’attention de "),
  );
  expect(text).not.toContain("{{");
  expect(text).not.toContain("Société exemple");

  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Gérer les modèles du cabinet" })
    .click();
  await modal
    .getByRole("combobox", { name: "Trame à adapter" })
    .selectOption({ label: name + " · v1" });
  await expect(modal.getByLabel("Texte de la rubrique").first()).toHaveValue(
    "Mandat confié par {{Mandant}}.",
  );
  await modal
    .getByLabel("Texte de la rubrique")
    .first()
    .fill("Mandat confirmé par {{Mandant}}.");
  await modal.getByRole("button", { name: "Publier la version 2" }).click();
  await expect(card).toContainText("Cabinet · v2");
  expect(await savedWordText(api, title)).toBe(text);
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
    await expect(
      readerPage.getByRole("button", {
        name: "Modèles juridiques",
        exact: true,
      }),
    ).toBeDisabled();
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
