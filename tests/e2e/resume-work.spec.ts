import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect, type Page } from "./fixtures";
const headers = { "x-peritumia-client": "local" };
async function create(page: Page) {
  const { user, workspace } = await (
    await page.request.get("/api/auth/me", { headers })
  ).json();
  const matter = await page.request.post("/api/matters", {
    headers,
    data: {
      title: "Contrat Dumas",
      client: "Client pilote",
      area: "Contrats",
      visibility: "team",
    },
  });
  expect(matter.ok(), await matter.text()).toBe(true);
  const { id: mid } = await matter.json();
  const seed = async (key: string, values: object, matterId = mid) => {
    const response = await page.request.post("/api/input-drafts", {
      headers,
      data: {
        userId: user.id,
        workspaceId: workspace.id,
        matterId,
        key,
        revision: 0,
        values,
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
  };
  return { seed, mid, user };
}
test("L’accueil retrouve une échéance incomplète sur mobile et propose les sources devenues indisponibles en lecture seule", async ({
  page,
}, info) => {
  const { seed, user } = await create(page);
  const title = "Relire le contrat avant signature";
  await seed("deadline-new", {
    id: randomUUID(),
    baseRevision: 0,
    title,
    date: "",
    pieceId: "",
    page: null,
    assigneeId: user.id,
    reminderDays: 3,
  });
  await seed("piece:" + randomUUID(), { label: "Pièce retirée" });
  await seed("assistant:new", { prompt: "Ma question" }, "");
  await seed("note:fact:::", {
    content: {
      kind: "fact",
      text: "Courrier reçu",
      date: "",
      status: "Allégué",
      source: null,
    },
  });
  await page.goto("/app");
  const index = page.getByRole("region", { name: "Reprendre mon travail" });
  await expect(
    index.getByRole("button", { name: "Tous les brouillons (4)" }),
  ).toBeVisible();
  await index.screenshot({ path: info.outputPath("index.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await index.getByRole("button", { name: "Tous les brouillons (4)" }).click();
  const query = index.getByRole("searchbox");
  await query.fill("piece");
  const preview = index.getByRole("button", { name: /^Aperçu · Fiche/ });
  await preview.click();
  await expect(page.getByRole("dialog")).toContainText("Pièce retirée");
  await page.keyboard.press("Escape");
  await expect(preview).toBeFocused();
  await query.press("Escape");
  await expect(query).toBeFocused();
  await expect(query).toHaveValue("");
  await expect(index.locator(".resume-row")).toHaveCount(4);
  await query.fill("echeance");
  await expect(index.locator(".resume-row")).toHaveCount(1);
  await index.screenshot({ path: info.outputPath("index-mobile.png") });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 320, height: 740 });
  await index
    .getByRole("button", { name: "Aperçu · Échéance · Contrat Dumas" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Échéance", exact: true });
  await expect(dialog.getByText("3 jours")).toBeVisible();
  await expect(dialog.getByText(title)).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await dialog.getByRole("button", { name: "Reprendre" }).click();
  const form = page.getByRole("dialog", { name: "Nouvelle échéance" });
  await expect(form.getByLabel("Intitulé de l’échéance")).toHaveValue(title);
  await expect(form.getByLabel("Rappel dans l’application")).toHaveValue("3");
  await page.reload();
  await page
    .getByRole("button", { name: /^Reprendre · Fait de la chronologie/ })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "Fait de la chronologie" })
      .locator("textarea")
      .first(),
  ).toHaveValue("Courrier reçu");
});
test("Reprendre recharge la révision écrite dans un autre onglet et ne l’efface pas", async ({
  page,
  context,
}) => {
  await page.goto("/app");
  const prompt = page.getByLabel("Votre demande juridique");
  await expect(prompt).toBeEnabled();
  const second = await context.newPage();
  await second.goto("/app");
  await second
    .getByLabel("Votre demande juridique")
    .fill("Écriture depuis un autre onglet");
  await expect(second.getByText("Brouillon enregistré")).toBeVisible();
  await page.bringToFront();
  await page.getByRole("button", { name: "Actualiser les brouillons" }).click();
  await page
    .getByRole("button", { name: /^Reprendre · Demande à l’assistant/ })
    .click();
  await expect(prompt).toHaveValue("Écriture depuis un autre onglet");
  await page.reload();
  await expect(prompt).toHaveValue("Écriture depuis un autre onglet");
});
test("Pilotage du cabinet, filtrage des charges, budget et accès direct à une échéance", async ({
  page,
}, info) => {
  const { mid, user } = await create(page);
  const imported = await page.request.post("/api/import", {
    headers,
    multipart: {
      matterId: mid,
      file: {
        name: "contrat.md",
        mimeType: "text/markdown",
        buffer: Buffer.from("Document fictif pour le pilotage."),
      },
    },
  });
  expect(imported.ok(), await imported.text()).toBe(true);
  const { id: pieceId } = await imported.json();
  const post = async (path: string, data: object) => {
    const response = await page.request.post("/api/matters/" + mid + path, {
      headers,
      data,
    });
    expect(response.ok(), await response.text()).toBe(true);
  };
  await post("/deadlines", {
    id: randomUUID(),
    expected: 0,
    content: {
      pieceId,
      title: "Retour client",
      assigneeId: user.id,
      dueDate: "2020-06-02",
      page: 1,
      reminderDays: 3,
      completed: false,
    },
  });
  await post("/time", { revision: 0, budget: 7000, rates: [] });
  await post("/fees", {
    expected: 0,
    content: {
      scope: "",
      terms: "",
      convention: "",
      entries: [
        {
          id: randomUUID(),
          date: "2026-03-01",
          kind: "service",
          label: "Entretien",
          cents: 10000,
          approval: "",
        },
      ],
    },
  });
  await page.goto("/app");
  const bar = page.locator(".main > .topbar");
  await expect(bar).toBeVisible();
  const initialBar = await bar.boundingBox();
  await page.getByRole("button", { name: "Pilotage", exact: true }).click();
  const panel = page.locator(".practice");
  await expect(panel.getByText("Retour client")).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Navigation principale" }),
  ).toBeVisible();
  expect(await bar.boundingBox()).toEqual(initialBar);
  const search = panel.getByRole("searchbox");
  await search.fill("Introuvable");
  await expect(
    panel.getByText("Aucune action pour cette sélection."),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Effacer la recherche" }).click();
  await expect(search).toBeFocused();
  await panel
    .locator("aside")
    .getByRole("button", { name: /Compte test/ })
    .click();
  await panel.screenshot({ path: info.outputPath("pilotage.png") });
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(panel.getByLabel("Collaborateur", { exact: true })).toHaveValue(
    user.id,
  );
  await panel.getByRole("button", { name: /Temps et budgets/ }).click();
  await panel.getByRole("checkbox").check();
  await expect(panel.getByText(/Budget dépassé de/)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 390, height: 844 });
  await panel.getByRole("button", { name: /Délais critiques/ }).click();
  await expect(
    panel.locator(".practice-line").getByText(/En retard ·/),
  ).toBeVisible();
  await panel.screenshot({ path: info.outputPath("pilotage-mobile.png") });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await panel.getByRole("button", { name: /Retour client/ }).click();
  await expect(
    page.getByRole("navigation", { name: "Dans ce dossier" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Échéances du dossier" })
      .getByRole("heading", { name: "Retour client", exact: true }),
  ).toBeVisible();
});
