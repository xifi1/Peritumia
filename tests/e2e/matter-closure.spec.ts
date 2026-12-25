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
  await expect(button("Rouvrir le dossier")).toBeFocused();
  await expect(button("Rouvrir le dossier")).toBeInViewport();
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
  await expect(button("Clôturer le dossier")).toBeFocused();
  await expect(button("Clôturer le dossier")).toBeInViewport();
  await page.getByRole("button", { name: /Tous les dossiers/ }).click();
  await expect(row).toBeVisible();
});

test("Clôture · préserver le brouillon après un conflit et reprendre l’ancien bilan en lecture seule", async ({
  page,
  context,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const title = "Bilan du dossier Iris";
  const created = await context.request.post("/api/matters", {
    headers,
    data: {
      title,
      client: "Client fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  const url = "/api/matters/" + id + "/client/requests";
  const item = {
    id: randomUUID(),
    label: "Original",
    provider: "Client",
    received: false,
    pieceId: null,
  };
  expect(
    (
      await context.request.post(url, {
        headers,
        data: { ...item, expected: 0 },
      })
    ).ok(),
  ).toBe(true);
  await page.goto("/app");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog", {
    name: "Bilan de clôture",
    exact: true,
  });
  const open = button("Clôturer le dossier");
  const resume = page.getByRole("button", {
    name: /^Reprendre · Clôture du dossier · Bilan du dossier Iris/,
  });
  await button("Mes dossiers").click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await page.setViewportSize({ width: 320, height: 844 });
  await openMatterSection(page, "gestion");
  await open.press("Enter");
  const first = dialog.getByRole("combobox", { name: /Original/ });
  await expect(first).toBeEnabled();
  const owner = await first.inputValue();
  await first.selectOption("");
  await first.selectOption(owner);
  await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await page.reload();
  await resume.press("Enter");
  await expect(dialog.getByText("Brouillon repris")).toBeVisible();
  await expect(first).toBeFocused();
  expect(
    (
      await context.request.post(url, {
        headers,
        data: { ...item, label: "Facture corrigée", expected: 1 },
      })
    ).ok(),
  ).toBe(true);
  await button("Confirmer la clôture").press("Enter");
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("Le dossier a changé");
  await expect(alert).toBeFocused();
  await expect(alert).toBeInViewport();
  await button("Actualiser le bilan").press("Enter");
  const current = dialog.getByRole("combobox", { name: /Facture corrigée/ });
  await expect(current).toBeFocused();
  await expect(current).toBeInViewport();
  await expect(dialog.locator(".input-draft")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await page.reload();
  await resume.press("Enter");
  const preview = page.getByRole("dialog", { name: "Ancien bilan de clôture" });
  await expect(preview).toContainText("lecture seule");
  await expect(preview).toContainText("Compte test");
  await expect(preview).not.toContainText(owner);
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await expect(button("Confirmer la clôture")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});
