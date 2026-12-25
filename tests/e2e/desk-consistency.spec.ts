import { cabinetTest as test, expect } from "./fixtures";

const headers = { "x-peritumia-client": "local" };

test("Pages principales · titre et menu stables au clavier sur les trois formats", async ({
  page,
}) => {
  await page.goto("/app");
  const menu = page.locator("#workspace-menu");
  const main = page.getByRole("main");
  for (const [width, height] of [
    [1440, 900],
    [834, 1112],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.mouse.move(width / 2, height / 2);
    const search = main.getByRole("button", {
      name: "Recherche et commandes",
      exact: true,
    });
    await expect(search).toHaveAccessibleDescription(/tout l’espace/);
    let first: { x: number; y: number; size: string } | undefined;
    for (const [name, title = name] of [
      ["Vue d’ensemble", "Votre espace de travail"],
      ["Pilotage", "Pilotage du cabinet"],
      ["Mes dossiers"],
      ["Mes documents"],
      ["Modèles juridiques"],
      ["Assistant juridique"],
      ["Clients et cabinet"],
      ["Sources juridiques"],
      ["Paramètres"],
    ]) {
      if (width <= 700)
        await main.getByRole("button", { name: "Ouvrir le menu" }).click();
      const link = menu.getByRole("button", { name, exact: true });
      await link.focus();
      await link.press("Enter");
      await expect(main).toBeFocused();
      const heading = main.getByRole("heading", {
        name: title,
        exact: true,
        level: 1,
      });
      await expect(heading).toBeInViewport();
      if (width <= 700) await expect(menu).not.toBeInViewport();
      else
        await expect(menu).toHaveCSS("width", width >= 1152 ? "238px" : "64px");
      const metrics = await heading.evaluate((h) => {
        const { x, y } = h.getBoundingClientRect();
        return { x, y, size: getComputedStyle(h).fontSize };
      });
      first ??= metrics;
      expect(metrics.size).toBe(first.size);
      expect(Math.abs(metrics.x - first.x)).toBeLessThan(2);
      expect(Math.abs(metrics.y - first.y)).toBeLessThan(2);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
});

test("Dossiers · les raccourcis réinitialisent la recherche et reviennent aux actifs", async ({
  page,
}) => {
  const response = await page.request.post("/api/matters", {
    headers,
    data: { title: "Affaire Orme", client: "Client fictif", area: "Civil" },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.goto("/app");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const search = page.getByRole("textbox", { name: "Rechercher un dossier" });
  const active = page.getByRole("table", { name: "Dossiers actifs" });
  await button("Mes dossiers").click();
  await button("Clos").click();
  await button("Voir tous les dossiers actifs").click();
  await expect(search).toBeFocused();
  for (const [via, action] of [
    ["Mes documents", "Rechercher un dossier"],
    ["Vue d’ensemble", "Voir les dossiers"],
    ["Assistant juridique", "Mes dossiers"],
  ]) {
    await button("Clos").click();
    await search.fill("autre dossier");
    await button(via).click();
    await button(action).click();
    await expect(search).toHaveValue("");
    await expect(button("Actifs")).toHaveAttribute("aria-pressed", "true");
    await expect(active).toContainText("Affaire Orme");
    if (action === "Rechercher un dossier") await expect(search).toBeFocused();
  }
});

test("Pièces sur mobile · retirer un fichier sans toucher aux voisins", async ({
  page,
}) => {
  const created = await page.request.post("/api/matters", {
    headers,
    data: { title: "Affaire Orme", client: "Client fictif", area: "Civil" },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const { id } = await created.json();
  for (const name of ["A.txt", "B.txt", "C.txt", "D.txt"]) {
    const piece = await page.request.post("/api/import", {
      headers,
      multipart: {
        matterId: id,
        file: {
          name,
          mimeType: "text/plain",
          buffer: Buffer.from("Pièce " + name),
        },
      },
    });
    expect(piece.ok(), await piece.text()).toBe(true);
  }
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Assistant juridique", exact: true })
    .click();
  await page.getByLabel("Dossier de la conversation").selectOption(id);
  const chips = page.locator(".attachment-chips");
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(chips.getByRole("button")).toHaveCount(4);
    for (const control of await chips.getByRole("button").all()) {
      const box = await control.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(24);
      expect(box!.height).toBeGreaterThanOrEqual(24);
    }
    expect(await chips.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
  }
  await chips.getByRole("button", { name: "Retirer B.txt" }).click();
  await expect(chips.getByRole("button")).toHaveCount(3);
  for (const name of ["A.txt", "C.txt", "D.txt"])
    await expect(
      chips.getByRole("button", { name: "Retirer " + name }),
    ).toBeVisible();
});

test("Modèles · le libellé et le clavier activent une case lisible à chaque largeur", async ({
  page,
}) => {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Créer un modèle", exact: true })
    .click();
  const field = page
    .getByRole("checkbox", { name: "Champ obligatoire" })
    .first();
  const label = page.locator("label").filter({ has: field });
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(field).toBeVisible();
    const box = await field.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(18);
    expect(box!.height).toEqual(box!.width);
    expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(
      width <= 700 ? 44 : 36,
    );
    const initial = await field.isChecked();
    await label.click();
    expect(await field.isChecked()).toBe(!initial);
    await field.press("Space");
    expect(await field.isChecked()).toBe(initial);
  }
});
