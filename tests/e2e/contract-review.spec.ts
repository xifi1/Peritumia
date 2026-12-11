import { cabinetTest as test, expect } from "./fixtures";
import mammoth from "mammoth";
import { readFile } from "node:fs/promises";
const headers = { "x-peritumia-client": "local" };
test("Suivre une négociation depuis un écart Word et contrôler le document complet", async ({
  page,
  request,
}) => {
  const seed = {
    title: "Contrat pour négociation",
    matterId: "",
    html: "<p>Article 1 – Objet</p><p>Préavis de 30 jours.</p>",
  };
  const draft = await (
    await request.post("/api/drafts", { headers, data: seed })
  ).json();
  await request.post("/api/drafts", {
    headers,
    data: {
      ...seed,
      id: draft.id,
      html:
        seed.html.replace("30 jours", "90 jours") +
        "<p>Voir l’article 7 et l’annexe 2. Nom : {{Client}}.</p>",
    },
  });
  const versions = await (
    await request.get("/api/office/drafts/" + draft.id + "/versions", {
      headers,
    })
  ).json();
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Historique de Contrat pour négociation" })
    .click();
  await page.getByLabel("Version de référence").selectOption(versions[1].id);
  await page
    .getByRole("button", { name: "Négocier ce passage" })
    .first()
    .click();
  const board = page.getByRole("dialog", { name: "Tableau de négociation" });
  await board.getByLabel("Clause ou sujet").fill("Préavis");
  await board.getByLabel("Demande reçue").fill("90 jours");
  await board.getByLabel("Réponse proposée").fill("45 jours");
  await board
    .getByLabel("Marge de négociation interne")
    .fill("Limite confidentielle");
  await board
    .getByLabel("Décision du client")
    .fill("Instruction confidentielle");
  await board.getByRole("button", { name: "Enregistrer le point" }).click();
  await expect(board.getByRole("heading", { name: "Préavis" })).toBeVisible();
  await board
    .getByRole("button", { name: "Préparer un export partageable" })
    .click();
  await expect(board.locator(".neg-export-preview")).not.toContainText(
    "confidentielle",
  );
  const download = page.waitForEvent("download");
  await board
    .getByRole("button", { name: "Télécharger le Word à partager" })
    .click();
  const text = (
    await mammoth.extractRawText({
      buffer: await readFile((await (await download).path())!),
    })
  ).value;
  expect(text).toContain("45 jours");
  expect(text).not.toContain("confidentielle");
  await board.getByRole("button", { name: "Fermer", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Contrôler la cohérence de l’acte",
      exact: true,
    })
    .click();
  const check = page.getByRole("dialog", {
    name: "Contrôler la cohérence de l’acte",
  });
  await expect(check.getByRole("status")).toHaveText("3 points à vérifier.");
  await check.getByRole("button", { name: "Voir le passage" }).last().click();
  await expect(check.locator("mark")).toHaveText("{{Client}}");
  await check.getByText("Vérifier des annexes jointes séparément").click();
  await check.getByLabel("Sélectionner les annexes prévues").setInputFiles({
    name: "Annexe 2 - Tarifs.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("essai"),
  });
  await expect(check.getByRole("status")).toHaveText("2 points à vérifier.");
});

test("Atteindre exactement le champ vide dans Euro-Office", async ({
  page,
  request,
}) => {
  test.skip(
    process.env.CLAUSE_OFFICE_TEST !== "1",
    "Serveur Euro-Office de test requis.",
  );
  test.setTimeout(150000);
  const title = "Acte à contrôler dans Word";
  await request.post("/api/drafts", {
    headers,
    data: {
      title,
      matterId: "",
      html: "<p>Article 1 – Parties</p><p>Le client {{Client}} signe le contrat.</p>",
    },
  });
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page.locator(".document-preview").filter({ hasText: title }).click();
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({ timeout: 90000 });
  const button = page.getByRole("button", {
    name: "Contrôler la cohérence de l’acte",
    exact: true,
  });
  await expect(button).toBeEnabled({ timeout: 30000 });
  await button.click();
  const review = page.getByRole("dialog", {
    name: "Contrôler la cohérence de l’acte",
  });
  await review
    .getByRole("button", { name: "Atteindre ce passage dans le document" })
    .click();
  await expect(review).toHaveCount(0);
  await page.getByRole("button", { name: "Clausier", exact: true }).click();
  const library = page.getByRole("dialog", { name: "Clausier" });
  await library
    .getByRole("button", { name: "Reprendre la sélection Word" })
    .click();
  await expect(library.getByLabel("Texte de la clause")).toHaveValue(
    "{{Client}}",
  );
});
