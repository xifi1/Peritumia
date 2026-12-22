import { openMatterSection } from "./matter-navigation";
import { cabinetTest as test, expect, seedModel } from "./fixtures";
import { DOMParser } from "@xmldom/xmldom";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import mammoth from "mammoth";
const headers = { "x-peritumia-client": "local" };

test("Réviser les bons paragraphes dans Word et enregistrer les marques de suivi", async ({
  page,
}) => {
  test.skip(
    process.env.CLAUSE_OFFICE_TEST !== "1",
    "Serveur Euro-Office de test requis.",
  );
  test.setTimeout(180000);
  const title = "Révision de deux passages";
  const response = await page.context().request.post("/api/drafts", {
    headers,
    data: {
      title,
      matterId: "",
      html: "<p>Premier passage</p><p>Délai commun</p><p>Délai commun</p><p>Fin du contrat</p>",
    },
  });
  expect(response.ok()).toBe(true);
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page.locator(".document-preview").filter({ hasText: title }).click();
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({ timeout: 90000 });
  const revise = page.getByRole("button", { name: "Réviser des passages" });
  await expect(revise).toBeEnabled({ timeout: 30000 });
  await revise.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Premier passage/).check();
  await dialog
    .getByLabel(/Délai commun/)
    .last()
    .check();
  await dialog.getByLabel(/Fin du contrat/).check();
  await dialog.getByRole("button", { name: "Réviser manuellement" }).click();
  const first = dialog.locator(".workshop-entry").first();
  await first.getByRole("button", { name: "Refuser" }).click();
  const second = dialog.locator(".workshop-entry").nth(1);
  await second.getByRole("textbox").fill("Délai de quinze jours");
  await second.getByRole("button", { name: "Accepter" }).click();
  await expect(second.getByRole("status")).toBeVisible({ timeout: 15000 });
  await dialog.getByLabel(/suivi des modifications/).uncheck();
  const third = dialog.locator(".workshop-entry").last();
  await third.getByRole("textbox").fill("Terme du contrat");
  await third.getByRole("button", { name: "Accepter" }).click();
  await expect(third.getByRole("status")).toBeVisible({ timeout: 15000 });
  await dialog.getByRole("button", { name: "Retour au document" }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter en Word" }).click();
  const path = (await (await pending).path())!;
  const doc = await JSZip.loadAsync(await readFile(path));
  const xml = await doc.file("word/document.xml")!.async("string");
  expect(xml).toContain("<w:ins ");
  expect(xml).toContain("<w:del ");
  const { value } = await mammoth.extractRawText({ path });
  expect(value).toMatch(
    /Premier passage\s+Délai commun\s+Délai de quinze jours\s+Terme du contrat/,
  );
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(
    page.getByText("Document enregistré", { exact: true }),
  ).toBeVisible({ timeout: 60000 });
});

