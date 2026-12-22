import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import mammoth from "mammoth";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { cabinetTest as test, expect, seedModel } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import { litigationDocumentTemplates } from "../../shared/litigation-document-templates";
import { mockCustomAI } from "../helpers/mock-custom-ai";

test("Le catalogue permet de retrouver les nouvelles trames par métier", async ({
  page,
}) => {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await expect(page.locator(".workflow-count")).toHaveText("45 modèles");
  const search = page.getByLabel("Rechercher un modèle");
  const cases = [
    {
      category: "Contentieux",
      count: 16,
      query: "declaration de creance",
      title: "Déclaration de créance",
    },
    {
      category: "Contrats",
      count: 15,
      query: "licence de logiciel",
      title: "Contrat de licence de logiciel",
    },
    {
      category: "Conseil",
      count: 14,
      query: "acces aux donnees personnelles",
      title: "Réponse à une demande d’accès aux données personnelles",
    },
  ];
  for (const { category, count, query, title } of cases) {
    await search.fill("");
    await page.getByRole("button", { name: category, exact: true }).click();
    await expect(page.locator(".workflow-count")).toHaveText(
      count + " modèles sur 45",
    );
    await search.fill(query);
    await page
      .getByRole("button")
      .filter({ has: page.getByRole("heading", { name: title, exact: true }) })
      .click();
    const form = page.getByRole("dialog", { name: title, exact: true });
    await form
      .getByText("Consulter le plan du modèle", { exact: true })
      .click();
    await expect(form.locator(".workflow-plan li").first()).toBeVisible();
    await expect(
      form.getByRole("button", { name: "Créer une trame Word" }),
    ).toBeVisible();
    await form.getByRole("button", { name: "Fermer", exact: true }).click();
  }
});

test("Lettre de mission avec IA simulée, seul le projet sans remarques passe dans l’éditeur", async ({
  page,
}) => {
  const recipient = "Anne Saule";
  const plan = "Plan proposé pour ⟦Client A⟧.";
  const body = "Bonjour ⟦Client A⟧, nous examinerons votre bail.";
  const notices = "Vérifier la référence des honoraires avant signature.";
  const invalid = "La réponse ne distingue pas le projet des commentaires.";
  const retry = "Rédige une nouvelle version complète du document en 150 mots maximum.";
  let attempts = 0;
  await seedModel(page, "openai", "modele-fictif");
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.keys.openai.team = true;
    await route.fulfill({ response, json });
  });
  await page.route("**/api/chat", async (route) => {
    expect(route.request().method()).toBe("POST");
    const { workflow, review } = route.request().postDataJSON();
    expect(workflow.templateId).toBe("lettre-mission");
    expect(review.aliases).toEqual([
      { original: recipient, alias: "Client A" },
    ]);
    const stage = !workflow.planApproved
      ? "plan"
      : ++attempts === 1
        ? "invalid"
        : "draft";
    await route.fulfill({
      contentType: "application/x-ndjson",
      body:
        JSON.stringify({
          type: "done",
          message: {
            role: "assistant",
            content: { plan, invalid: "Réponse incomplète.", draft: body }[
              stage
            ],
            documentStage: stage,
            documentRetry: stage === "invalid" ? retry : undefined,
            notices:
              stage === "invalid"
                ? invalid
                : stage === "draft"
                  ? notices
                  : undefined,
            privateAliases: review.aliases,
          },
        }) + "\n",
    });
  });

  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/app");
  await button("Modèles juridiques").click();
  await page
    .getByRole("button", { name: /Conseil · Rédaction Lettre de mission/ })
    .click();
  const form = page.getByRole("dialog", { name: "Lettre de mission" });
  const answers = {
    Destinataire: recipient,
    "Date de la lettre": "17 juin 2027",
    "Objet de la mission": "Examen du bail",
    "Périmètre de l’intervention": "Clauses de renouvellement",
    "Travaux et livrables prévus": "Note de synthèse",
    "Référence et conditions d’honoraires": "Forfait selon accord B-42",
    "Prochaine démarche": "Transmettre le bail",
    "Avocat signataire": "Me Érable",
  };
  for (const [label, value] of Object.entries(answers))
    await form.getByLabel(label).fill(value);
  await form.getByLabel("Valider le plan d’abord").check();
  await button("Préparer avec l’IA").click();
  await button("Envoyer la demande").click();
  const review = page.getByRole("dialog", {
    name: "Relire avant l’envoi à l’IA",
  });
  await expect(review).toBeVisible();
  await review.getByLabel("Texte à masquer").fill(recipient);
  await review.getByLabel("Pseudonyme", { exact: true }).fill("Client A");
  await button("Appliquer partout").click();
  await button("Confirmer l’envoi").click();

  const open = button("Ouvrir dans l’éditeur");
  const restore = button("Ouvrir avec les noms rétablis");
  await expect(page.getByText(plan, { exact: true })).toBeVisible();
  await expect(open).toHaveCount(0);
  await expect(restore).toHaveCount(0);
  await button("Valider le plan et rédiger").click();
  await button("Confirmer l’envoi").click();
  await expect(page.getByText(invalid, { exact: true })).toBeVisible();
  await expect(open).toHaveCount(0);
  await expect(restore).toHaveCount(0);
  await button("Préparer une correction").click();
  await expect(page.getByLabel("Votre demande juridique")).toHaveValue(retry);
  await expect(page.getByLabel("Votre demande juridique")).toBeFocused();
  expect(attempts).toBe(1);
  await button("Envoyer la demande").click();
  await expect(review).toContainText(retry);
  expect(attempts).toBe(1);
  await button("Confirmer l’envoi").click();
  await expect(page.getByText(body, { exact: true })).toBeVisible();
  await expect(page.getByText(notices)).toBeVisible();
  await expect(open).toBeVisible();
  const draft = page.waitForRequest("**/api/drafts");
  await restore.click();
  expect((await draft).postDataJSON().html).toBe(
    "<p>Bonjour Anne Saule, nous examinerons votre bail.</p>",
  );
  await expect(page.getByLabel("Titre du document")).toHaveValue(
    "Lettre de mission",
  );
});

