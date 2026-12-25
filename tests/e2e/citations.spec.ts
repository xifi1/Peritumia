import { cabinetTest as test, expect, type Page } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
const headers = { "x-peritumia-client": "local" };

async function openSavedAnswer(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer },
  pages: number[],
  content: string,
) {
  const req = page.request;
  const m = await req.post("/api/matters", {
    headers,
    data: { title: "Livraison de recette", client: "Fictif", area: "Civil" },
  });
  expect(m.ok()).toBe(true);
  const matter = await m.json();
  const f = await req.post("/api/import", {
    headers,
    multipart: { matterId: matter.id, file },
  });
  expect(f.ok()).toBe(true);
  const piece = await f.json();
  const id = randomUUID();
  await page.route("**/api/state", async (route) => {
    const response = await route.fetch();
    const snapshot = await response.json();
    snapshot.conversations.push({
      id,
      title: "Test de citation",
      matterId: matter.id,
      task: "Recherche juridique",
      pieceIds: [piece.id],
      updatedAt: piece.createdAt,
      messages: [
        { role: "user", content: "Quelle date ?" },
        {
          role: "assistant",
          content,
          pieceReferences: [{ id: piece.id, name: file.name, pages }],
        },
      ],
    });
    await route.fulfill({ response, json: snapshot });
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Livraison de recette/ }).click();
  await openMatterSection(page, "travaux");
  await page
    .getByRole("group", { name: "Travaux", exact: true })
    .getByRole("button", { name: /Test de citation/ })
    .click();
  return page.locator(".message.assistant .markdown");
}

test("Renvois aux pièces en gras, italique et code dans un échange conservé", async ({
  page,
}) => {
  const variants = [
    "Simple [Bon.md, p. 1]",
    "Code dans le nom [`Bon.md`, p. 1]",
    "Gras dans le nom [**Bon.md**, p. 1]",
    "Italique dans le nom [*Bon.md*, p. 1]",
    "Code intégral `[Bon.md, p. 1]`",
    "Page absente [Bon.md, p. 9]",
    "Nom absent [Autre.md, p. 1]",
    "Gras intégral **[Bon.md, p. 1]**",
  ];
  let chat = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/chat")) chat++;
  });
  const answer = await openSavedAnswer(
    page,
    {
      name: "Bon.md",
      mimeType: "text/markdown",
      buffer: Buffer.from("Livraison fictive du 16 novembre."),
    },
    [1],
    variants.join("\n\n"),
  );
  await expect(answer.locator("p")).toHaveCount(variants.length);
  const clickability = () =>
    answer
      .locator("p")
      .evaluateAll((rows) =>
        rows.map(
          (r) =>
            r
              .querySelector("button.piece-citation")
              ?.getAttribute("aria-disabled") ?? "absent",
        ),
      );
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    const result = await clickability();
    expect(result[0]).toBe("false");
    expect(result[4]).toBe("absent");
    expect(result.slice(5)).toEqual(["true", "true", "false"]);
    expect(
      result.slice(1, 4),
      "Une référence déjà reconnue reste utilisable quand seul le nom est mis en forme",
    ).toEqual(["false", "false", "false"]);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const warning = page.waitForEvent("dialog");
  const transfer = page
    .getByRole("button", { name: "Ouvrir dans l’éditeur", exact: true })
    .click();
  const popup = await warning;
  const message = popup.message();
  await popup.dismiss();
  await transfer;
  expect(message).toContain("références sont indisponibles");
  expect(message).toContain("[Bon.md, p. 9]");
  await answer.locator("p").nth(1).getByRole("button").click();
  await expect(page.getByRole("dialog").locator("pre")).toContainText(
    "Livraison fictive du 16 novembre.",
  );
  expect(chat).toBe(0);
});

