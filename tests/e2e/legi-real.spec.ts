import { test, expect } from "./fixtures";
const headers = { "x-peritumia-client": "local" };
test.skip(
  process.env.PERITUMIA_REAL_LEGI !== "1",
  "Contrôle optionnel avec un index complet du corpus réel.",
);
test("Corpus réel : Code civil, article 1103, navigation et citation", async ({
  page,
  request,
}) => {
  const status = await (
    await request.get("/api/legi/status", { headers })
  ).json();
  expect(status.ready).toBe(true);
  expect(status.articles).toBeGreaterThan(100000);
  const texts = await (
    await request.get("/api/legi/texts?query=Code%20civil", { headers })
  ).json();
  const civil = texts.items.find((t: any) => t.title === "Code civil");
  expect(civil).toBeTruthy();
  const result = await (
    await request.post("/api/legi/search", {
      headers,
      data: { textId: civil.id, query: "1103", state: "VIGUEUR" },
    })
  ).json();
  expect(result.items.length).toBeGreaterThan(0);
  const detail = await (
    await request.get(`/api/legi/articles/${result.items[0].id}`, { headers })
  ).json();
  expect(detail.content.length).toBeGreaterThan(30);
  expect(detail.num).toBe("1103");
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Sources juridiques", exact: true })
    .click();
  await page.getByLabel("Nom du texte", { exact: true }).fill("Code civil");
  await page
    .getByRole("button", { name: "Filtrer les textes", exact: true })
    .click();
  await page
    .locator(".legi-catalog > button")
    .filter({ hasText: civil.id })
    .click();
  await page.getByLabel("Recherche LEGI", { exact: true }).fill("1103");
  await page
    .getByRole("combobox", { name: "État dans l’export", exact: true })
    .selectOption("VIGUEUR");
  await page
    .getByRole("button", { name: "Rechercher dans LEGI", exact: true })
    .click();
  await expect(page.locator(".legi-result")).toHaveCount(result.items.length);
  const sidebar = page.getByRole("complementary", {
    name: "Navigation de l’espace de travail",
  });
  await page.mouse.move(1000, 300);
  await expect(sidebar).toHaveCSS("width", "238px");
  await page.getByRole("button", { name: "Réduire le menu" }).click();
  await expect(sidebar).toHaveCSS("width", "64px");
  await page.screenshot({
    path: "test-results/legi-real-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.screenshot({
    path: "test-results/legi-real-viewport.png",
    animations: "disabled",
  });
  await page
    .getByRole("button", { name: "Lire et citer", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".legi-body").first()).toHaveText(detail.content);
  await page.screenshot({
    path: "test-results/legi-real-article.png",
    animations: "disabled",
  });
  await dialog.getByText("Citation complète à copier", { exact: true }).click();
  const citation = await dialog.getByLabel("Citation LEGI").inputValue();
  expect(citation).toContain(detail.id);
  expect(citation).toContain(detail.url);
  expect(citation).toContain(detail.start);
});