test("Valider un extrait anonymisé, retrouver sa version et le retirer", async ({
  page,
}) => {
  const request = page.context().request;
  const matter = await (
    await request.post("/api/matters", {
      headers,
      data: {
        title: "Contrat de restitution",
        client: "Client Exemple",
        area: "Civil",
        visibility: "team",
      },
    })
  ).json();
  const title = "Annexe technique";
  const response = await request.post("/api/drafts", {
    headers,
    data: {
      title,
      matterId: matter.id,
      html: "<p>Client Exemple rend le matériel à Mme Fictive sous quinze jours. Contact : client@example.test</p>",
    },
  });
  expect(response.ok()).toBe(true);
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  const history = page.getByRole("dialog", { name: "Historique du document" });
  await page.getByRole("button", { name: "Historique de " + title }).click();
  await history
    .getByRole("button", { name: "Ajouter un extrait à la mémoire" })
    .click();
  const review = page.getByRole("dialog", {
    name: "Valider un extrait anonymisé",
  });
  await review.getByLabel("Titre générique").fill("Restitution du matériel");
  await review.getByLabel("Autres éléments à masquer").fill("Mme Fictive");
  await review.getByRole("button", { name: "Vérifier le masquage" }).click();
  await expect(review).toContainText(
    "[client] rend le matériel à [confidentiel]",
  );
  await expect(review).not.toContainText("client@example.test");
  const publish = review.getByRole("button", {
    name: "Valider et publier l’extrait",
  });
  await expect(publish).toBeDisabled();
  await review.getByRole("checkbox").check();
  await publish.click();
  await expect(
    history.getByText("Extrait validé et ajouté à la mémoire de l’espace."),
  ).toBeVisible();
  await history.getByRole("button", { name: "Fermer", exact: true }).click();
  const open = () =>
    page.getByRole("button", { name: "Mémoire du cabinet" }).click();
  await open();
  const library = page.getByRole("dialog", { name: "Mémoire du cabinet" });
  await library
    .getByLabel("Rechercher un extrait")
    .fill("materiel restitution");
  await expect(library).toContainText("[courriel]");
  await library
    .getByRole("button", { name: "Ouvrir la version source" })
    .click();
  await expect(history.locator(".version-preview")).toContainText(
    "Client Exemple",
  );
  await history.getByRole("button", { name: "Fermer", exact: true }).click();
  await open();
  await page.setViewportSize({ width: 390, height: 844 });
  await library.getByRole("button", { name: "Retirer" }).click();
  expect(
    await library.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await library.getByRole("button", { name: "Confirmer le retrait" }).click();
  await expect(library).toContainText("Aucun extrait disponible");
});

test("Chronométrer, reprendre et valider avant de décompter le budget", async ({
  page,
}) => {
  const request = page.context().request;
  const matter = await (
    await request.post("/api/matters", {
      headers,
      data: {
        title: "Dossier chronométré",
        client: "Client Fictif",
        area: "Civil",
        visibility: "team",
      },
    })
  ).json();
  await request.post("/api/drafts", {
    headers,
    data: {
      title: "Note de synthèse",
      matterId: matter.id,
      html: "<p>Annexe</p>",
    },
  });
  await page.goto("/app");
  const open = async () => {
    await page
      .getByRole("button", { name: "Mes dossiers", exact: true })
      .click();
    await page.getByRole("button", { name: /Dossier chronométré/ }).click();
    await openMatterSection(page, "honoraires");
  };
  await open();
  const panel = page.getByRole("region", { name: "Honoraires du dossier" });
  await panel
    .getByRole("button", { name: "Budget et tarifs horaires" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Budget du dossier/).fill("100");
  await dialog
    .getByLabel(/Tarif horaire de/)
    .first()
    .fill("240");
  await dialog.getByRole("button", { name: "Enregistrer les tarifs" }).click();
  await panel.getByRole("button", { name: "Démarrer un minuteur" }).click();
  await expect(dialog.getByLabel("Libellé à vérifier")).toHaveValue(
    "Rédaction · Note de synthèse",
  );
  await dialog.getByRole("button", { name: "Lancer le minuteur" }).click();
  await expect(page.locator(".workshop-timer")).toBeVisible();
  await page.reload();
  await open();
  await page.locator(".workshop-timer").click();
  await dialog.getByRole("button", { name: /Mettre en pause/ }).click();
  await dialog.getByRole("button", { name: "Reprendre" }).click();
  await dialog.getByRole("button", { name: /Mettre en pause/ }).click();
  await dialog.getByLabel("Durée à retenir en minutes").fill("30");
  await expect(dialog).toContainText("Cette diligence dépasserait le budget");
  const statement = await (
    await request.get("/api/matters/" + matter.id + "/fees", { headers })
  ).json();
  expect(statement.entries).toHaveLength(0);
  await dialog
    .getByRole("button", { name: "Valider et ajouter au relevé" })
    .click();
  await expect(panel).toContainText("Budget dépassé");
  await expect(panel).toContainText("30 min");
  await expect(panel).toContainText("120,00");
  await expect(page.locator(".workshop-timer")).toHaveCount(0);
});

test("IA simulée · contrôler les destinations et refuser un remplacement après modification du passage", async ({
  page,
}) => {
  test.skip(
    process.env.CLAUSE_OFFICE_TEST !== "1",
    "Serveur Euro-Office de test requis.",
  );
  test.setTimeout(180000);
  const title = "Correction ciblée";
  const client = 'Atelier "du Sud"';
  const notice = "Vérifiez les références juridiques.";
  await seedModel(page, "openai", "modele-fictif");
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.keys.openai.team = true;
    await route.fulfill({ response, json: data });
  });
  let selected: string[] = [];
  await page.route("**/api/chat", async (route) => {
    const passages = JSON.parse(route.request().postDataJSON().editorText) as {
      id: number;
      text: string;
    }[];
    selected = passages.map((p) => p.text);
    const answer = [...passages].reverse().map((p) => ({
      ...p,
      text: p.text.replace(client, "⟦CLIENT_07⟧") + " modifié",
    }));
    await route.fulfill({
      contentType: "application/x-ndjson",
      body:
        JSON.stringify({
          type: "done",
          message: {
            role: "assistant",
            content: JSON.stringify(answer),
            notices: "> " + notice,
          },
        }) + "\n",
    });
  });
  const response = await page.context().request.post("/api/drafts", {
    headers,
    data: {
      title,
      matterId: "",
      html: `<p>Premier article</p><p>Secret hors sélection</p><p>Second article · ${client}</p>`,
    },
  });
  expect(response.ok()).toBe(true);
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page.locator(".document-preview").filter({ hasText: title }).click();
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({ timeout: 90000 });
  const revise = page.getByRole("button", { name: "Réviser des passages" });
  await expect(revise).toBeEnabled({ timeout: 30000 });
  await revise.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Premier article/).check();
  await dialog.getByLabel(/Second article/).check();
  await dialog.getByLabel(/Consigne pour les passages/).fill("Clarifier");
  await dialog
    .getByRole("button", { name: "Demander une proposition" })
    .click();
  await dialog.getByLabel("Texte à masquer").fill(client);
  await dialog.getByLabel("Pseudonyme", { exact: true }).fill("CLIENT_07");
  await dialog.getByRole("button", { name: "Appliquer partout" }).click();
  await expect(dialog).toContainText("Second article · ⟦CLIENT_07⟧");
  await page.getByRole("button", { name: "Confirmer l’envoi" }).click();
  const compare = page.getByRole("button", { name: "Comparer avant et après" });
  await expect(compare).toBeEnabled();
  expect(selected).toEqual(["Premier article", "Second article · " + client]);
  await expect(
    page.getByRole("note", { name: /Points à vérifier/ }),
  ).toContainText(notice);
  await page
    .getByRole("button", { name: "Rétablir les noms avant de comparer" })
    .click();
  // A user edits the source while the model's revision is waiting for review.
  const bridge = page
    .frames()
    .find((frame) => frame.url().includes("/office-bridge/"))!;
  await bridge.evaluate(
    () =>
      new Promise((resolve) =>
        (window as any).Asc.plugin.callCommand(
          new Function(
            "Api.GetDocument().GetAllParagraphs()[0].AddText(' corrigé');",
          ),
          false,
          true,
          resolve,
        ),
      ),
  );
  await compare.click();
  await expect(dialog.getByRole("note")).toContainText(notice);
  const first = dialog.locator(".workshop-entry").first();
  await expect(first.getByRole("textbox")).toHaveValue(
    "Premier article modifié",
  );
  await first.getByRole("button", { name: "Accepter" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Le passage a changé");
  const second = dialog.locator(".workshop-entry").last();
  await expect(second.getByRole("textbox")).toHaveValue(
    "Second article · " + client + " modifié",
  );
  await second.getByRole("button", { name: "Accepter" }).click();
  await expect(second.getByRole("status")).toBeVisible();
  await dialog.getByRole("button", { name: "Enregistrer la version" }).click();
  await expect(
    page.getByText("Document enregistré", { exact: true }),
  ).toBeVisible({ timeout: 60000 });
  // Check the saved Word text, not just the proposal shown before insertion.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter en Word" }).click();
  const path = (await (await download).path())!;
  const { value } = await mammoth.extractRawText({ path });
  const original = "Second article · " + client;
  expect(value.trim().split(/\n+/)).toEqual([
    "Premier article corrigé",
    "Secret hors sélection",
    original + " modifié",
  ]);
  // An empty insertion tag and untracked new text would look the same
  // in the current document, but rejecting the changes could not restore it.
  const archive = await JSZip.loadAsync(await readFile(path));
  const xml = new DOMParser().parseFromString(
    await archive.file("word/document.xml")!.async("string"),
    "application/xml",
  );
  const marked = (tag: string) =>
    Array.from(
      xml.getElementsByTagNameNS(
        "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
        tag,
      ),
      (element) => element.textContent,
    ).join("");
  expect(marked("del")).toBe(original);
  expect(marked("ins")).toBe(original + " modifié");
});
