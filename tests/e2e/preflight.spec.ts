import { readFile } from "node:fs/promises";
import mammoth from "mammoth";
import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

test("Revue avant transmission, périmètre privé, export et invalidation après une nouvelle version", async ({
  page,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const title = "Revue du dossier fictif";
  const created = await page.request.post("/api/matters", {
    headers,
    data: {
      title,
      client: "Société confidentielle",
      area: "Public",
      visibility: "team",
    },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const matterId = (await created.json()).id;
  const draft = {
    matterId,
    title: "Mémoire confidentiel",
    html: "<p>{{Nom à compléter}} · Pièce n° 12. Article 1103 du Code civil.</p>",
  };
  const saved = await page.request.post("/api/drafts", {
    headers,
    data: draft,
  });
  expect(saved.ok(), await saved.text()).toBeTruthy();
  const doc = await saved.json();
  await page.goto("/app");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  async function capture(view: string) {
    const pane =
      view === "remises"
        ? page.getByRole("region", { name: "Remises et dépôts" })
        : page.getByRole("dialog");
    for (const [width, height] of [
      [1440, 1000],
      [390, 844],
      [320, 740],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
      });
      expect(
        await pane.evaluate(
          (node) =>
            node.scrollWidth <= node.clientWidth &&
            node.getBoundingClientRect().right <= innerWidth &&
            node.getBoundingClientRect().left >= 0,
        ),
        view + " · " + width + " px",
      ).toBe(true);
      if (view === "controle")
        await expect(button("Lancer le contrôle")).toBeInViewport({ ratio: 1 });
      await page.screenshot({
        path: test.info().outputPath(view + "-" + width + ".png"),
        animations: "disabled",
      });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  await button("Mes dossiers").click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "remises");
  await expect(button("Revue avant transmission")).toBeEnabled();
  await capture("remises");
  await button("Revue avant transmission").press("Enter");
  const review = page.getByRole("dialog", { name: "Revue avant transmission" });
  const target = review.getByRole("combobox", {
    name: "Destinataire de la transmission",
  });
  await target.selectOption("court");
  await expect(review.getByText("Brouillon enregistré")).toBeVisible();
  await capture("controle");
  await review
    .locator("summary")
    .filter({ hasText: "Fichiers à contrôler" })
    .press("Enter");
  await expect(review.getByRole("checkbox")).toBeChecked();
  await capture("selection");
  await page.keyboard.press("Escape");
  await expect(button("Revue avant transmission")).toBeFocused();
  await button("Revue avant transmission").click();
  await expect(target).toHaveValue("court");
  await button("Lancer le contrôle").press("Enter");
  const results = review.getByRole("region", { name: "Résultats de la revue" });
  await expect(results).toContainText("n° 12");
  await expect(results).toContainText("Champs incomplets");
  await expect(results).toContainText("Références juridiques");
  await expect(results).toContainText("Aucun visa");
  await expect(results.getByRole("heading", { level: 3 })).toBeFocused();
  await capture("resultats");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button("Exporter le rapport Word").click(),
  ]);
  const report = (
    await mammoth.extractRawText({
      buffer: await readFile(await download.path()),
    })
  ).value;
  expect(report).toContain("Juridiction");
  expect(report).toContain("version 1");
  expect(report).not.toContain("confidentiel");
  expect(report).not.toContain("Nom à compléter");
  const updated = await page.request.post("/api/drafts", {
    headers,
    data: { ...draft, id: doc.id, html: "<p>Version relue</p>" },
  });
  expect(updated.ok(), await updated.text()).toBeTruthy();
  await button("Exporter le rapport Word").click();
  await expect(review.getByRole("alert")).toContainText("changé");
  await expect(review.getByRole("alert")).toBeFocused();
  await button("Actualiser les fichiers").click();
  await button("Lancer le contrôle").click();
  await expect(results).toContainText("version 2");
  await expect(results).not.toContainText("Champs incomplets");
  await button("Modifier la sélection").press("Enter");
  await expect(target).toBeFocused();
  await expect(target).toHaveValue("court");
  await button("Fermer la revue").click();
  await button("Préparer la remise").click();
  const form = page.getByRole("dialog", {
    name: "Préparer la remise du dossier",
  });
  const recipient = form.getByLabel("Nom du destinataire");
  await recipient.fill("Me Exemple");
  await form
    .getByRole("combobox", { name: "Qualité du destinataire" })
    .selectOption("successor");
  await form.getByRole("checkbox", { name: /Mémoire confidentiel/ }).check();
  await expect(form.getByText("Brouillon enregistré")).toBeVisible();
  await capture("preparation");
  await button("Contrôler la sélection").click();
  await expect(review).toContainText("Confrère");
  await button("Lancer le contrôle").click();
  await expect(results).toContainText("version 2");
  await button("Retour à la préparation").click();
  await expect(button("Contrôler la sélection")).toBeFocused();
  await expect(recipient).toHaveValue("Me Exemple");
  await expect(
    form.getByRole("checkbox", { name: /Mémoire confidentiel/ }),
  ).toBeChecked();
});
