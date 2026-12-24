import { test, expect } from "./fixtures";
const headers = { "x-peritumia-client": "local" };

test("Recherche et modèles sur écran étroit · filtres et retour du focus", async ({
  page,
}) => {
  await page.goto("/app");
  await page.setViewportSize({ width: 320, height: 568 });
  const trigger = page.getByRole("button", {
    name: "Recherche et commandes",
    exact: true,
  });
  await trigger.click();
  const modal = page.getByRole("dialog", { name: "Recherche dans l’espace" });
  const query = modal.getByLabel("Texte à retrouver");
  await expect(query).toBeFocused();
  await expect(query).toBeInViewport();
  await query.fill("x");
  await expect(modal.getByRole("status")).toContainText(
    "au moins deux caractères",
  );
  await query.fill("zzintrouvable");
  await expect(modal.getByRole("status")).toContainText("0 résultat");
  await modal
    .getByRole("button", { name: "Réinitialiser la recherche" })
    .click();
  await expect(query).toBeFocused();
  await expect(query).toHaveValue("");
  await query.press("Escape");
  await expect(trigger).toBeFocused();
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  const search = page.getByLabel("Rechercher un modèle");
  await search.fill("zzintrouvable");
  await page.getByRole("button", { name: "Réinitialiser les filtres" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(page.locator(".workflow-item").first()).toBeVisible();
});

test("Navigation réduite : survol, clavier et menu mobile", async ({
  page,
}) => {
  await page.goto("/app");
  const sidebar = page.locator("#workspace-menu");
  await page.mouse.move(600, 300);
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(238);
  await expect(
    page.getByText("Espace personnel", { exact: false }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Réduire le menu" }).click();
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(64);
  const mainLeft = (await page.locator("main").boundingBox())!.x;
  await sidebar.hover();
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(238);
  await expect(
    page.getByText("Espace personnel", { exact: false }).first(),
  ).toBeVisible();
  expect((await page.locator("main").boundingBox())!.x).toBe(mainLeft);
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page.mouse.move(600, 300);
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(64);
  const main = page.getByRole("main");
  await expect(main).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    main.getByRole("button", { name: "Ouvrir le menu" }),
  ).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(238);
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(64);
  await sidebar.getByRole("button", { name: "Mes documents" }).focus();
  await page.keyboard.press("Enter");
  await expect(main).toBeFocused();
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(64);
  await expect(
    main.getByRole("heading", { name: "Mes documents" }),
  ).toBeInViewport();
  await page
    .getByRole("button", { name: "Vue d’ensemble", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  const trigger = page.getByRole("button", { name: "Ouvrir le menu" });
  await trigger.click();
  await expect(
    page.getByRole("dialog", { name: "Navigation de l’espace de travail" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Fermer le menu" }),
  ).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Mon compte" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(sidebar).toBeInViewport();
  await page
    .getByRole("button", { name: "Assistant juridique", exact: true })
    .click();
  await expect(page.getByLabel("Votre demande juridique")).toBeInViewport();
  await expect(sidebar).not.toBeInViewport();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("button", { name: "Rechercher un dossier" }).click();
  await expect(
    page.getByRole("textbox", { name: "Rechercher un dossier" }),
  ).toBeFocused();
});

test("Euro-Office : masquer l’assistant agrandit le document sans réinitialisation", async ({
  page,
  request,
}) => {
  test.setTimeout(120000);
  const created = await (
    await request.post("/api/drafts", {
      headers,
      data: {
        title: `Panneaux ${Date.now()}`,
        matterId: "",
        html: "<p>Document de test des panneaux.</p>",
      },
    })
  ).json();
  try {
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Mes documents", exact: true })
      .click();
    await page
      .locator(".document-preview")
      .filter({ hasText: created.title })
      .click();
    await expect(
      page.getByText("Euro-Office connecté", { exact: true }),
    ).toBeVisible({ timeout: 90000 });
    const iframe = page.locator(".office-frame iframe");
    await expect(iframe).toHaveAccessibleName("Éditeur Word Euro-Office");
    const original = await iframe.elementHandle();
    const widthBefore = (await iframe.boundingBox())!.width;
    const office = page.frameLocator(".office-frame iframe");
    await office.locator("#area_id").focus();
    await page.keyboard.insertText("Texte non enregistré conservé.");
    await page
      .getByRole("button", { name: "Clarifier la formulation", exact: true })
      .click();
    await expect(page.getByLabel("Instruction de rédaction")).toHaveValue(
      "Clarifier la formulation",
    );
    await page
      .getByRole("button", { name: "Masquer l’assistant de rédaction" })
      .click();
    await expect(
      page.getByRole("button", { name: "Afficher l’assistant de rédaction" }),
    ).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByLabel("Instruction de rédaction")).toBeHidden();
    expect((await iframe.boundingBox())!.width).toBeGreaterThan(
      widthBefore + 250,
    );
    expect(
      await original!.evaluate(
        (el) => el === document.querySelector(".office-frame iframe"),
      ),
    ).toBe(true);
    await page.mouse.move(600, 300);
    await page.screenshot({ path: "test-results/editor-panels-collapsed.png" });
    await page
      .getByRole("button", { name: "Afficher l’assistant de rédaction" })
      .click();
    await expect(page.getByLabel("Instruction de rédaction")).toHaveValue(
      "Clarifier la formulation",
    );
    expect((await iframe.boundingBox())!.width).toBeCloseTo(widthBefore, 0);
    expect(
      await original!.evaluate(
        (el) => el === document.querySelector(".office-frame iframe"),
      ),
    ).toBe(true);
    await page
      .getByRole("button", { name: "Masquer l’assistant de rédaction" })
      .click();
    expect(
      await page.evaluate(() =>
        localStorage.getItem("pt.editor.assistantHidden"),
      ),
    ).toBe("true");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByRole("button", { name: "Afficher l’assistant de rédaction" }),
    ).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await page
      .getByRole("button", { name: "Afficher l’assistant de rédaction" })
      .click();
    await expect(page.getByLabel("Instruction de rédaction")).toHaveValue(
      "Clarifier la formulation",
    );
  } finally {
    // The setup connection may have closed while Word was open. Retry only
    // a connection reset during cleanup, never an editor action or HTTP error.
    const cleanup = await request.delete(`/api/drafts/${created.id}`, {
      headers,
      maxRetries: 1,
    });
    // The first DELETE may have succeeded before its response was lost.
    expect([200, 404]).toContain(cleanup.status());
  }
});
