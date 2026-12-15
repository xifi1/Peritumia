import { test, expect, type Page } from "./fixtures";
import { reviewViewports } from "../helpers/viewports";

async function fitsViewport(page: Page) {
  const layout = await page.evaluate(() => {
    const composer = document
      .querySelector(".assistant-composer")!
      .getBoundingClientRect();
    const scroll = document
      .querySelector(".assistant-scroll")!
      .getBoundingClientRect();
    const send = document
      .querySelector('[aria-label="Envoyer la demande"]')!
      .getBoundingClientRect();
    return {
      width: innerWidth,
      height: innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      documentHeight: document.documentElement.scrollHeight,
      composerTop: composer.top,
      composerBottom: composer.bottom,
      scrollBottom: scroll.bottom,
      scrollHeight: scroll.height,
      sendBottom: send.bottom,
      sendTop: send.top,
    };
  });
  expect(layout.documentWidth).toBeLessThanOrEqual(layout.width + 1);
  expect(layout.documentHeight).toBeLessThanOrEqual(layout.height + 1);
  expect(layout.composerBottom).toBeLessThanOrEqual(layout.height + 1);
  expect(layout.scrollBottom).toBeLessThanOrEqual(layout.composerTop + 1);
  expect(layout.scrollHeight).toBeGreaterThan(30);
  expect(layout.sendBottom).toBeLessThanOrEqual(layout.height);
  expect(layout.sendTop).toBeGreaterThanOrEqual(layout.composerTop);
}

test("Atelier : saisie visible et défilement contenu sur ordinateur et mobile", async ({
  page,
}) => {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Assistant juridique", exact: true })
    .click();
  for (const { width, height } of [
    ...reviewViewports,
    { width: 1221, height: 608 },
    { width: 1024, height: 600 },
    { width: 390, height: 600 },
  ]) {
    await test.step(`Saisie et défilement à ${width} × ${height}`, async () => {
      await page.setViewportSize({ width, height });
      await fitsViewport(page);
      const composer = page.locator(".assistant-composer");
      const before = (await composer.boundingBox())!;
      const scroll = page.locator(".assistant-scroll");
      await scroll.evaluate((el) => {
        el.scrollTop = 0;
      });
      await scroll.hover();
      await page.mouse.wheel(0, 1000);
      await expect(
        page.getByRole("button", {
          name: "Rechercher une jurisprudence sur une question précise",
        }),
      ).toBeInViewport();
      expect((await composer.boundingBox())!.y).toBeCloseTo(before.y, 0);
      await page
        .getByLabel("Votre demande juridique")
        .fill("Question de test sans envoi");
      await fitsViewport(page);
      if (width === 320)
        await page.screenshot({ path: "test-results/assistant-mobile.png" });
    });
  }
  await page.setViewportSize({ width: 1221, height: 608 });
  await page.locator(".assistant-scroll").evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.screenshot({ path: "test-results/assistant-laptop.png" });
});

test("Fiche longue, pièces et erreur : aucune commande repoussée sous l’écran", async ({
  page,
}) => {
  const pieces = Array.from({ length: 20 }, (_, i) => ({
    id: crypto.randomUUID(),
    matterId: "",
    name: `Pièce ${i + 1} avec un intitulé long.txt`,
    pages: [{ number: 1, text: "Test" }],
    size: 4,
    createdAt: new Date().toISOString(),
  }));
  const c = {
    id: crypto.randomUUID(),
    title: "Conversation de test responsive",
    matterId: "",
    task: "Recherche juridique",
    guided: true,
    pieceIds: pieces.map((p) => p.id),
    workflow: {
      templateId: "note-juridique",
      answers: {
        question: "Question de test",
        facts: "Faits détaillés. ".repeat(150),
      },
      documentIds: pieces.map((p) => p.id),
      planApproved: false,
    },
    messages: [
      { role: "user", content: "Question" },
      { role: "assistant", content: "Paragraphe de test.\n\n".repeat(80) },
    ],
    updatedAt: new Date().toISOString(),
  };
  await page.addInitScript(() =>
    localStorage.setItem("pt.model.openai", "test-model"),
  );
  await page.route("**/api/state", (route) =>
    route.fulfill({
      json: { matters: [], drafts: [], pieces, conversations: [c] },
    }),
  );
  await page.route("**/api/status", (route) =>
    route.fulfill({
      json: {
        keys: { openai: { personal: true } },
        openlegi: { configured: false, connected: false, tools: 0 },
        localOnly: true,
      },
    }),
  );
  await page.route("**/api/chat/preview", (route) =>
    route.fulfill({
      json: {
        digest: "0".repeat(64),
        hasTools: false,
        blocks: [
          {
            id: "message-0",
            role: "user",
            label: "Demande à envoyer",
            text: "Compléter la note",
          },
        ],
      },
    }),
  );
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      status: 400,
      json: {
        error: "Erreur simulée pour contrôler la disposition de la page.",
      },
    }),
  );
  await page.goto("/app");
  await page
    .getByRole("complementary", { name: "Navigation de l’espace de travail" })
    .hover();
  await page.getByRole("button", { name: c.title, exact: true }).click();
  for (const [width, height] of [
    [1221, 608],
    [390, 600],
  ]) {
    await page.setViewportSize({ width, height });
    await page.locator(".assistant-scroll").evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.locator(".workflow-context details").evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await fitsViewport(page);
    await expect(page.getByLabel("Votre demande juridique")).toBeInViewport();
  }
  await page.getByLabel("Votre demande juridique").fill("Compléter la note");
  await page
    .getByRole("button", { name: "Envoyer la demande", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirmer l’envoi" }).click();
  await expect(page.getByRole("alert")).toContainText("Erreur simulée");
  await fitsViewport(page);
});
