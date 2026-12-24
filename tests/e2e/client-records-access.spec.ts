import type { Locator } from "@playwright/test";
import { cabinetTest as test, expect, type Page } from "./fixtures";

const headers = { "x-peritumia-client": "local" };

// Move focus as soon as the next control mounts. Waiting a frame before
// checking it catches a delayed focus that would redirect Enter or Space.
async function openAndMove(trigger: Locator, selector: string, next: Locator) {
  await trigger.evaluate((button, selector) => {
    const directory = button.closest(".matter-directory")!;
    const observer = new MutationObserver(() => {
      const target = directory.querySelector<HTMLElement>(selector);
      if (!target) return;
      observer.disconnect();
      target.focus();
    });
    observer.observe(directory, { childList: true, subtree: true });
  }, selector);
  await trigger.press("Enter");
  await trigger
    .page()
    .evaluate(
      () => new Promise<void>((done) => requestAnimationFrame(() => done())),
    );
  await expect(next).toBeFocused();
}

async function openDirectory(page: Page) {
  const create = async (title: string) => {
    const response = await page.context().request.post("/api/matters", {
      headers,
      data: {
        title,
        client: "Étude du Canal",
        area: "Civil",
        visibility: "private",
      },
    });
    expect(response.ok()).toBe(true);
    const { id } = await response.json();
    return id as string;
  };
  const first = await create("Affaire Pivoine");
  const second = await create("Affaire Verveine");
  const third = await create("Affaire Lilas");
  await page.goto("/app");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Clients et cabinet").press("Enter");
  const list = page.getByRole("table", { name: "Fiches clients" });
  const search = page.getByRole("searchbox", { name: /Rechercher un client/ });
  const back = button("Toutes les fiches");
  const open = button("Rapprocher ou séparer des dossiers");
  const dialog = page.getByRole("dialog", {
    name: "Vérifier l’identité du client",
  });
  const select = dialog.getByLabel("Dossier à vérifier");
  const check = dialog.getByRole("checkbox");
  const attach = button("Rattacher le dossier");
  const detach = button("Séparer le dossier");
  const row = list.getByRole("button", { name: /Affaire Pivoine/ });
  await expect(list.getByRole("button")).toHaveCount(3);
  return {
    first,
    second,
    third,
    list,
    search,
    back,
    open,
    dialog,
    select,
    check,
    attach,
    detach,
    row,
  };
}

