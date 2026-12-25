import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { APIRequestContext } from "@playwright/test";
import JSZip from "jszip";
import type { Clause, ClauseText } from "../../shared/clauses";
import { findWorkflow } from "../../shared/workflows";
import { test, expect } from "./fixtures";

const headers = { "x-peritumia-client": "local" };

async function saveClauseDraft(
  api: APIRequestContext,
  variant: Pick<ClauseText, "title" | "family" | "body">,
  previous?: Clause,
): Promise<Clause> {
  const id = previous?.id ?? randomUUID();
  const draft = await api.post("/api/clauses/drafts", {
    headers,
    data: {
      id,
      expected: previous?.stamp ?? null,
      content: {
        ...variant,
        contract: "Prestation de services",
        party: "Client",
        guidance: "Consigne interne réservée au cabinet.",
      },
    },
  });
  expect(draft.ok(), await draft.text()).toBe(true);
  return draft.json();
}

async function publish(
  api: APIRequestContext,
  variant: Pick<ClauseText, "title" | "family" | "body">,
  previous?: Clause,
): Promise<Clause> {
  const draft = await saveClauseDraft(api, variant, previous);
  const publication = await api.post("/api/clauses/publish", {
    headers,
    data: { id: draft.id, expected: draft.stamp },
  });
  expect(publication.ok(), await publication.text()).toBe(true);
  return publication.json();
}

