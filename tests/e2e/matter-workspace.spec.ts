import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

test("Dossier · vue d’ensemble, saisie conservée et accès aux rubriques sur mobile", async ({
  page,
  context,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const create = async (title: string) => {
    const response = await context.request.post("/api/matters", {
      headers,
      data: { title, client: "Client fictif", area: "Civil" },
    });
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const first = await create("Livraison des meubles");
  await create("Révision du bail");
  const contents = Buffer.from("Le transporteur confirme la livraison.");
  for (const name of ["Livraison.md", "Annexe.md"]) {
    const imported = await context.request.post("/api/import", {
      headers,
      multipart: {
        matterId: first.id,
        file: {
          name,
          mimeType: "text/markdown",
          buffer: contents,
        },
      },
    });
    expect(imported.ok()).toBe(true);
  }

  const nav = page.getByRole("navigation", { name: "Dans ce dossier" });
  const current = nav.locator(':scope > button[aria-current="page"]:visible');
  const menu = nav.getByRole("button", {
    name: "Toutes les rubriques du dossier",
  });
  const index = page.getByRole("dialog", { name: "Rubriques du dossier" });
  const overview = page.getByRole("region", { name: "Pièces récentes" });
  const search = page.getByLabel("Rechercher dans les pièces");
  const fits = async () => {
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(page.viewportSize()!.width);
  };
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Livraison des meubles/ }).click();
  await expect(overview).toContainText("Livraison.md");
  const settings = page.locator(".brief-settings");
  await expect(settings).toHaveAccessibleName(
    (await settings.innerText()).trim() + " · Gestion du dossier",
  );
  await expect(current).toHaveAttribute("data-section", "overview");
  await expect(
    page.locator(
      "#dossier-pieces, #dossier-analyse, #dossier-citations, #dossier-revue",
    ),
  ).toHaveCount(0);
  await fits();

  await openMatterSection(page, "pieces");
  await expect(overview).toBeHidden();
  await expect(current).toHaveAttribute("data-section", "pieces");
  await expect(
    page.locator(".piece-row").filter({ hasText: "Livraison.md" }),
  ).toContainText(`1 bloc · ${contents.length} octets`);
  await search.fill("transporteur");
  await openMatterSection(page, "travaux");
  await expect(search).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  const shortcuts = nav.locator(":scope > button[data-section]:visible");
  const stableShortcuts = () =>
    expect(shortcuts).toHaveText(["Aperçu", "Pièces", "Analyse"], {
      useInnerText: true,
    });
  await stableShortcuts();
  await expect(current).toHaveText("Travaux");
  await openMatterSection(page, "client");
  await stableShortcuts();
  await expect(current).toHaveText("Suivi client");
  await expect(menu).toHaveAccessibleName(/Suivi client/);
  await fits();
  await openMatterSection(page, "pieces");
  await expect(search).toHaveValue("transporteur");
  await expect(current).toHaveCount(1);

  await menu.click();
  await expect(index).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(index).toBeHidden();
  await expect(menu).toBeFocused();
  // Move to the next control as soon as the dialog has left the DOM,
  // before the next paint, as when returning directly to a Word document.
  await menu.press("Enter");
  await index.evaluate((dialog) => {
    const nav = dialog.closest("nav")!;
    const observer = new MutationObserver(() => {
      if (dialog.isConnected) return;
      observer.disconnect();
      nav.querySelector<HTMLButtonElement>('[data-section="pieces"]')!.focus();
    });
    observer.observe(nav, { childList: true, subtree: true });
  });
  await page.keyboard.press("Escape");
  await expect(index).toBeHidden();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  );
  await expect(
    nav.locator(':scope > button[data-section="pieces"]'),
  ).toBeFocused();
  await menu.click();
  const filter = index.getByLabel("Filtrer les rubriques");
  await filter.press("ArrowDown");
  await expect(index.locator('[data-section="overview"]')).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(index.locator('[data-section="pieces"]')).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(filter).toBeFocused();
  await filter.fill("references juridiques");
  await expect(index.locator("button[data-section]")).toHaveCount(1);
  await filter.press("Enter");
  await expect(index).toBeHidden();
  await expect(menu).toHaveAttribute("aria-current", "page");
  await expect(menu).toHaveAccessibleDescription(/Références juridiques/);
  await expect(current).toHaveCount(1);
  await expect(
    page.getByRole("region", { name: "Références juridiques" }),
  ).toBeVisible();
  await expect(search).toBeHidden();

  await page.setViewportSize({ width: 320, height: 760 });
  await stableShortcuts();
  await expect(current).toHaveText("Références juridiques");
  await expect(menu.locator("svg")).toBeVisible();
  await fits();
  await openMatterSection(page, "honoraires");
  await stableShortcuts();
  await expect(current).toHaveText("Honoraires");
  await fits();
  await page.getByRole("button", { name: "Tous les dossiers" }).click();
  await page.getByRole("button", { name: /Révision du bail/ }).click();
  await expect(overview).toContainText(
    "Les pièces importées apparaîtront ici.",
  );
  await expect(current).toHaveAttribute("data-section", "overview");
  await expect(page.locator("#dossier-pieces, #dossier-citations")).toHaveCount(
    0,
  );
  await fits();

  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/chat")) requests.push(r.url());
  });
  await page.getByRole("button", { name: "Tous les dossiers" }).click();
  for (const from of ["overview", "pieces"] as const) {
    if (from === "pieces") {
      await page.goto("/app");
      await page.getByRole("button", { name: "Ouvrir le menu" }).click();
      await page
        .getByRole("button", { name: "Mes dossiers", exact: true })
        .click();
    }
    await page.getByRole("button", { name: /Livraison des meubles/ }).click();
    const question = "Que confirme le transporteur ?";
    const draft = page.getByLabel("Préparer une demande sur ce dossier");
    await draft.fill(question);
    const attachments = page.getByTitle("Choisir les pièces de la demande");
    await attachments.click();
    const choice = page.getByRole("dialog", { name: "Pièces de la demande" });
    await choice.getByRole("button", { name: "Tout retirer" }).click();
    await choice.getByRole("checkbox", { name: /Livraison.md/ }).check();
    await choice
      .getByRole("button", { name: "Appliquer la sélection" })
      .click();
    await expect(attachments).toBeFocused();
    await openMatterSection(page, "pieces");
    await openMatterSection(page, "overview");
    await expect(draft).toHaveValue(question);
    await expect(attachments).toHaveText("1 pièce sur 2");
    await fits();
    if (from === "pieces") await openMatterSection(page, "pieces");
    await page
      .getByRole("button", {
        name:
          from === "pieces"
            ? "Travailler sur ce dossier"
            : "Ouvrir l’assistant",
      })
      .click();
    await expect(page.getByLabel("Votre demande juridique")).toHaveValue(
      question,
    );
    await expect(page.locator(".attachment-chips > span")).toHaveText([
      "Livraison.md",
    ]);
    expect(requests).toEqual([]);
  }
});
