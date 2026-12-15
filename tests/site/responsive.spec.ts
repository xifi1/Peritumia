import { expect, test, type Locator } from "@playwright/test";
import { reviewViewports } from "../helpers/viewports";

async function fits(element: Locator) {
  expect(
    await element.evaluate((el) => el.scrollWidth - el.clientWidth),
    `Débordement horizontal de ${element}`,
  ).toBeLessThanOrEqual(1);
}

for (const { width, height, hasTouch } of reviewViewports) {
  test.describe(`Site et démo · ${width} × ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch });

    test("Du courriel du catalogue au justificatif attendu dans le dossier", async ({
      page,
    }) => {
      const activate = (item: Locator) =>
        hasTouch ? item.tap() : item.click();
      const root = page.locator("html");
      await page.goto("/");
      await activate(
        page.getByRole("button", { name: "Refuser", exact: true }),
      );
      await fits(root);
      await activate(
        page.getByRole("link", { name: "Voir toutes les fonctionnalités" }),
      );
      const search = page.getByRole("searchbox", {
        name: "Rechercher une fonctionnalité",
      });
      await search.fill("Outlook");
      await activate(
        page.getByRole("link", {
          name: "Vérifier le rendez-vous du 15 décembre",
        }),
      );
      const example = page.getByRole("dialog", {
        name: "Messagerie IMAP et agenda Outlook",
      });
      await expect(
        example.getByRole("tab", { selected: true }),
      ).toHaveAccessibleName("Courriel");
      const panel = example.getByRole("tabpanel");
      await expect(panel).toContainText("Livraison MS-417");
      await panel.getByRole("heading").scrollIntoViewIfNeeded();
      await fits(example.locator(".sample-body"));
      const tryIt = example.getByRole("link", {
        name: "Essayer dans le cabinet",
      });
      await expect(tryIt).toBeInViewport({ ratio: 0.99 });
      await activate(tryIt);
      await expect(page).toHaveURL(/\/demo#parcours\/connecteurs$/);
      await page
        .getByRole("button", { name: "Examiner ce message" })
        .press("Enter");
      const classify = page.getByRole("button", { name: "Classer le message" });
      await expect(classify).toBeFocused();
      await expect(classify).toBeInViewport({ ratio: 0.99 });
      await fits(root);

      if (width <= 1000) {
        await activate(page.getByRole("button", { name: "Ouvrir le menu" }));
        const menu = page.getByRole("dialog", { name: "Menu" });
        const back = menu.getByRole("link", { name: "Retour au site" });
        await back.scrollIntoViewIfNeeded();
        await expect(back).toBeInViewport();
        const close = menu.getByRole("button", { name: "Fermer" });
        await expect(close).toBeInViewport({ ratio: 0.99 });
        await activate(close);
        await expect(menu).toBeHidden();
      }

      await activate(
        page.getByRole("button", { name: "Recherche dans tout l’espace" }),
      );
      const finder = page.getByRole("dialog", {
        name: "Recherche dans tout l’espace",
      });
      const query = finder.getByRole("searchbox", { name: "Recherche locale" });
      await expect(query).toBeFocused();
      await expect(finder.locator("#finder-guide")).toBeVisible({
        visible: !hasTouch,
      });
      await query.fill("Brumes");
      await query.press("ArrowUp");
      const last = finder.locator(".visit-result").last();
      await expect(last).toBeFocused();
      await expect(last).toBeInViewport({ ratio: 0.99 });
      await expect(query).toBeInViewport({ ratio: 0.99 });
      await page.keyboard.press("ArrowDown");
      await expect(query).toBeFocused();
      await query.fill("photographies attente");
      await expect(finder.getByRole("status")).toHaveText("1 résultat");
      await query.press("Enter");
      await expect(page).toHaveURL(/\/demo#brumes\/client\/2$/);
      const request = page
        .getByRole("article")
        .filter({ hasText: "Photographies des deux tables endommagées" });
      await expect(request).toContainText("Client · En attente");
      await expect(request).toBeInViewport();
      await fits(root);
    });
  });
}
