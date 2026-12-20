import { test, expect } from "@playwright/test";
import { featureCatalog, type Feature } from "../../src/featureCatalog";
import { examples } from "../../src/demo/examples";
import { journeys, journeyHref } from "../../src/demo/journeys";

test("Catalogue · filtrer les parcours, changer les réponses et poursuivre dans le cabinet", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    if (
      req.method() !== "GET" ||
      ["fetch", "xhr", "ping"].includes(req.resourceType())
    )
      requests.push(req.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/fonctionnalites");
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await page.getByRole("checkbox", { name: /11 parcours du cabinet/ }).check();
  await expect(page.locator(".feature-demo")).toHaveCount(journeys.length);
  const dialog = page.getByRole("dialog");
  for (const { slug } of journeys) {
    await page.locator("#fonction-" + slug + " .feature-demo").click();
    const panel = examples[slug].panels.find((item) => item.kind === "choice")!;
    const tab = dialog.getByRole("tab", { name: panel.label, exact: true });
    await tab.click();
    const result = dialog.locator(".sample-choice p");
    for (const [name, text] of panel.options) {
      await dialog.getByRole("radio", { name, exact: true }).check();
      await expect(result).toHaveText(text.replaceAll("*", ""));
    }
    await dialog.getByRole("tab").first().click();
    await tab.click();
    await expect(dialog.getByRole("radio").last()).toBeChecked();
    await expect(
      dialog.getByRole("link", { name: "Essayer dans le cabinet" }),
    ).toHaveAttribute("href", journeyHref(slug));
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  await page.getByRole("searchbox").fill("Outlook");
  await expect(page.locator(".feature-demo")).toHaveCount(1);
  await page.locator(".feature-demo").click();
  await dialog.getByRole("link", { name: "Essayer dans le cabinet" }).click();
  await expect(page).toHaveURL(/\/demo#parcours\/connecteurs$/);
  expect(requests).toEqual([]);
});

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
  await dialog.getByRole("tab").first().click();
  await dialog.getByRole("tab", { name: "Insertion" }).click();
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
  await dialog.getByRole("tab").first().click();
  await dialog.getByRole("tab", { name: "Graphe des faits" }).click();
  await expect(
    dialog.getByRole("button", { name: /Lysandre/ }),
  ).toHaveAttribute("aria-pressed", "true");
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

test("Démos · le tampon change de position sur la copie", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/fonctionnalites#exemple/tampon");
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".stamp-top")).toBeVisible();
  await dialog.getByRole("tab", { name: "En bas à gauche" }).click();
  await expect(dialog.locator(".stamp-bottom")).toBeVisible();
});

for (const width of [320, 1440]) {
  test(
    "Démos · toutes les vues et leurs sources à " + width + " px",
    async ({ page }) => {
      test.setTimeout(90000);
      await page.setViewportSize({ width, height: width === 320 ? 740 : 960 });
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      const list = featureCatalog.flatMap<Feature>((group) => group.features);
      await page.goto("/fonctionnalites#exemple/" + list[0].id);
      const dialog = page.getByRole("dialog");
      const shown = dialog.getByRole("tabpanel");
      for (const [index, { id, title }] of list.entries()) {
        if (index)
          await dialog
            .getByRole("button", { name: "Démonstration suivante" })
            .click();
        await expect(dialog.getByRole("heading", { level: 2 })).toHaveText(
          title,
        );
        const { panels, link } = examples[id];
        const journey = journeys.find(({ slug }) => slug === id);
        await expect(dialog.getByRole("tab")).toHaveCount(panels.length);
        for (const [i, panel] of panels.entries()) {
          if (i)
            await dialog
              .getByRole("tab", { name: panel.label, exact: true })
              .click();
          await expect(shown.getByRole("heading", { level: 3 })).toHaveText(
            panel.title,
          );
          const source = shown.locator(".sample-source");
          if (panel.source) {
            await expect(source).toHaveText(panel.source.label);
            await expect(source).toHaveAttribute("href", panel.source.url);
            await expect(source).toHaveAttribute("rel", /noreferrer/);
          } else await expect(source).toHaveCount(0);
          const related = shown.locator(".sample-related");
          if (journey && link && !panel.source) {
            await expect(related).toHaveText(link.label);
            await expect(related).toHaveAttribute("href", link.href);
            await expect(related).not.toHaveAttribute("target", "_blank");
          } else await expect(related).toHaveCount(0);
          expect(
            await dialog
              .locator(".sample-body")
              .evaluate((el) => el.scrollWidth - el.clientWidth),
            id + " · " + panel.label,
          ).toBeLessThanOrEqual(1);
        }
      }
      expect(errors).toEqual([]);
    },
  );
}
