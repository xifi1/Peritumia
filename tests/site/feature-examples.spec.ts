import { test, expect } from "@playwright/test";
import { featureCatalog, type Feature } from "../../src/featureCatalog";

test("Démos · recherche, vues au clavier, navigation et retour au catalogue", async ({
  page,
}) => {
  const unexpected: string[] = [];
  page.on("pageerror", (error) => unexpected.push(error.message));
  page.on("request", (request) => {
    if (
      request.method() !== "GET" ||
      ["fetch", "xhr", "ping"].includes(request.resourceType())
    )
      unexpected.push(request.url());
  });
  await page.goto("/fonctionnalites");
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  const links = page.locator(".feature-demo");
  const list = featureCatalog.flatMap<Feature>((group) => group.features);
  await expect(links).toHaveCount(list.length);
  expect(
    await links.evaluateAll((links) =>
      links.map((a) => a.getAttribute("href")),
    ),
  ).toEqual(list.map((f) => "#exemple/" + f.id));
  const search = page.getByRole("searchbox", {
    name: "Rechercher une fonctionnalité",
  });
  await search.fill("zz-aucun-exemple");
  await expect(
    page.getByRole("heading", { name: "Aucun résultat" }),
  ).toBeVisible();
  await search.fill("article 145");
  await expect(
    page.getByRole("link", { name: "Chercher comment obtenir une preuve" }),
  ).toBeVisible();
  await search.fill("RGPD");
  await expect(
    page.getByRole("link", { name: "Comparer deux projets de maintenance" }),
  ).toBeVisible();
  await search.fill("reception travaux");
  const trigger = page.getByRole("link", {
    name: "Examiner la réception des travaux",
  });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Hall B");
  await dialog.getByRole("tab", { name: "Chronologie" }).press("ArrowRight");
  await expect(dialog.getByRole("tabpanel")).toContainText(
    "Deux actes à distinguer",
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(search).toHaveValue("reception travaux");
  await page.getByRole("button", { name: "Effacer la recherche" }).click();
  await links.first().click();
  await dialog.getByRole("button", { name: "Démonstration suivante" }).click();
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText(
    list[1].title,
  );
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/fonctionnalites$/);
  expect(unexpected).toEqual([]);
});

test("Démos · ouverture par lien, clause locale et pièce du cabinet sur mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/fonctionnalites#exemple/clausier");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Insertion" }).click();
  await dialog.getByRole("combobox", { name: "Format" }).selectOption("JSON");
  await dialog
    .getByRole("combobox", { name: "Délai" })
    .selectOption("cinq jours ouvrés");
  await expect(dialog.locator(".sample-letter")).toContainText("export JSON");
  await expect(dialog.locator(".sample-letter")).toContainText(
    "cinq jours ouvrés",
  );
  await page.reload();
  await dialog.getByRole("tab", { name: "Insertion" }).click();
  await expect(dialog.locator(".sample-letter")).toContainText("export CSV");
  await dialog.getByRole("button", { name: "Fermer la démonstration" }).click();
  await expect(page.locator("#fonction-clausier")).toBeInViewport();
  await page.goto("/fonctionnalites#exemple/graphe");
  await dialog.getByRole("tab", { name: "Graphe des faits" }).click();
  await dialog.getByRole("button", { name: /Lysandre/ }).click();
  await expect(dialog.getByRole("tabpanel")).toContainText(
    "observations du conducteur",
  );
  await dialog.getByRole("link", { name: "Pièce n° 8" }).click();
  await expect(page).toHaveURL(/\/demo#brumes\/pieces\/8$/);
  await expect(dialog).toContainText("Courriel du service litiges");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/demo#brumes\/pieces$/);
  await page.goto("/demo#brumes/travaux/3");
  await expect(dialog).toContainText("Ordonner à Transports Lysandre");
});

test("Démos · les exemples de chaque rubrique restent lisibles à 320 pixels", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/fonctionnalites#exemple/tampon");
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".stamp-top")).toBeVisible();
  await dialog.getByRole("tab", { name: "En bas à gauche" }).click();
  await expect(dialog.locator(".stamp-bottom")).toBeVisible();
  for (const id of [
    "ouverture",
    "jurisprudence",
    "graphe",
    "entete",
    "editeur",
    "budget",
    "expurgation",
    "confidentialite",
  ]) {
    await page.evaluate((id) => {
      location.hash = "exemple/" + id;
    }, id);
    await expect(dialog.getByRole("heading", { level: 2 })).toHaveText(
      featureCatalog
        .flatMap<Feature>((g) => g.features)
        .find((f) => f.id === id)!.title,
    );
    for (const tab of await dialog.getByRole("tab").all()) {
      await tab.click();
      expect(
        await dialog
          .locator(".sample-body")
          .evaluate((el) => el.scrollWidth - el.clientWidth),
        id,
      ).toBeLessThanOrEqual(1);
    }
  }
});