test("Assembler un contrat pour un dossier conserve les valeurs partagées et les publications choisies dans Word", async ({
  page,
  context,
}) => {
  if (process.env.CLAUSE_OFFICE_TEST === "1") test.setTimeout(180000);
  const api = context.request;
  const matterResponse = await api.post("/api/matters", {
    headers,
    data: {
      title: "Refonte du catalogue",
      client: "Atelier Boréal",
      area: "Contrats",
    },
  });
  expect(matterResponse.ok(), await matterResponse.text()).toBe(true);
  const matter = await matterResponse.json();
  const acceptance = await publish(api, {
    title: "Recette par le responsable du projet",
    family: "Livraison et recette",
    body: "Le livrable est remis à {{Contact projet}} pour vérification.",
  });
  const billing = await publish(api, {
    title: "Facturation à la livraison",
    family: "Prix",
    body: "Une copie de la facture est envoyée à {{Contact projet}}.",
  });
  const handover = await publish(api, {
    title: "Réversibilité du catalogue",
    family: "Fin de contrat",
    body: "Les parties, {{Parties et qualité}}, conviennent d’une restitution au format {{Format}}.",
  });

  const aiCalls: string[] = [];
  page.on("request", (req) => {
    if (new URL(req.url()).pathname === "/api/chat") aiCalls.push(req.url());
  });
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: /Contrat de prestation de services/ })
    .click();
  const form = page.getByRole("dialog");
  await form
    .getByRole("button", { name: "Assembler avec le clausier" })
    .click();
  await form.getByLabel("Dossier de travail").selectOption(matter.id);
  const parties = "Atelier Boréal et Studio Aurore";
  const service = "Refonte du catalogue pièces détachées.";
  const price = "Deux jalons de 4 200 €.";
  await form.getByLabel("Parties et qualité").fill(parties);
  await form
    .getByLabel("Partie représentée et objectif")
    .fill("Accompagner le client lors de la recette.");
  await form.getByLabel("Prestation et livrables").fill(service);
  await form.getByLabel("Conditions économiques et calendrier").fill(price);
  // Select in reverse order to exercise the contract's prescribed order.
  await form
    .getByLabel("Réversibilité", { exact: true })
    .selectOption(handover.id);
  await form
    .getByLabel("Facturation", { exact: true })
    .selectOption(billing.id);
  await form.getByLabel("Recette", { exact: true }).selectOption(acceptance.id);
  await expect(form.getByLabel("Parties et qualité")).toHaveCount(1);
  const sharedContact = form.getByLabel("Contact projet", { exact: true });
  await expect(sharedContact).toHaveCount(1);
  const contact = "Léa <achats> & associés";
  await sharedContact.fill(contact);
  await form.getByLabel("Format", { exact: true }).fill("CSV");
  await page.setViewportSize({ width: 390, height: 844 });
  const preview = form.getByRole("complementary", {
    name: "Aperçu des clauses",
  });
  await expect(
    preview.getByRole("heading", { name: /Réversibilité du catalogue/ }),
  ).toBeVisible();
  expect(
    await form.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await page.setViewportSize({ width: 1440, height: 1000 });

  // The form remains open while the cabinet publishes another revision.
  const updated = await publish(
    api,
    {
      title: acceptance.title,
      family: acceptance.family,
      body: "Une seconde lecture par {{Direction technique}} est exigée.",
    },
    acceptance,
  );
  expect(updated.revision).toBe(2);
  const generated = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/drafts/assemble" &&
      response.request().method() === "POST",
  );
  await form.getByRole("button", { name: "Créer le contrat Word" }).click();
  const response = await generated;
  expect(response.ok(), await response.text()).toBe(true);
  const draft = await response.json();
  const { inputDraft, workflowDraft } = response.request().postDataJSON();
  expect(inputDraft.revision).toBeGreaterThan(0);
  expect(workflowDraft.revision).toBeGreaterThan(0);
  for (const [prefix, submitted] of [
    ["assembly", inputDraft],
    ["workflow", workflowDraft],
  ] as const) {
    const stored = await api.get("/api/input-drafts", {
      headers,
      params: {
        userId: submitted.userId,
        workspaceId: submitted.workspaceId,
        matterId: matter.id,
        key: prefix + ":contrat-prestation",
      },
    });
    expect(await stored.json()).toEqual({
      revision: submitted.revision + 1,
      values: null,
    });
  }
  expect(draft.matterId).toBe(matter.id);
  await expect(page.getByLabel("Titre du document")).toHaveValue(draft.title);
  await page
    .getByRole("button", { name: "Historique du document", exact: true })
    .click();
  const history = page.getByRole("dialog", { name: "Historique du document" });
  await expect(
    history.getByRole("button", { name: /^Version 1 / }),
  ).toBeVisible();
  const downloading = page.waitForEvent("download");
  await history
    .getByRole("button", { name: "Télécharger cette version" })
    .click();
  const downloaded = await downloading;
  expect(downloaded.suggestedFilename()).toMatch(/\.docx$/);
  const archive = await JSZip.loadAsync(
    await readFile((await downloaded.path())!),
  );
  const documentXml = await archive.file("word/document.xml")!.async("string");
  const word = await page.evaluate((xml) => {
    const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const texts = (el: Element) =>
      Array.from(
        el.getElementsByTagNameNS(ns, "t"),
        (node) => node.textContent,
      ).join("");
    const controls = Array.from(
      doc.getElementsByTagNameNS(ns, "sdt"),
      (el) => ({
        tag: el.getElementsByTagNameNS(ns, "tag")[0]?.getAttributeNS(ns, "val"),
        text: texts(el),
      }),
    ).filter(({ tag }) => tag?.startsWith("pt-clause:"));
    return {
      controls,
      text: Array.from(doc.getElementsByTagNameNS(ns, "p"), texts).join("\n"),
    };
  }, documentXml);
  expect(word.controls).toEqual([
    {
      tag: `pt-clause:${acceptance.id}:1`,
      text: `Le livrable est remis à ${contact} pour vérification.`,
    },
    {
      tag: `pt-clause:${billing.id}:1`,
      text: `Une copie de la facture est envoyée à ${contact}.`,
    },
    {
      tag: `pt-clause:${handover.id}:1`,
      text: `Les parties, ${parties}, conviennent d’une restitution au format CSV.`,
    },
  ]);
  expect(word.text).toContain(service);
  expect(word.text).toContain(price);
  expect(word.text).not.toContain("seconde lecture");
  expect(word.text).not.toContain("Consigne interne");
  expect(word.text).not.toContain("{{");
  expect(aiCalls).toEqual([]);

  if (process.env.CLAUSE_OFFICE_TEST === "1") {
    await history.getByRole("button", { name: "Fermer", exact: true }).click();
    await expect(
      page.getByText("Euro-Office connecté", { exact: true }),
    ).toBeVisible({ timeout: 90000 });
    await page.getByRole("button", { name: "Clausier", exact: true }).click();
    const library = page.getByRole("dialog");
    await library.getByRole("button", { name: "Dans ce document" }).click();
    await expect(
      library.getByText("Version insérée · v1", { exact: true }),
    ).toHaveCount(3);
    const inserted = library.getByRole("article").filter({
      has: page.getByRole("heading", { name: acceptance.title }),
    });
    await expect(
      inserted.getByText("Comparer avec la version 2"),
    ).toBeVisible();
    await expect(
      inserted.getByText(word.controls[0].text, { exact: true }),
    ).toBeVisible();
  }
});

