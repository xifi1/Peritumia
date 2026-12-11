import { cabinetTest as test, expect } from "./fixtures";
const headers = { "x-peritumia-client": "local" };

test.skip(
  process.env.PERITUMIA_TEST_LEGI !== "1",
  "La veille utilise deux exports LEGI fictifs isolés.",
);

test("Veille LEGI : comparer les exports, retenir la rédaction applicable et retrouver la décision dans le document", async ({
  page,
}) => {
  const matter = await page.request.post("/api/matters", {
    headers,
    data: {
      title: "Veille contractuelle",
      client: "Client fictif",
      area: "Contrats",
      visibility: "team",
    },
  });
  expect(matter.ok(), await matter.text()).toBeTruthy();
  const draft = await page.request.post("/api/drafts", {
    headers,
    data: {
      title: "Consultation sur les faits",
      matterId: (await matter.json()).id,
      html: "<p>Référence LEGIARTI000000000002.</p>",
    },
  });
  expect(draft.ok(), await draft.text()).toBeTruthy();
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Sources juridiques", exact: true })
    .click();
  const watch = page.getByRole("region", { name: "Veille des articles cités" });
  await expect(watch).toContainText(
    "Veille contractuelle · Consultation sur les faits · Version 1",
  );
  await watch.getByRole("button", { name: "Comparer les versions" }).click();
  await expect(watch).toContainText("Ancienne règle fictive.");
  await expect(watch).toContainText("Deuxième paragraphe conservé.");
  await watch
    .getByLabel("Version retenue pour les faits")
    .selectOption("previous");
  await watch.getByLabel("Date retenue pour le dossier").fill("2025-01-28");
  await watch
    .getByLabel("Motif de la décision")
    .fill("Vérification de la rédaction au jour des faits.");
  await watch.getByRole("button", { name: "Consigner la décision" }).click();
  await expect(
    watch.getByRole("heading", { name: "Décision consignée" }),
  ).toBeVisible();
  await watch
    .getByRole("button", { name: "Ouvrir la version 1 du document" })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "Vérification de la rédaction au jour des faits.",
  );
  await dialog.getByText("Relire la version de l’article conservée").click();
  await expect(dialog).toContainText("Ancienne règle fictive.");
});