for (const edit of [false, true])
  test(`Raccourcir un plan de 124 mots puis valider l’original · ${edit ? "demande modifiée conservée" : "préremplissage effacé"}`, async ({
    page,
  }) => {
    const plan = "Préciser les travaux prévus. ".repeat(31).trim();
    const mock = await mockCustomAI(plan);
    try {
      const configured = await page.request.post("/api/keys", {
        headers: { "x-peritumia-client": "local" },
        data: { provider: "ollama", baseUrl: mock.url },
      });
      expect(configured.ok()).toBeTruthy();
      await seedModel(page, "ollama", "local-test-model");
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await page.goto("/app");
      await button("Modèles juridiques").click();
      await page
        .getByRole("button", { name: /Conseil · Rédaction Lettre de mission/ })
        .click();
      const form = page.getByRole("dialog", { name: "Lettre de mission" });
      await expect(form).toBeVisible();
      for (const field of await form
        .locator(".workflow-fields :required")
        .all())
        await field.fill("Examen du bail fictif");
      await form.getByLabel("Valider le plan d’abord").check();
      await button("Préparer avec l’IA").click();
      await button("Envoyer la demande").click();
      await button("Confirmer l’envoi").click();

      await page.setViewportSize({ width: 390, height: 844 });
      const answer = page.locator(".message.assistant");
      await expect(answer.getByRole("note")).toContainText(/124 mots.*120/s);
      await button("Raccourcir le plan").click();
      const prompt = page.getByLabel("Votre demande juridique");
      await expect(prompt).toHaveValue(/Limite le plan à 120 mots/);
      await expect(prompt).toBeFocused();
      expect(mock.requests).toHaveLength(1);

      const preview = page.waitForRequest("**/api/chat/preview");
      await button("Envoyer la demande").click();
      expect((await preview).postDataJSON().workflow.planApproved).toBe(false);
      const review = page.getByRole("dialog", {
        name: "Relire avant l’envoi à l’IA",
      });
      await expect(review).toContainText("Limite le plan à 120 mots");
      await button("Revenir sans envoyer").click();
      await expect(review).toHaveCount(0);
      await expect(answer.getByText(plan, { exact: true })).toBeVisible();
      await expect(button("Valider le plan et rédiger")).toBeEnabled();
      expect(mock.requests).toHaveLength(1);
      const next = edit
        ? (await prompt.inputValue()) + " Autre point à contrôler."
        : "";
      if (edit) await prompt.fill(next);
      await button("Valider le plan et rédiger").click();
      await expect(review).not.toContainText("Limite le plan à 120 mots");
      await button("Confirmer l’envoi").click();
      await expect(page.locator(".message.assistant")).toHaveCount(2);
      await expect(prompt).toHaveValue(next);
      expect(mock.requests).toHaveLength(2);
    } finally {
      await mock.close();
    }
  });