test("Reprendre l’accord de confidentialité préserve les trois rubriques et les révisions choisies", async ({
  page,
  context,
}) => {
  const api = context.request;
  const template = findWorkflow("accord-confidentialite")!;
  const clauses = [];
  for (const label of ["Périmètre", "Durée", "Restitution"]) {
    clauses.push(
      await publish(api, {
        title: label + " du projet Boréal",
        family: "Variantes du cabinet",
        body: label + " retenu pour {{Nom du projet}}.",
      }),
    );
  }
  async function open() {
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Modèles juridiques", exact: true })
      .click();
    await page
      .getByRole("button", { name: /Accord de confidentialité/ })
      .click();
    await page
      .getByRole("button", { name: "Assembler avec le clausier" })
      .click();
  }
  const form = page.getByRole("dialog");
  await open();
  for (const [i, label] of ["Périmètre", "Durée", "Restitution"].entries()) {
    await form.getByLabel(label, { exact: true }).selectOption(clauses[i].id);
  }
  await form.getByLabel("Nom du projet", { exact: true }).fill("Boréal");
  const preview = form.getByRole("complementary", {
    name: "Aperçu des clauses",
  });
  await expect(
    preview.getByText("5. Durée et fin des échanges · Restitution"),
  ).toBeVisible();
  await expect(
    preview.getByText("Restitution retenu pour Boréal."),
  ).toBeVisible();
  await expect(
    form.getByText("Brouillon enregistré", { exact: false }).first(),
  ).toBeVisible();
  await publish(
    api,
    {
      ...clauses[2],
      body: "Version ultérieure : {{Nom du projet}}.",
    },
    clauses[2],
  );
  await open();
  await expect(form.getByLabel("Nom du projet", { exact: true })).toHaveValue(
    "Boréal",
  );
  await expect(
    preview.getByText("Restitution retenu pour Boréal."),
  ).toBeVisible();
  await expect(
    form.getByLabel("Restitution", { exact: true }).locator("option:checked"),
  ).toContainText("v1");
  for (const field of template.fields.filter((f) => f.required)) {
    await form.getByLabel(field.label).fill("Saisie " + field.id);
  }
  const generated = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/drafts/assemble" &&
      response.request().method() === "POST",
  );
  await form.getByRole("button", { name: "Créer le contrat Word" }).click();
  const response = await generated;
  expect(response.ok(), await response.text()).toBe(true);
  const document = await response.json();
  for (const clause of clauses)
    expect(document.html).toContain(`pt-clause:${clause.id}:1`);
  expect(document.html).not.toContain("Version ultérieure");
  await expect(page.getByLabel("Titre du document")).toHaveValue(
    document.title,
  );
});

test("Un brouillon ancien peut retirer les choix indisponibles, corriger un doublon et vider sa sélection", async ({
  page,
}) => {
  const clause = await publish(page.request, {
    title: "Recette du projet",
    family: "Livraison et recette",
    body: "Confirmation écrite.",
  });
  const { user, workspace } = await (
    await page.request.get("/api/auth/me", { headers })
  ).json();
  const params = {
    workspaceId: workspace.id,
    userId: user.id,
    key: "assembly:contrat-prestation",
    matterId: "",
  };
  const key = clause.id + ":1";
  const data = {
    ...params,
    revision: 0,
    values: {
      selectedIds: {
        recette: key,
        facturation: key,
        ancienne: randomUUID() + ":1",
      },
      inputs: [],
      choices: { party: "", position: "", slot: "", setId: "" },
    },
  };
  expect(
    (await page.request.post("/api/input-drafts", { headers, data })).ok(),
  ).toBe(true);
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: /Contrat de prestation de services/ })
    .click();
  const form = page.getByRole("dialog");
  await form
    .getByRole("button", { name: "Assembler avec le clausier" })
    .press("Enter");
  const create = form.getByRole("button", { name: "Créer le contrat Word" });
  const remove = form.getByRole("button", {
    name: "Retirer les choix indisponibles",
  });
  const receipt = form.getByLabel("Recette", { exact: true });
  await expect(remove).toBeVisible();
  await expect(create).toBeDisabled();
  await remove.press("Enter");
  await expect(remove).toHaveCount(0);
  await expect(receipt).toHaveValue(clause.id);
  await expect(create).toBeDisabled();
  await form.getByLabel("Facturation", { exact: true }).selectOption("");
  await expect(create).toBeEnabled();
  await receipt.selectOption("");
  await expect(create).toBeDisabled();
  await expect
    .poll(
      async () =>
        (
          await (
            await page.request.get("/api/input-drafts", { headers, params })
          ).json()
        ).values,
    )
    .toBeNull();
});

