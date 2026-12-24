import { openMatterSection } from "./matter-navigation";
import { test, expect, seedModel } from "./fixtures";
import mammoth from "mammoth";
import { readFile } from "node:fs/promises";
const headers = { "x-peritumia-client": "local" };
test("Dossier, import, éditeur, export et persistance", async ({
  page,
  request,
}) => {
  test.setTimeout(120000);
  await seedModel(page, "openai", "test-model");
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.keys.openai.personal = true;
    await route.fulfill({ response, json: data });
  });
  let editorContext = "";
  const notice = "Recherche complémentaire désactivée pour cet envoi.";
  await page.route("**/api/chat", async (route) => {
    editorContext = route.request().postDataJSON().editorText;
    await route.fulfill({
      contentType: "application/x-ndjson",
      body:
        JSON.stringify({
          type: "done",
          message: {
            role: "assistant",
            content: "Proposition simulée pour vérifier l’insertion.",
            notices: "> " + notice,
          },
        }) + "\n",
    });
  });
  const title = `Dossier test ${Date.now()}`;
  let matterId = "";
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto("/app");
    await expect(
      page.getByRole("heading", {
        name: "Votre espace de travail",
      }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Mes dossiers", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Nouveau dossier", exact: true })
      .click();
    await page.getByLabel("Intitulé du dossier").fill(title);
    await page
      .getByLabel("Client ou organisation")
      .fill("Client de démonstration");
    await page
      .getByRole("button", { name: "Créer le dossier", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    const state = await (await request.get("/api/state", { headers })).json();
    matterId = state.matters.find((m: any) => m.title === title).id;
    await openMatterSection(page, "pieces");
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Importer des pièces" }).click();
    await (
      await chooser
    ).setFiles({
      name: "piece-test.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(
        "Pièce de démonstration. Réunion de travail le 15 juin. Aucune donnée réelle.",
      ),
    });
    await expect(
      page.getByRole("button", { name: /^piece-test\.txt\s/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: /^piece-test\.txt\s/ }).click();
    await expect(page.getByText(/Réunion de travail le 15 juin/)).toBeVisible();
    await page.getByRole("button", { name: "Fermer", exact: true }).click();
    await openMatterSection(page, "travaux");
    await page
      .getByRole("button", { name: "Nouveau document", exact: true })
      .click();
    await page.getByLabel("Titre du document").fill("Note de démonstration");
    await expect(
      page.getByText("Euro-Office connecté", { exact: true }),
    ).toBeVisible({ timeout: 90000 });
    const office = page.frameLocator(".office-frame iframe");
    await office.locator("#area_id").focus();
    await page.keyboard.insertText("Premier paragraphe de démonstration.");
    await page
      .getByRole("button", { name: "Mes documents", exact: true })
      .click();
    await page
      .getByRole("button", { name: /Reprendre « Note de démonstration »/ })
      .click();
    await expect(
      page.getByText("Euro-Office connecté", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Document enregistré", { exact: true }),
    ).toBeVisible({ timeout: 60000 });
    const savedState = await (
      await request.get("/api/state", { headers })
    ).json();
    expect(savedState.drafts).toContainEqual(
      expect.objectContaining({
        title: "Note de démonstration",
        html: expect.stringContaining("Premier paragraphe de démonstration."),
      }),
    );
    await page
      .getByLabel("Instruction de rédaction")
      .fill("Clarifier le document");
    await expect(
      page.getByRole("button", { name: "Envoyer", exact: true }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Envoyer", exact: true }).click();
    await page.getByRole("button", { name: "Confirmer l’envoi" }).click();
    await expect(
      page.getByText("Proposition simulée pour vérifier l’insertion.", {
        exact: true,
      }),
    ).toBeVisible();
    expect(editorContext).toContain("Premier paragraphe de démonstration.");
    await expect(
      page.getByRole("note", { name: /Points à vérifier/ }),
    ).toContainText(notice);
    await page
      .getByRole("button", { name: "Ajouter à la fin du document" })
      .click();
    const insertedVersion = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        /\/api\/office\/sessions\/[^/]+\/save$/.test(response.url()),
      { timeout: 60000 },
    );
    await page
      .getByRole("button", { name: "Enregistrer", exact: true })
      .click();
    const saved = await insertedVersion;
    expect(saved.ok()).toBe(true);
    expect((await saved.json()).html).toContain(
      "Proposition simulée pour vérifier l’insertion.",
    );
    await expect(
      page.getByText("Document enregistré", { exact: true }),
    ).toBeVisible({ timeout: 60000 });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exporter en Word" }).click();
    const word = await download;
    expect(word.suggestedFilename()).toBe("Note de démonstration.docx");
    const content = (
      await mammoth.extractRawText({ path: (await word.path())! })
    ).value;
    expect(content).toContain("Premier paragraphe de démonstration.");
    expect(content).toContain("Proposition simulée pour vérifier l’insertion.");
    expect(content).not.toContain(notice);
    const pdfDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exporter en PDF" }).click();
    const pdf = await pdfDownload;
    expect(
      (await readFile((await pdf.path())!)).subarray(0, 4).toString(),
    ).toBe("%PDF");
    await page
      .getByRole("button", { name: "Retour au dossier", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Travaux du dossier" }),
    ).toBeVisible();
    await expect(page.locator("#dossier-travaux")).toContainText(
      "Note de démonstration",
    );
    await page.reload();
    await page
      .getByRole("button", { name: "Mes documents", exact: true })
      .click();
    await page
      .getByRole("button", {
        name: "Ouvrir Note de démonstration",
      })
      .click();
    await expect(
      page.getByText("Euro-Office connecté", { exact: true }),
    ).toBeVisible({ timeout: 90000 });
    await page
      .getByLabel("Instruction de rédaction")
      .fill("Relire le document");
    await expect(
      page.getByRole("button", { name: "Envoyer", exact: true }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Envoyer", exact: true }).click();
    await page.getByRole("button", { name: "Confirmer l’envoi" }).click();
    await expect(
      page.getByText("Proposition simulée pour vérifier l’insertion.", {
        exact: true,
      }),
    ).toBeVisible();
    expect(editorContext).toContain("Premier paragraphe de démonstration.");
    expect(editorContext).toContain(
      "Proposition simulée pour vérifier l’insertion.",
    );
    await page.screenshot({
      path: "test-results/euro-office-verified.png",
      fullPage: true,
    });
    // Apply an actual selection through Euro-Office's public plugin API (the editor uses a canvas).
    const bridge = page
      .frames()
      .find((f) => f.url().includes("/office-bridge/"))!;
    await bridge.evaluate(
      () =>
        new Promise((resolve) => {
          (window as any).Asc.plugin.callCommand(
            new Function("Api.GetDocument().GetRange(8, 18).Select();"),
            false,
            false,
            resolve,
          );
        }),
    );
    await page
      .getByLabel("Instruction de rédaction")
      .fill("Clarifier uniquement la sélection");
    const selectionRequest = page.waitForRequest("**/api/chat");
    await page.getByRole("button", { name: "Envoyer", exact: true }).click();
    await page.getByRole("button", { name: "Confirmer l’envoi" }).click();
    expect((await selectionRequest).postDataJSON().editorText).toBe(
      "paragraphe",
    );
    await page.getByRole("button", { name: "Comparer avant et après" }).click();
    const comparison = page.getByRole("dialog", {
      name: "Vérifier les modifications",
    });
    await expect(comparison.getByRole("note")).toContainText(notice);
    await expect(comparison.getByLabel(/Après · §/)).toHaveValue(
      "Proposition simulée pour vérifier l’insertion.",
    );
    // Replace a single word inline. The paragraph on both sides must survive.
    const literal = `texte de l'atelier "du Sud"`;
    await comparison.getByLabel(/Après · §/).fill(literal);
    await comparison.getByLabel(/suivi des modifications/).uncheck();
    await comparison.getByRole("button", { name: "Accepter" }).click();
    await expect(
      comparison.getByText("Remplacement transmis à Word."),
    ).toBeVisible();
    await comparison
      .getByRole("button", { name: "Retour au document" })
      .click();
    const replacement = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exporter en Word" }).click();
    const revised = await mammoth.extractRawText({
      path: (await (await replacement).path())!,
    });
    expect(revised.value).toContain(`Premier ${literal} de démonstration.`);
    expect(revised.value).not.toContain(notice);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByText("Euro-Office connecté", { exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: "test-results/euro-office-mobile.png",
      fullPage: true,
      animations: "disabled",
    });
    expect(errors).toEqual([]);
  } finally {
    if (matterId) await request.delete(`/api/matters/${matterId}`, { headers });
  }
});
test("Import temporaire absent de la base et contrôle des origines", async ({
  request,
}) => {
  const before = await (await request.get("/api/state", { headers })).json();
  const r = await request.post("/api/import", {
    headers,
    multipart: {
      file: {
        name: "temporaire.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Ne doit pas être conservé."),
      },
      temporary: "true",
      matterId: "",
    },
  });
  expect(r.ok()).toBeTruthy();
  const piece = await r.json();
  const after = await (await request.get("/api/state", { headers })).json();
  expect(after.pieces.some((p: any) => p.id === piece.id)).toBeFalsy();
  expect(after.pieces.length).toBe(before.pieces.length);
  expect((await request.get("/api/state")).status()).toBe(403);
  expect(
    (
      await request.post("/api/matters", {
        headers: { ...headers, Origin: "https://example.org" },
        data: { title: "injection", client: "test", area: "test" },
      })
    ).status(),
  ).toBe(403);
});
test("IA non configurée: indication honnête, et interface mobile utilisable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app");
  await page
    .getByLabel("Votre demande juridique")
    .fill("Préparer une synthèse.");
  await page.getByRole("button", { name: "Envoyer la demande" }).click();
  await expect(
    page.getByRole("heading", { name: "Paramètres", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Connexion OpenAI", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page
    .getByRole("button", { name: "Assistant juridique", exact: true })
    .click();
  await page.getByRole("button", { name: "Conservé", exact: true }).click();
  await page
    .getByRole("button", { name: "Ouvrir une session temporaire" })
    .click();
  await expect(
    page.getByRole("button", { name: "Temporaire", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/mobile-test.png",
    fullPage: true,
  });
});
test("Les clés sont configurées par compte et ne sont jamais renvoyées", async ({
  request,
}) => {
  await request.get("/api/status", { headers });
  const fake = `test-only-${Date.now()}`;
  await request.post("/api/keys", {
    headers,
    data: { provider: "openai", scope: "personal", key: fake },
  });
  const status = await request.get("/api/status", { headers });
  const text = await status.text();
  expect(text).not.toContain(fake);
  expect(JSON.parse(text).keys.openai.personal).toBeTruthy();
  await request.post("/api/keys", {
    headers,
    data: { provider: "openai", scope: "personal", key: "" },
  });
});