test("Une plage ouvre la première page citée et reste indisponible si une page intermédiaire a été retirée", async ({
  page,
}) => {
  const pdf = await PDFDocument.create();
  for (const n of [1, 2, 3, 4])
    pdf
      .addPage()
      .drawText(`Section ${n} du rapport technique fictif de livraison.`, {
        x: 30,
        y: 680,
        size: 14,
      });
  const valid = "[Expertise-LIN.pdf, p. 1–2]";
  const incomplete = "[Expertise-LIN.pdf, p. 1–4]";
  const answer = await openSavedAnswer(
    page,
    {
      name: "Expertise-LIN.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await pdf.save()),
    },
    // Page 3 exists in the PDF but was excluded from this answer’s sources.
    [1, 2, 4],
    `Constats ${valid}. Ensemble du rapport ${incomplete}.`,
  );
  await expect(answer.locator("button.piece-citation")).toHaveCount(2);
  const range = answer.getByRole("button", { name: valid, exact: true });
  await expect(range).toHaveText(valid);
  const missing = answer.getByRole("button", { name: incomplete });
  await expect(missing).toHaveAttribute("aria-disabled", "true");
  await expect(missing).toContainText("référence indisponible");
  await range.click();
  const viewer = page.getByRole("dialog", { name: "Expertise-LIN.pdf" });
  await expect(viewer.getByLabel("Page ou bloc de la pièce")).toHaveValue("1");
  await expect(viewer.locator("pre")).toContainText("Section 1");
  await viewer.getByRole("button", { name: "Page suivante" }).click();
  await expect(viewer.locator("pre")).toContainText("Section 2");
  await page.keyboard.press("Escape");
  await expect(range).toBeFocused();
});

async function seedCitations(page: Page, html: string) {
  const matter = await page.request.post("/api/matters", {
    headers,
    data: {
      title: "Contrôle des sources",
      client: "Fictif",
      visibility: "private",
      area: "Civil",
    },
  });
  expect(matter.ok()).toBe(true);
  const draft = await page.request.post("/api/drafts", {
    headers,
    data: {
      matterId: (await matter.json()).id,
      title: "Note de contrôle",
      html,
    },
  });
  expect(draft.ok()).toBe(true);
  await page.goto("/app");
}

async function history(page: Page, html: string) {
  await seedCitations(page, html);
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Historique de Note de contrôle" })
    .press("Enter");
  return page.getByRole("dialog", { name: "Historique du document" });
}

