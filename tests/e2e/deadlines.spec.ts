import { test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

test("Fixer une échéance depuis une décision, retrouver le rappel et le traiter", async ({
  page,
}) => {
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
  await openMatterSection(page, "pieces");
  await page
    .getByRole("region", { name: "Pièces du dossier" })
    .getByRole("button", { name: /^decision-fictive.md/ })
    .click();
  await page
    .getByRole("button", { name: "Fixer une échéance depuis cette pièce" })
    .click();
  const form = page.getByRole("dialog", { name: "Nouvelle échéance" });
  await expect(form.getByLabel("Page ou bloc source")).toHaveValue("1");
  await form.getByLabel("Intitulé de l’échéance").fill("Confirmer le recours");
  await form.getByLabel("Date vérifiée sur la pièce").fill("2020-04-04");
  await form.getByLabel("Rappel dans l’application").selectOption("2");
  await expect(form.getByText("Brouillon enregistré")).toBeVisible();
  await form.getByRole("button", { name: "Annuler" }).click();
  await page
    .getByRole("button", { name: "Fixer une échéance depuis cette pièce" })
    .click();
  await expect(form.getByLabel("Intitulé de l’échéance")).toHaveValue(
    "Confirmer le recours",
  );
  await expect(form.getByLabel("Date vérifiée sur la pièce")).toHaveValue(
    "2020-04-04",
  );
  await expect(form.getByLabel("Rappel dans l’application")).toHaveValue("2");
  await form.getByRole("button", { name: "Confirmer l’échéance" }).click();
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
    .click();
  await expect(reminders).toHaveCount(0);
  await agenda.getByLabel("Afficher les échéances").selectOption("done");
  await expect(agenda).toContainText("Confirmer le recours");
  await agenda.getByRole("button", { name: "Rouvrir l’échéance" }).click();
  await expect(reminders).toContainText("Mes rappels d’échéances (1)");
});
