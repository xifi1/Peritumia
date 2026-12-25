import { cabinetTest, test, expect, type Page } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

async function openMatter(page: Page) {
  const request = page.context().request;
  const headers = { "x-peritumia-client": "local" };
  const title = "Dossier échéancier";
  const created = await request.post("/api/matters", {
    headers,
    data: {
      title,
      client: "Client fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(created.ok()).toBe(true);
  const matter = await created.json();
  const imported = await request.post("/api/import", {
    headers,
    multipart: {
      matterId: matter.id,
      file: {
        name: "decision-fictive.md",
        mimeType: "text/markdown",
        buffer: Buffer.from(
          "Vérifier la décision avant le rendez-vous client.",
        ),
      },
    },
  });
  expect(imported.ok()).toBe(true);
  await page.goto("/app");
  const dossiers = page.getByRole("button", {
    name: "Mes dossiers",
    exact: true,
  });
  await dossiers.click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  return { dossiers, title, matterId: matter.id };
}

cabinetTest(
  "Échéances · conserver la saisie lors d’une modification concurrente et exiger une reprise explicite",
  async ({ page }) => {
    const { matterId } = await openMatter(page);
    await openMatterSection(page, "echeances");
    const path = "/api/matters/" + matterId + "/deadlines";
    const headers = { "x-peritumia-client": "local" };
    const panel = page.getByRole("region", { name: "Échéances du dossier" });
    const modal = page.getByRole("dialog");
    const title = modal.getByLabel("Intitulé de l’échéance");
    const date = modal.getByLabel("Date vérifiée sur la pièce");
    const confirm = modal.getByRole("button", { name: "Confirmer l’échéance" });
    await panel
      .getByRole("button", { name: "Ajouter une échéance" })
      .press("Enter");
    await title.fill("Réunion de relecture");
    await date.fill("2030-03-04");
    await confirm.press("Enter");
    const edit = panel.getByRole("button", { name: "Modifier l’échéance" });
    await expect(edit).toBeVisible();
    await edit.press("Enter");
    await title.fill("Relecture finale");
    await expect(modal.getByText("Brouillon enregistré")).toBeVisible();
    const [existing] = await (await page.request.get(path, { headers })).json();
    const moved = await page.request.post(path, {
      headers,
      data: {
        id: existing.id,
        expected: existing.revision,
        content: { ...existing, dueDate: "2030-03-06" },
      },
    });
    expect(moved.ok()).toBe(true);
    await confirm.press("Enter");
    const rebase = modal.getByRole("button", {
      name: "Reprendre ma saisie sur cette version",
    });
    await expect(rebase).toBeFocused();
    await expect(modal).toContainText("6 mars 2030");
    await expect(confirm).toBeDisabled();
    await expect(title).toHaveValue("Relecture finale");
    await expect(date).toHaveValue("2030-03-04");
    await rebase.press("Enter");
    await expect(title).toBeFocused();
    await date.fill("2030-03-06");
    await confirm.press("Enter");
    await expect(edit).toBeFocused();
    await expect(panel.getByRole("article")).toContainText("Relecture finale");
    await expect(panel.locator("time")).toHaveAttribute(
      "datetime",
      "2030-03-06",
    );
  },
);

test("Fixer une échéance depuis une décision, retrouver le rappel et le traiter", async ({
  page,
}) => {
  const { dossiers, title } = await openMatter(page);
  await openMatterSection(page, "pieces");
  await page
    .getByRole("region", { name: "Pièces du dossier" })
    .getByRole("button", { name: /^decision-fictive.md/ })
    .click();
  const fromPiece = page.getByRole("button", {
    name: "Fixer une échéance depuis cette pièce",
  });
  await fromPiece.press("Enter");
  const form = page.getByRole("dialog", { name: "Nouvelle échéance" });
  await expect(form.getByLabel("Page ou bloc source")).toHaveValue("1");
  await form.getByLabel("Intitulé de l’échéance").fill("Confirmer le recours");
  await form.getByLabel("Date vérifiée sur la pièce").fill("2020-04-04");
  await form.getByLabel("Rappel dans l’application").selectOption("2");
  await expect(form.getByText("Brouillon enregistré")).toBeVisible();
  await form.getByRole("button", { name: "Annuler" }).click();
  await fromPiece.press("Enter");
  await expect(form.getByLabel("Intitulé de l’échéance")).toHaveValue(
    "Confirmer le recours",
  );
  await expect(form.getByLabel("Date vérifiée sur la pièce")).toHaveValue(
    "2020-04-04",
  );
  await expect(form.getByLabel("Rappel dans l’application")).toHaveValue("2");
  await form
    .getByRole("button", { name: "Confirmer l’échéance" })
    .press("Enter");
  await expect(fromPiece).toBeFocused();
  await expect(fromPiece).toBeInViewport();
  await page
    .getByRole("dialog", { name: "decision-fictive.md" })
    .getByRole("button", { name: "Fermer" })
    .click();
  const reminders = page.getByRole("complementary", {
    name: "Rappels d’échéances",
  });
  await expect(reminders).toContainText("Mes rappels d’échéances (1)");
  await page.reload();
  await expect(reminders).toContainText("Mes rappels d’échéances (1)");
  await reminders.getByRole("button", { name: /Mes rappels/ }).click();
  const reminder = reminders.getByRole("button", {
    name: /Confirmer le recours/,
  });
  await reminder.click();
  await expect(reminder).toBeHidden();
  await expect(
    page
      .getByRole("region", { name: "Échéances du dossier" })
      .getByRole("article"),
  ).toBeFocused();
  await dossiers.click();
  await page.getByRole("button", { name: "Échéancier", exact: true }).click();
  const calendar = page.getByRole("region", { name: "Échéancier de l’espace" });
  await expect(calendar).toContainText("Confirmer le recours");
  await calendar.getByRole("button", { name: /^Ouvrir la source/ }).click();
  await expect(page.getByRole("dialog").locator("pre")).toContainText(
    "rendez-vous",
  );
  await page.getByRole("button", { name: "Fermer", exact: true }).click();
  await calendar.getByRole("button", { name: title }).click();
  const agenda = page.getByRole("region", { name: "Échéances du dossier" });
  await expect(agenda.getByRole("article")).toBeFocused();
  await openMatterSection(page, "overview");
  await page.getByRole("button", { name: /Confirmer le recours/ }).click();
  await expect(agenda.getByRole("article")).toBeFocused();
  await agenda
    .getByRole("button", { name: "Marquer l’échéance comme traitée" })
    .press("Enter");
  await expect(reminders).toHaveCount(0);
  const filter = agenda.getByLabel("Afficher les échéances");
  await expect(filter).toBeFocused();
  await expect(filter).toBeInViewport();
  await filter.selectOption("done");
  await expect(agenda).toContainText("Confirmer le recours");
  await expect(agenda).not.toContainText("Rappel pour");
  // Let any request to focus the newly mounted row run before pressing Enter.
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await expect(filter).toBeFocused();
  await agenda
    .getByRole("button", { name: "Rouvrir l’échéance" })
    .press("Enter");
  const reopened = agenda.getByRole("article");
  await expect(reopened).toBeFocused();
  await expect(reopened).toContainText("Rappel pour");
  await expect(
    reopened.getByRole("button", { name: "Marquer l’échéance comme traitée" }),
  ).toBeVisible();
  await expect(reminders).toContainText("Mes rappels d’échéances (1)");
});

cabinetTest(
  "Échéances · sur mobile, créer depuis Traitées, modifier puis rouvrir la bonne échéance au clavier",
  async ({ page }) => {
    await openMatter(page);
    await page.setViewportSize({ width: 320, height: 844 });
    await openMatterSection(page, "echeances");
    const agenda = page.getByRole("region", { name: "Échéances du dossier" });
    const filter = agenda.getByLabel("Afficher les échéances");
    const row = (title: string) =>
      agenda.getByRole("article").filter({ hasText: title });
    const confirm = page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirmer l’échéance" });
    const date = page
      .getByRole("dialog")
      .getByLabel("Date vérifiée sur la pièce");
    const create = async (title: string, due: string) => {
      await agenda
        .getByRole("button", { name: "Ajouter une échéance" })
        .press("Enter");
      await page
        .getByRole("dialog")
        .getByLabel("Intitulé de l’échéance")
        .fill(title);
      await date.fill(due);
      await expect(confirm).toBeEnabled();
      await confirm.press("Enter");
      await expect(row(title)).toBeVisible();
    };
    const complete = async (title: string) => {
      await row(title)
        .getByRole("button", { name: "Marquer l’échéance comme traitée" })
        .press("Enter");
      await expect(row(title)).toHaveCount(0);
      await expect(filter).toBeFocused();
      await filter.selectOption("done");
      await expect(row(title)).toBeVisible();
      await expect(row(title)).not.toContainText("Rappel pour");
    };
    const first = "Relire la décision";
    const second = "Déposer les pièces";
    await create(first, "2030-02-11");
    await complete(first);
    await create(second, "2030-02-19");
    await expect(filter).toHaveValue("open");
    await expect(row(first)).toHaveCount(0);
    await expect(row(second)).toBeFocused();
    await expect(row(second)).toBeInViewport();
    const edit = row(second).getByRole("button", {
      name: "Modifier l’échéance",
    });
    await edit.press("Enter");
    await date.fill("2030-02-20");
    await page
      .getByRole("dialog")
      .getByLabel("Rappel dans l’application")
      .selectOption("2");
    await confirm.press("Enter");
    await expect(row(second).locator("time")).toHaveAttribute(
      "datetime",
      "2030-02-20",
    );
    await expect(row(second)).toContainText(/Rappel pour .*18 février 2030/);
    await expect(edit).toBeFocused();
    await expect(edit).toBeInViewport();
    await complete(second);
    await expect(row(first)).toBeVisible();
    await row(second)
      .getByRole("button", { name: "Rouvrir l’échéance" })
      .press("Enter");
    await expect(filter).toHaveValue("open");
    await expect(row(first)).toHaveCount(0);
    await expect(row(second)).toBeFocused();
    await expect(row(second)).toBeInViewport();
    await expect(row(second)).toContainText(/Rappel pour .*18 février 2030/);
  },
);