test("Citations du dossier · le clavier suit les résultats, la suite et les erreurs Openlegi", async ({
  page,
}) => {
  await seedCitations(
    page,
    Array.from(
      { length: 9 },
      (_, i) => "<p>Exemple privé. Pourvoi 22-12.34" + i + ".</p>",
    ).join(""),
  );
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Contrôle des sources/ }).click();
  await page.setViewportSize({ width: 320, height: 844 });
  await openMatterSection(page, "citations");
  const audit = page.getByRole("region", { name: "Références juridiques" });
  await audit
    .getByLabel("Écrit à contrôler")
    .selectOption({ label: "Note de contrôle" });
  await audit
    .getByRole("button", { name: "Contrôler localement" })
    .press("Enter");
  await expect(audit.getByText("9 éléments repérés")).toBeFocused();
  await audit
    .getByRole("button", { name: "Afficher d’autres références" })
    .press("Enter");
  const last = audit.locator(".case-audit").last();
  await expect(last.getByRole("heading")).toBeFocused();
  await expect(last.getByRole("heading")).toContainText("22-12.348");
  const calls: unknown[] = [];
  await page.route("**/citation-lookup", async (route) => {
    calls.push(route.request().postDataJSON());
    if (calls.length > 1)
      return route.fulfill({
        status: 503,
        json: { error: "Essai indisponible" },
      });
    await route.fulfill({
      json: { text: "Résultat fictif JURITEXT000000000001" },
    });
  });
  await last
    .getByRole("button", { name: /Rechercher cette référence via Openlegi/ })
    .press("Enter");
  await expect(last.getByText("Réponse pour 22-12.348")).toBeFocused();
  await last.getByRole("button", { name: /Consulter JURITEXT/ }).press("Enter");
  await expect(last.getByRole("alert")).toBeFocused();
  await expect(last.getByText("Réponse pour 22-12.348")).toHaveCount(0);
  expect(calls).toEqual([
    { kind: "judicial", query: "22-12.348", consent: true },
    { kind: "judicial", query: "JURITEXT000000000001", consent: true },
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test("Relecture des sources · reprendre sans perdre le clavier puis repartir sur une fiche vide", async ({
  page,
}) => {
  const modal = await history(page, "<p>Note fictive.</p>");
  await page.setViewportSize({ width: 320, height: 844 });
  const open = modal.getByRole("button", { name: "Consigner une relecture" });
  const source = modal.getByLabel("Référence relue");
  const reference = modal.getByLabel("Référence précise");
  const link = modal.getByLabel("Lien vers la source");
  const date = modal.getByLabel("Date retenue pour le dossier");
  const conclusion = modal.getByLabel("Conclusion de la relecture");
  await open.press("Enter");
  await expect(source).toBeFocused();
  await reference.fill("Source A");
  await link.fill("https://example.test/fiche");
  await date.fill("2025-01-02");
  await conclusion.fill("Contrôle fictif.");
  await modal
    .locator("form")
    .filter({ has: page.getByLabel("Référence relue") })
    .getByRole("button", { name: "Annuler" })
    .press("Enter");
  await expect(open).toBeFocused();
  await open.press("Enter");
  await expect(source).toBeFocused();
  await expect(reference).toHaveValue("Source A");
  await expect(link).toHaveValue("https://example.test/fiche");
  await expect(date).toHaveValue("2025-01-02");
  await expect(conclusion).toHaveValue("Contrôle fictif.");
  await modal
    .getByRole("button", { name: "Enregistrer la relecture" })
    .press("Enter");
  await expect(modal.locator(".source-review")).toBeFocused();
  await open.press("Enter");
  await expect(source).toBeFocused();
  await expect(reference).toHaveValue("");
  await expect(link).toHaveValue("");
  await expect(date).toHaveValue("");
  await expect(conclusion).toHaveValue("");
  expect(
    await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Historique de Note de contrôle" }),
  ).toBeFocused();
});

test("Contrôle avant visa · changer la date retire le lien LEGI proposé sans effacer un lien manuel", async ({
  page,
}) => {
  const modal = await history(page, "<p>LEGIARTI000000000002</p>");
  const report = modal
    .locator("summary")
    .filter({ hasText: "référence(s) à examiner" });
  await report.press("Enter");
  await modal
    .getByRole("button", { name: "Vérifier la portée" })
    .press("Enter");
  const date = modal.getByLabel("Date d’application à vérifier");
  await expect(date).toBeFocused();
  await date.fill("2025-01-02");
  const url = modal.getByLabel("Lien vérifié");
  const compare = modal.getByRole("button", {
    name: "Comparer à la version LEGI",
  });
  await page.route("**/api/legi/status", (route) =>
    route.fulfill({ json: { ready: true, exportDate: "2025-07-13" } }),
  );
  await page.route("**/api/legi/articles/LEGIARTI000000000002", (route) =>
    route.fulfill({
      json: {
        id: "LEGIARTI000000000002",
        url: "https://example.test/legi",
        start: "2025-01-01",
        end: "2026-01-01",
        content: "Règle fictive.",
      },
    }),
  );
  await compare.press("Enter");
  await expect(url).toHaveValue("https://example.test/legi");
  await expect(modal.locator(".research-view p[role=status]")).toBeFocused();
  await date.fill("2025-01-03");
  await expect(url).toHaveValue("");
  await url.fill("https://example.test/manuel");
  await compare.press("Enter");
  await expect(modal.locator(".research-view p[role=status]")).toBeFocused();
  await date.fill("2025-01-04");
  await expect(url).toHaveValue("https://example.test/manuel");
  await modal.getByLabel("Motifs et limites").fill("Exemple de relecture.");
  await modal
    .getByRole("button", { name: "Enregistrer le contrôle" })
    .press("Enter");
  await expect(
    modal.getByRole("button", { name: "Vérifier la portée" }),
  ).toBeFocused();
  await expect(modal.getByText("Exemple de relecture.")).toBeVisible();
  await modal.getByLabel("Afficher uniquement les points à examiner").check();
  await modal
    .getByRole("button", { name: "Vérifier la portée" })
    .press("Enter");
  await expect(date).toBeFocused();
  await date.fill("2025-01-05");
  await url.fill("https://example.test/manuel");
  await modal.getByLabel("Attribution du passage").selectOption("Article");
  await modal.getByLabel("Portée de la source").selectOption("Appui confirmé");
  await modal.getByLabel("Motifs et limites").fill("Confirmation fictive.");
  await modal
    .getByRole("button", { name: "Enregistrer le contrôle" })
    .press("Enter");
  await expect(report).toBeFocused();
  await expect(report).toContainText("0 référence(s) à examiner");
});

test("Une relecture en conflit ne soumet pas la version dépassée du brouillon", async ({
  page,
}) => {
  const modal = await history(page, "<p>Exemple.</p>");
  await modal
    .getByRole("button", { name: "Consigner une relecture" })
    .press("Enter");
  await expect(modal.getByLabel("Référence relue")).toBeFocused();
  const conclusion = modal.getByLabel("Conclusion de la relecture");
  await modal.getByLabel("Référence précise").fill("Source B");
  await modal.getByLabel("Lien vers la source").fill("https://example.test/b");
  await modal.getByLabel("Date retenue pour le dossier").fill("2025-02-02");
  await expect(
    modal.getByText("Brouillon enregistré", { exact: false }),
  ).toBeVisible();
  let submitted = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/reviews")) submitted++;
  });
  await page.route(
    "**/api/input-drafts",
    async (route) => {
      const data = route.request().postDataJSON();
      expect(data.key).toMatch(/^source-review:/);
      data.values.conclusion = "Version du second onglet.";
      const change = await page.request.post("/api/input-drafts", {
        headers,
        data,
      });
      expect(change.ok()).toBe(true);
      await route.continue();
    },
    { times: 1 },
  );
  await conclusion.fill("Version initiale.");
  await modal
    .getByRole("button", { name: "Enregistrer la relecture" })
    .press("Enter");
  await expect(
    modal.getByText(
      "Vérifiez votre brouillon avant de consigner la relecture.",
    ),
  ).toBeFocused();
  await expect(conclusion).toHaveValue("Version initiale.");
  expect(submitted).toBe(0);
  page.once("dialog", (dialog) => dialog.accept());
  await modal
    .getByRole("button", { name: "Recharger la version enregistrée" })
    .click();
  await expect(conclusion).toHaveValue("Version du second onglet.");
});

