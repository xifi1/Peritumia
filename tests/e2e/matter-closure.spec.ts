import { openMatterSection } from "./matter-navigation";
import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect } from "./fixtures";

test("Clôturer, retrouver un dossier clos par client et le rouvrir", async ({
  page,
  context,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const title = "Dossier de clôture";
  const created = await context.request.post("/api/matters", {
    headers,
    data: { title, client: "Martin Durand", area: "Civil" },
  });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  const request = await context.request.post(
    "/api/matters/" + id + "/client/requests",
    {
      headers,
      data: {
        id: randomUUID(),
        expected: 0,
        label: "Relevé de compte",
        provider: "Client",
        received: false,
        pieceId: null,
      },
    },
  );
  expect(request.ok()).toBe(true);
  await page.goto("/app");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const row = page.getByRole("button", { name: new RegExp(title) });
  const dialog = page.getByRole("dialog", { name: "Bilan de clôture" });
  await button("Mes dossiers").click();
  await row.click();
  await page.setViewportSize({ width: 390, height: 844 });
  await openMatterSection(page, "gestion");
  await button("Clôturer le dossier").click();
  await expect(
    dialog.getByRole("combobox", { name: /Relevé de compte/ }),
  ).toHaveValue(/.+/);
  expect(
    await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  await button("Confirmer la clôture").click();
  await expect(button("Rouvrir le dossier")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.reload();
  await expect(
    page.getByText("Aucun dossier actif", { exact: true }),
  ).toBeVisible();
  await button("Mes dossiers").click();
  await expect(button("Actifs")).toBeVisible();
  await expect(row).toHaveCount(0);
  await button("Clos").click();
  const search = page.getByRole("textbox", { name: "Rechercher un dossier" });
  await search.fill("Introuvable");
  await expect(row).toHaveCount(0);
  await search.fill("Durand");
  await row.click();
  await openMatterSection(page, "gestion");
  await button("Rouvrir le dossier").click();
  await dialog.getByText("Historique des clôtures et réouvertures").click();
  await expect(dialog.locator("details")).toContainText(
    "Relevé de compte · Client — Compte test",
  );
  await button("Confirmer la réouverture").click();
  await expect(button("Clôturer le dossier")).toBeVisible();
  await page.getByRole("button", { name: /Tous les dossiers/ }).click();
  await expect(row).toBeVisible();
});