test("Enregistrer une lettre de mission temporaire, la rouvrir et vérifier les réponses dans Word et le PDF", async ({
  page,
}, info) => {
  test.skip(process.env.CLAUSE_OFFICE_TEST !== "1", "Euro-Office requis.");
  test.setTimeout(180000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const title = "Mission Atelier – lot 42";
  const calls: string[] = [];
  await page.route(/\/api\/chat(?:\/preview)?$/, (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  const answers = {
    Destinataire: 'Atelier "du Sud" & associés',
    "Date de la lettre": "17 juin 2027",
    "Objet de la mission": "Vérifier le lot <B> et les plans annexés",
    "Périmètre de l’intervention": "Contrôle de la référence [Bon.pdf, p. 2].",
    "Travaux et livrables prévus": "Note **interne** et tableau des écarts",
    "Référence et conditions d’honoraires": "Accord F-$&-12 pour 1 240,50 €",
    "Prochaine démarche": "Obtenir le plan définitif",
    "Avocat signataire": "Me Élodie d'Orme",
  };
  await page.goto("/app");
  await button("Modèles juridiques").click();
  await page
    .getByRole("button", { name: /Conseil · Rédaction Lettre de mission/ })
    .click();
  const form = page.getByRole("dialog", { name: "Lettre de mission" });
  await form.getByLabel("Session temporaire").check();
  for (const [label, value] of Object.entries(answers))
    await form.getByLabel(label).fill(value);
  await button("Créer une trame Word").click();
  await expect(page.getByLabel("Titre du document")).toHaveValue(
    "Lettre de mission — trame",
  );
  await expect(button("Enregistrer")).toBeEnabled({ timeout: 90000 });
  await expect(button("Historique du document")).toBeDisabled();
  const state = await page.request.get("/api/state", {
    headers: { "x-peritumia-client": "local" },
  });
  expect((await state.json()).drafts).toEqual([]);
  await page.getByLabel("Titre du document").fill(title);
  await button("Enregistrer").click();
  await expect(button("Historique du document")).toBeEnabled({
    timeout: 30000,
  });

  // A fresh page rules out exporting a copy that exists only in the open editor.
  await page.reload();
  await button("Mes documents").click();
  await button("Ouvrir " + title).click();
  const exportWord = button("Exporter en Word");
  await expect(exportWord).toBeEnabled({ timeout: 90000 });
  const download = page.waitForEvent("download");
  await exportWord.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(title + ".docx");
  const path = info.outputPath("mission.docx");
  await file.saveAs(path);
  const { value: text } = await mammoth.extractRawText({ path });
  expect(text).toContain("Destinataire — " + answers.Destinataire);
  for (const value of Object.values(answers))
    expect(text.split(value)).toHaveLength(2);
  expect(text).not.toMatch(/référence indisponible|\[À COMPLÉTER\]|\{\{/u);

  const pdfDownload = page.waitForEvent("download");
  await button("Exporter en PDF").click();
  const pdfFile = await pdfDownload;
  expect(pdfFile.suggestedFilename()).toBe(title + ".pdf");
  const pdfPath = info.outputPath("mission.pdf");
  await pdfFile.saveAs(pdfPath);
  const task = getDocument({
    data: new Uint8Array(await readFile(pdfPath)),
    useSystemFonts: true,
  });
  try {
    const pdf = await task.promise;
    let content = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const { items } = await (await pdf.getPage(i)).getTextContent();
      content += items.map((item) => ("str" in item ? item.str : "")).join("");
    }
    // PDF layout may split words or add line breaks.
    expect(content.replace(/\s/gu, "")).toBe(text.replace(/\s/gu, ""));
  } finally {
    await task.destroy();
  }
  expect(calls).toEqual([]);
});

test("Exporter une déclaration de créance avec son solde et ses justificatifs", async ({
  page,
}) => {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page.getByLabel("Rechercher un modèle").fill("declaration de creance");
  await page
    .getByRole("button", {
      name: /Contentieux · Rédaction Déclaration de créance/,
    })
    .click();
  const form = page.getByRole("dialog", { name: "Déclaration de créance" });
  const answers = {
    "Mandataire ou liquidateur destinataire":
      "Me Érable, mandataire judiciaire",
    "Débiteur et jugement d’ouverture":
      "Société des Pins, jugement fictif du 2 décembre, dossier F-26",
    "Créancier et représentant": "Ateliers du Lac, représentés par Mme Saule",
    "Origine et preuve de la créance": "Facture F-92 et bon de livraison B-45",
    "Décompte au jour de l’ouverture":
      "Principal 8 400 €, acompte 2 000 €, solde échu 6 400 €.",
    "Devise et conversion en euros": "Créance libellée en euros",
    "Intérêts déclarés": "Aucun intérêt réclamé",
    "Sûretés et privilèges invoqués": "Aucune sûreté invoquée",
    "Litige sur la créance":
      "Aucune instance en cours au jour de la déclaration",
    "Bordereau des pièces justificatives":
      "Pièce 1 – Facture F-92. Pièce 2 – Bon de livraison B-45.",
    "Certification ou titre exécutoire":
      "Le créancier certifie sincère la présente déclaration.",
    "Lieu, date et signature": "Lyon, le 11 décembre 2026, Mme Saule",
  };
  for (const [label, value] of Object.entries(answers))
    await form.getByLabel(label).fill(value);
  await form.getByRole("button", { name: "Créer une trame Word" }).click();
  await expect(page.getByLabel("Titre du document")).toHaveValue(
    "Déclaration de créance — trame",
  );
  await page
    .getByRole("button", { name: "Historique du document", exact: true })
    .click();
  const history = page.getByRole("dialog", { name: "Historique du document" });
  const download = page.waitForEvent("download");
  await history
    .getByRole("button", { name: "Télécharger cette version" })
    .click();
  const file = await download;
  const { value: text } = await mammoth.extractRawText({
    path: (await file.path())!,
  });
  for (const value of Object.values(answers)) expect(text).toContain(value);
  expect(text).not.toMatch(/Fiche de préparation|\[À COMPLÉTER\]|\{\{/u);
});

test("Retrouver les six trames et consigner une recette avec réserves", async ({
  page,
}) => {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  const search = page.getByLabel("Rechercher un modèle");
  for (const [category, query, title] of [
    ["Contentieux", "renvoi d'audience", "Demande de renvoi d’audience"],
    [
      "Contentieux",
      "transmission d'une decision",
      "Lettre de transmission d’une décision au client",
    ],
    ["Conseil", "mandat special", "Mandat spécial de représentation"],
    ["Conseil", "fin de mission", "Lettre de fin de mission"],
    ["Contrats", "accord transactionnel", "Protocole d’accord transactionnel"],
    ["Contrats", "proces verbal de recette", "Procès-verbal de recette"],
  ]) {
    await page.getByRole("button", { name: category, exact: true }).click();
    await search.fill(query);
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
  }
  await page
    .getByRole("button", {
      name: /Contrats · Rédaction Procès-verbal de recette/,
    })
    .click();
  const form = page.getByRole("dialog", { name: "Procès-verbal de recette" });
  const answers = {
    "Références contractuelles de la recette":
      "Commande fictive 12, lot B, article 7",
    "Date et conditions de la vérification": "11 décembre, plateforme de test",
    "Parties et personnes présentes":
      "La cliente et le prestataire, représentés par leurs chefs de projet",
    "Livrables présentés à la recette": "Module de facturation, version 2.4",
    "Critères et résultats par livrable":
      "Le calcul de TVA est conforme. Le PDF omet le numéro de commande.",
    "Décision de recette et périmètre":
      "La cliente accepte le lot B avec une réserve.",
    "Réserves et observations": "Réserve R1 sur le PDF de facture.",
    "Corrections et vérifications à venir":
      "Le prestataire corrigera le PDF avant un nouvel essai du lot B.",
  };
  for (const [label, value] of Object.entries(answers))
    await form.getByLabel(label).fill(value);
  await form.getByRole("button", { name: "Créer une trame Word" }).click();
  await expect(page.getByLabel("Titre du document")).toHaveValue(
    "Procès-verbal de recette — trame",
  );
  await page
    .getByRole("button", { name: "Historique du document", exact: true })
    .click();
  const preview = page
    .getByRole("dialog", { name: "Historique du document" })
    .locator(".version-preview pre");
  for (const value of Object.values(answers))
    await expect(preview).toContainText(value);
  await expect(preview).toContainText("[À COMPLÉTER]");
});

test("Le cabinet prépare un dire, télécharge sa première version Word et reprend ses justificatifs", async ({
  page,
}) => {
  const marker = randomUUID().slice(0, 8);
  const title = "Expertise des Aulnes " + marker;
  const matterResponse = await page.context().request.post("/api/matters", {
    headers: { "x-peritumia-client": "local" },
    data: { title, client: "Mme Cèdre", area: "Civil", visibility: "team" },
  });
  expect(matterResponse.ok(), await matterResponse.text()).toBe(true);
  const matter = await matterResponse.json();
  const model = litigationDocumentTemplates.find(
    (t) => t.id === "dire-expert",
  )!;
  const answers: Record<string, string> = {
    "Expert destinataire": "Mme Elsa Rivage",
    "Affaire et référence de l’expertise": "Cèdre / Bois · EXP-" + marker,
    "Avocat et partie représentée": "Me Léon Saule pour Mme Cèdre",
    "Date du dire": "11 décembre 2026",
    "Objet du dire": "Écart de surface sur le devis de reprise",
    "Point de mission concerné":
      "Évaluer la surface de la paroi nord selon le relevé contradictoire.",
    "Constat ou document discuté":
      "La note du 7 décembre retient huit mètres carrés.",
    "Rappel des observations antérieures":
      "Notre précédent dire signale une erreur sur la profondeur de la niche.",
    "Observations techniques de la partie":
      "Le relevé du géomètre indique une profondeur de quarante centimètres.",
    "Questions et vérifications sollicitées":
      "Quelle surface obtenez-vous après prise en compte de cette profondeur ?",
    "Pièces citées et annexes": "Relevé de la paroi nord joint au dire.",
    "Destinataires en copie": "Me Paul Rivière, conseil de la société Bois",
  };
  const chatCalls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/chat") chatCalls.push(r.method());
  });
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page.getByLabel("Rechercher un modèle").fill("Dire à expert");
  await page
    .getByRole("button", { name: /Contentieux · Rédaction Dire à expert/ })
    .click();
  const form = page.getByRole("dialog", { name: "Dire à expert", exact: true });
  await form.getByLabel("Dossier de travail").selectOption(matter.id);
  await form
    .getByText("Pièces attendues du modèle (2)", { exact: true })
    .click();
  await form
    .getByRole("button", { name: "Suivre ces justificatifs dans le dossier" })
    .click();
  await expect(
    form.getByRole("button", { name: "Liste ajoutée au dossier" }),
  ).toBeDisabled();
  for (const [label, value] of Object.entries(answers))
    await form.getByLabel(label).fill(value);
  await form.getByRole("button", { name: "Créer une trame Word" }).click();
  await expect(page.getByLabel("Titre du document")).toHaveValue(
    "Dire à expert — trame",
  );
  await page
    .getByRole("button", { name: "Historique du document", exact: true })
    .click();
  const history = page.getByRole("dialog", {
    name: "Historique du document",
    exact: true,
  });
  await expect(
    history.getByRole("button", { name: /Version 1 · actuelle/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(history.locator(".version-preview pre")).toContainText(
    answers["Affaire et référence de l’expertise"],
  );
  const pendingDownload = page.waitForEvent("download");
  await history
    .getByRole("button", { name: "Télécharger cette version" })
    .click();
  const file = await pendingDownload;
  expect(file.suggestedFilename()).toBe("version-1.docx");
  const { value: text } = await mammoth.extractRawText({
    path: (await file.path())!,
  });
  for (const value of Object.values(answers))
    expect(text.split(value)).toHaveLength(2);
  for (const section of model.sections) {
    expect(text).toContain(section.title);
    expect(text).not.toContain(section.instruction);
  }
  expect(text).not.toMatch(
    /Fiche de préparation|\[À COMPLÉTER\]|\{\{|aucune recherche juridique/,
  );
  expect(chatCalls).toEqual([]);

  await history.getByRole("button", { name: "Fermer", exact: true }).click();
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "client");
  const followup = page.getByRole("region", { name: "Suivi client" });
  const [first, second] = model.expectedPieces!;
  await expect(followup.getByText(first, { exact: true })).toBeVisible();
  await expect(followup.getByText(second, { exact: true })).toBeVisible();
  await followup
    .getByRole("button", { name: "Marquer reçu " + first, exact: true })
    .click();
  await expect(
    followup.getByText("1 sur 2 reçues", { exact: true }),
  ).toBeVisible();
  await followup
    .getByRole("button", { name: "Reprendre la liste d’un modèle" })
    .click();
  const collect = page.getByRole("dialog", {
    name: "Reprendre la liste d’un modèle",
  });
  await collect.getByLabel("Modèle de collecte").selectOption(model.id);
  await collect
    .getByRole("button", { name: "Ajouter les pièces au suivi" })
    .click();
  await expect(collect).toHaveCount(0);
  await expect(
    followup.getByText("1 sur 2 reçues", { exact: true }),
  ).toBeVisible();
  await expect(
    followup.getByRole("button", {
      name: "Remettre en attente " + first,
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    followup.getByRole("button", {
      name: "Marquer reçu " + second,
      exact: true,
    }),
  ).toBeVisible();
});