test("Sur mobile, un clausier sans publication conserve la préparation et la session temporaire ouvre une trame sans l’enregistrer", async ({
  page,
  context,
}) => {
  const api = context.request;
  const savedRequests: string[] = [];
  page.on("request", (req) => {
    const path = new URL(req.url()).pathname;
    if (
      req.method() === "POST" &&
      ["/api/drafts", "/api/drafts/assemble"].includes(path)
    ) {
      savedRequests.push(path);
    }
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app");
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: /Contrat de prestation de services/ })
    .click();
  const form = page.getByRole("dialog");
  const open = form.getByRole("button", { name: "Assembler avec le clausier" });
  const back = form.getByRole("button", { name: "Retour à la préparation" });
  const create = form.getByRole("button", { name: "Créer le contrat Word" });
  const empty = form.getByText(/Aucune clause publiée dans cet espace/);
  const service = form.getByLabel("Prestation et livrables");
  await service.fill("Refonte de la boutique");
  await open.click();
  await expect(empty).toBeVisible();
  const contextLine = form.getByText("Contrat de prestation de services", {
    exact: true,
  });
  await expect(contextLine).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    form.getByRole("button", { name: "Aperçu des clauses" }),
  ).toBeFocused();
  const reload = form.getByRole("button", {
    name: "Actualiser les règles et les publications",
  });
  await page.route(
    "**/api/clauses",
    (route) =>
      route.fulfill({
        status: 503,
        json: { error: "Clausier temporairement indisponible." },
      }),
    { times: 1 },
  );
  await reload.press("Enter");
  const alert = form.getByRole("alert");
  await expect(alert).toBeFocused();
  await expect(alert).toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(form.getByRole("button", { name: "Réessayer" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(reload).toBeFocused();
  await expect(reload).toBeInViewport();
  await expect(empty).toBeVisible();
  await expect(create).toBeDisabled();
  await expect(service).toHaveValue("Refonte de la boutique");
  await service.fill("Refonte de la boutique et reprise des commandes");
  await back.click();
  await expect(service).toHaveValue(
    "Refonte de la boutique et reprise des commandes",
  );

  const draft = await saveClauseDraft(api, {
    title: "Recette en attente de relecture",
    family: "Livraison et recette",
    body: "La recette est effectuée à deux.",
  });
  await open.click();
  await expect(empty).toBeVisible();
  await expect(form.getByText(draft.title, { exact: false })).toHaveCount(0);
  await expect(create).toBeDisabled();
  await back.click();
  await form
    .getByLabel("Parties et qualité")
    .fill("Atelier Boréal et Studio Aurore");
  await form
    .getByLabel("Partie représentée et objectif")
    .fill("Accompagner le client.");
  await form
    .getByLabel("Conditions économiques et calendrier")
    .fill("Prix forfaitaire de 5 000 €.");
  await form.getByLabel("Session temporaire").check();
  await expect(open).toBeDisabled();
  await expect(
    form.getByText(
      "Désactivez la session temporaire pour enregistrer un contrat assemblé.",
    ),
  ).toBeVisible();
  await form.getByRole("button", { name: "Créer une trame Word" }).click();
  await expect(page.getByLabel("Titre du document")).toHaveValue(
    "Contrat de prestation de services — trame",
  );
  const state = await api.get("/api/state", { headers });
  expect(state.ok()).toBe(true);
  expect((await state.json()).drafts).toEqual([]);
  expect(savedRequests).toEqual([]);
});
