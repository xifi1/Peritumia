import { cabinetTest as test, expect } from "./fixtures";

test("Les recherches juridiques reprennent leurs critères sans relancer les requêtes et restent privées en mode temporaire", async ({
  page,
}) => {
  const searches: string[] = [];
  const writes: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().endsWith("/api/input-drafts"))
      writes.push(req.postData() ?? "");
  });
  await page.route("**/api/judilibre/status", (route) =>
    route.fulfill({
      json: { configured: true, mode: "key", environment: "sandbox" },
    }),
  );
  await page.route("**/api/judilibre/search", (route) => {
    searches.push("judilibre");
    return route.fulfill({
      json: { results: [], total: 0, page: 0, pageSize: 10, hasMore: false },
    });
  });
  await page.route("**/api/legi/status", (route) =>
    route.fulfill({
      json: {
        ready: true,
        exportDate: "2025-07-13",
        indexedAt: "2025-07-13T00:00:00Z",
        texts: 1,
        articles: 0,
      },
    }),
  );
  await page.route("**/api/legi/watch", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/legi/texts?*", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: "LEGITEXT000000000001",
            title: "Code fictif",
            nature: "CODE",
            state: "VIGUEUR",
          },
        ],
        offset: 0,
        hasMore: false,
      },
    }),
  );
  await page.route("**/api/legi/search", (route) => {
    searches.push("legi");
    return route.fulfill({ json: { items: [], offset: 0, hasMore: false } });
  });

  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const select = (name: string) =>
    page.getByRole("combobox", { name, exact: true });
  const sources = button("Sources juridiques");
  const judilibre = page
    .getByRole("group", { name: "Source documentaire" })
    .getByRole("button", { name: "Judilibre", exact: true });
  const legiQuery = field("Recherche LEGI");
  const judiQuery = field("Recherche Judilibre");

  await page.goto("/app");
  await sources.click();
  await field("Nom du texte").fill("fictif");
  await page.getByRole("button", { name: /Code fictif/ }).click();
  await legiQuery.fill("1103");
  await field("Version applicable au").fill("2020-06-01");
  await expect(page.getByText("Brouillon enregistré")).toBeVisible();
  await judilibre.click();
  await judiQuery.fill("clause de mobilité");
  await select("Chambre").selectOption("soc");
  await select("Solution").selectOption("rejet");
  await field("Décisions du").fill("2025-01-01");
  await field("Au").fill("2026-01-01");
  await select("Tri des décisions").selectOption("desc");
  await expect(page.getByText("Brouillon enregistré")).toBeVisible();
  expect(searches).not.toContain("judilibre");
  searches.length = 0;

  await page.reload();
  await sources.click();
  await expect(legiQuery).toHaveValue("1103");
  await expect(field("Nom du texte")).toHaveValue("fictif");
  await expect(field("Version applicable au")).toHaveValue("2020-06-01");
  await expect(select("Type de texte")).toBeDisabled();
  await expect(
    page.getByRole("heading", { name: "Code fictif" }),
  ).toBeVisible();
  await judilibre.click();
  await expect(judiQuery).toHaveValue("clause de mobilité");
  await expect(select("Chambre")).toHaveValue("soc");
  await expect(select("Solution")).toHaveValue("rejet");
  await expect(field("Décisions du")).toHaveValue("2025-01-01");
  await expect(field("Au")).toHaveValue("2026-01-01");
  await expect(select("Tri des décisions")).toHaveValue("desc");
  expect(searches).toEqual([]);
  await button("Rechercher").click();
  await expect(page.getByText("Aucune décision trouvée")).toBeVisible();
  expect(searches).toEqual(["judilibre"]);

  await button("Assistant juridique").click();
  await button("Conservé").click();
  await sources.click();
  await judilibre.click();
  await expect(judiQuery).toBeEnabled();
  await expect(judiQuery).toHaveValue("");
  await judiQuery.fill("recherche temporaire Judilibre");
  await button("Bibliothèque LEGI locale").click();
  await expect(legiQuery).toHaveValue("");
  await legiQuery.fill("recherche temporaire LEGI");
  await judilibre.click();
  await expect(judiQuery).toHaveValue("");
  expect(writes.join(" ")).not.toContain("recherche temporaire");
});