test("Décision Judilibre dans l’historique · Échap ferme seulement la décision et la reprise conserve le lien manuel", async ({
  page,
}) => {
  const config = await page.request.post("/api/judilibre/settings", {
    headers,
    data: {
      mode: "key",
      environment: "sandbox",
      keyId: "judilibre-e2e-fictif",
    },
  });
  expect(config.ok()).toBe(true);
  const modal = await history(
    page,
    "<p>Pourvoi 24-19.876 « Le motif concerne EntrepriseExemple. »</p>",
  );
  await page.setViewportSize({ width: 320, height: 844 });
  await modal
    .locator("summary")
    .filter({ hasText: "référence(s) à examiner" })
    .press("Enter");
  const verify = modal.getByRole("button", { name: "Vérifier la portée" });
  const date = modal.getByLabel("Date d’application à vérifier");
  await verify.press("Enter");
  await expect(date).toBeFocused();
  const link = modal.getByLabel("Lien vérifié");
  await expect(link).toBeEditable();
  const manualUrl = "https://example.test/manuel";
  await link.fill(manualUrl);
  await expect(link).toHaveValue(manualUrl);
  await modal
    .getByRole("button", { name: "Contrôler sur Judilibre" })
    .press("Enter");
  const open = modal.getByRole("button", {
    name: "Lire et comparer dans Judilibre",
  });
  await open.press("Enter");
  const reader = page.getByRole("dialog", { name: "Décision Judilibre" });
  const choose = reader.getByRole("button", {
    name: "Retenir pour le contrôle de cette version",
  });
  await expect(choose).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(reader).toBeHidden();
  await expect(open).toBeFocused();
  await open.press("Enter");
  await choose.press("Enter");
  await expect(reader).toBeHidden();
  await expect(
    modal.getByRole("status").filter({ hasText: "Dissocier cette décision" }),
  ).toBeFocused();
  await expect(link).toHaveJSProperty("readOnly", true);
  await modal
    .getByRole("button", { name: "Replier", exact: true })
    .press("Enter");
  await expect(verify).toHaveAttribute("aria-expanded", "false");
  await expect(verify).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(date).toBeFocused();
  await expect(link).toBeEditable();
  await expect(link).toHaveValue(manualUrl);
  expect(
    await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
});