test("Fiches clients · retour clavier sur le bon homonyme et confirmation à 320 px", async ({
  page,
}) => {
  const {
    second,
    third,
    list,
    search,
    back,
    open,
    dialog,
    select,
    check,
    attach,
    detach,
    row,
  } = await openDirectory(page);
  await page.setViewportSize({ width: 320, height: 844 });
  await search.fill("etude pivoine");
  await expect(list.getByRole("button")).toHaveCount(1);
  await row.press("Enter");
  await expect(back).toBeFocused();
  await expect(back).toBeInViewport();
  await expect(page.getByRole("article")).toHaveCount(1);
  await open.press("Enter");
  await expect(select).toBeFocused();
  await select.selectOption(second);
  await check.press("Space");
  await select.selectOption(third);
  await expect(check).not.toBeChecked();
  await expect(attach).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await back.press("Enter");
  await expect(row).toBeFocused();
  await expect(search).toHaveValue("etude pivoine");
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await row.press("Enter");
  await open.press("Enter");
  await expect(select).toHaveValue("");
  await select.selectOption(second);
  expect((await check.boundingBox())?.width).toBeGreaterThanOrEqual(20);
  expect(
    await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await check.press("Space");
  await attach.press("Enter");
  await expect(page.getByRole("article")).toHaveCount(2);
  await expect(open).toBeFocused();
  const totals = page.getByRole("group", {
    name: "Calculer les totaux des dossiers vérifiés",
  });
  await expect(totals.getByRole("checkbox")).toHaveCount(2);
  const fee = totals.getByRole("checkbox", { name: /Affaire Verveine/ });
  expect((await fee.boundingBox())?.width).toBeGreaterThanOrEqual(20);
  await fee.press("Space");
  await expect(totals.getByText("Reste à encaisser")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await open.press("Enter");
  await select.selectOption(second);
  await expect(detach).toBeDisabled();
  await check.press("Space");
  await detach.press("Enter");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("article")).toContainText("Affaire Pivoine");
  await expect(open).toBeFocused();
  await back.press("Enter");
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport();
  await expect(list.getByRole("button")).toHaveCount(3);
});

test("Rapprochement · une erreur rend la main sans conserver la confirmation", async ({
  page,
}) => {
  const { row, second, open, dialog, select, check, attach } =
    await openDirectory(page);
  await row.press("Enter");
  await open.press("Enter");
  await select.selectOption(second);
  await check.press("Space");
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const endpoint = "**/api/cabinet/clients";
  await page.route(
    endpoint,
    async (route) => {
      await held;
      await route.fulfill({
        status: 503,
        json: { error: "Réessayez après actualisation." },
      });
    },
    { times: 1 },
  );
  const sent = page.waitForRequest(endpoint);
  await attach.press("Enter");
  await sent;
  try {
    await expect(select).toBeDisabled();
    await expect(check).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "Fermer" })).toBeDisabled();
  } finally {
    release();
  }
  const alert = dialog.getByRole("alert");
  await expect(alert).toBeFocused();
  await expect(alert).toContainText("Réessayez");
  await expect(check).not.toBeChecked();
  await expect(attach).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await expect(page.getByRole("article")).toHaveCount(1);
});

test("Fiche client · un rapprochement concurrent suspend la confirmation et la recherche retrouve aussi le troisième dossier", async ({
  page,
}) => {
  const {
    first,
    second,
    third,
    list,
    search,
    back,
    open,
    dialog,
    select,
    check,
    attach,
    detach,
    row,
  } = await openDirectory(page);
  const request = page.context().request;
  const details = (id: string) => ({
    id,
    clientId: null,
    client: "Étude du Canal",
    contacts: "",
  });
  await row.press("Enter");
  await open.press("Enter");
  await select.selectOption(second);
  await check.press("Space");
  const parallel = await request.post("/api/cabinet/clients", {
    headers,
    data: {
      kind: "link",
      source: details(first),
      target: details(second),
      confirmed: true,
    },
  });
  expect(parallel.ok()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("La fiche a changé");
  await expect(alert).toBeFocused();
  await expect(select).toBeDisabled();
  await expect(check).not.toBeChecked();
  await expect(detach).toHaveCount(0);
  await dialog
    .getByRole("button", { name: "Actualiser la fiche" })
    .press("Enter");
  await expect(open).toBeFocused();
  await expect(page.getByRole("article")).toHaveCount(2);
  await openAndMove(
    open,
    'dialog[open] [aria-label="Fermer"]',
    dialog.getByRole("button", { name: "Fermer" }),
  );
  await expect(check).toBeDisabled();
  await select.selectOption(third);
  await check.press("Space");
  await expect(check).toBeChecked();
  await attach.press("Enter");
  await expect(page.getByRole("article")).toHaveCount(3);
  await back.press("Enter");
  const record = list.getByRole("button");
  await expect(record).toHaveCount(1);
  const text = await record.innerText();
  const hidden = ["Pivoine", "Verveine", "Lilas"].filter(
    (name) => !text.includes(name),
  );
  expect(hidden).toHaveLength(1);
  await search.fill(hidden[0]);
  await expect(record).toContainText(hidden[0]);
  await openAndMove(record, ".hub-actions > button", open);
  await page.keyboard.press("Enter");
  await expect(dialog.getByText(/^Fiche ouverte/)).toContainText(hidden[0]);
});
