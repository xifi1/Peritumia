import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import mammoth from "mammoth";
import {
  Document,
  Paragraph,
  Packer,
  InsertedTextRun,
  CommentRangeStart,
  CommentRangeEnd,
  CommentReference,
} from "docx";

const headers = { "x-peritumia-client": "local" };
test("Analyser deux pièces, relire une réponse, déroger à une règle et exporter la revue", async ({
  page,
  request,
}) => {
  const title = "Dossier de revue des contrats";
  const created = await request.post("/api/matters", {
    headers,
    data: { title, client: "Horizon", area: "Civil" },
  });
  expect(created.ok()).toBe(true);
  const { id } = await created.json();
  for (const [name, text] of [
    [
      "Contrat A.md",
      "Durée de 12 mois.\nPréavis de 2 mois.\nArticle responsabilité.",
    ],
    ["Contrat B.md", "Durée de 18 mois.\nPréavis de 6 mois."],
  ]) {
    const imported = await request.post("/api/import", {
      headers,
      multipart: {
        matterId: id,
        file: { name, mimeType: "text/markdown", buffer: Buffer.from(text) },
      },
    });
    expect(imported.ok()).toBe(true);
  }
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/app");
  await button("Mes dossiers").click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "revue");
  await button("Règles du cabinet").click();
  await button("Ajouter une règle").click();
  await button("Publier les règles du cabinet").click();
  await button("Pièces et colonnes").click();
  await button("Lancer l’analyse").click();
  const matrix = page.getByRole("dialog", { name: "Tableau d’analyse" });
  await expect(matrix.getByRole("row")).toHaveCount(3);
  await matrix
    .getByRole("button", { name: /Contrat A.*Durée.*12 mois/ })
    .click();
  await expect(page.getByRole("blockquote")).toContainText("Durée de 12 mois");
  await button("Valider la réponse").click();
  await matrix
    .getByRole("button", { name: /Contrat A.*Préavis de résiliation.*2 mois/ })
    .click();
  await page.getByLabel("Motif de la dérogation").fill("Exception négociée.");
  await button("Demander une dérogation").click();
  await matrix
    .getByRole("button", { name: /Contrat A.*Dérogation demandée/ })
    .click();
  await page.getByLabel("Motif de la dérogation").fill("Relecture effectuée.");
  await button("Accorder la dérogation").click();
  await expect(
    matrix.getByText("Dérogation accordée", { exact: false }),
  ).toBeVisible();
  await button("Pièces et colonnes").click();
  await page.getByLabel("Relancer aussi les cellules").check();
  await button("Actualiser l’analyse").click();
  await expect(
    matrix.getByText("Dérogation accordée", { exact: false }),
  ).toBeVisible();
  for (const format of ["Excel", "Word"]) {
    const download = page.waitForEvent("download");
    await button("Exporter en " + format).click();
    const buffer = await readFile((await (await download).path())!);
    const content =
      format === "Excel"
        ? await (
            await JSZip.loadAsync(buffer)
          )
            .file("xl/worksheets/sheet2.xml")!
            .async("string")
        : (await mammoth.extractRawText({ buffer })).value;
    expect(content).toContain("Relecture effectuée.");
  }
  await matrix.getByRole("button", { name: "Fermer", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Tableau d’analyse").click();
  await expect(
    matrix.getByRole("button", { name: /Contrat A.*Durée.*Validé/ }),
  ).toBeVisible();
  expect(await matrix.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(
    true,
  );
  await matrix
    .getByRole("button", { name: /Contrat A.*Durée.*Validé/ })
    .click();
  await button("Ouvrir la source · page 1").click();
  await expect(page.locator("mark").first()).toContainText("Durée");
});

test("Contrôler la version Word et confronter l’acte à une annexe du dossier", async ({
  page,
  request,
}) => {
  const created = await request.post("/api/matters", {
    headers,
    data: {
      title: "Contrôle avant signature",
      client: "Horizon",
      area: "Civil",
    },
  });
  const { id } = await created.json();
  expect(created.ok()).toBe(true);
  const imported = await request.post("/api/import", {
    headers,
    multipart: {
      matterId: id,
      file: {
        name: "Annexe 2 - Délais.md",
        mimeType: "text/markdown",
        buffer: Buffer.from("Préavis de 45 jours."),
      },
    },
  });
  expect(imported.ok()).toBe(true);
  await request.post("/api/drafts", {
    headers,
    data: {
      title: "Acte et délais",
      matterId: id,
      html: "<p>Préavis de 30 jours.</p><p>Date de fin : 31/02/2027.</p><p>Selon l’annexe 2.</p>",
    },
  });
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Historique de Acte et délais" })
    .click();
  await page
    .getByRole("button", {
      name: "Contrôler la cohérence de l’acte",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Contrôler la cohérence de l’acte",
  });
  await expect(dialog.getByText("Date calendaire impossible")).toBeVisible();
  await expect(
    dialog.getByText(/Commentaires · 0 · Marques de révision · 0/),
  ).toBeVisible();
  await dialog.getByText("Comparer l’acte aux pièces du dossier").click();
  await dialog.getByRole("checkbox", { name: /Annexe 2/ }).check();
  await dialog.getByRole("button", { name: "Comparer les annexes" }).click();
  await expect(
    dialog.getByText("Écart possible avec une annexe"),
  ).toBeVisible();
  await expect(dialog.getByText(/p. 1 · Préavis de 45 jours/)).toBeVisible();
  await expect(dialog.getByText("Annexe citée introuvable")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Fermer le contrôle" }).click();
  // Supply a local, commented Word version without needing an Office service.
  const marked = await Packer.toBuffer(
    new Document({
      comments: {
        children: [
          {
            id: 0,
            author: "Mme Exemple",
            children: [new Paragraph("Note interne sur la clause")],
          },
        ],
      },
      sections: [
        {
          children: [
            new Paragraph({
              children: [
                new CommentRangeStart(0),
                new InsertedTextRun({
                  id: 1,
                  author: "Mme Exemple",
                  date: "2026-02-01T10:00:00Z",
                  text: "Nouvelle clause.",
                }),
                new CommentRangeEnd(0),
                new CommentReference(0),
              ],
            }),
          ],
        },
      ],
    }),
  );
  await page.route("**/api/office/drafts/*/versions/*/docx", (route) =>
    route.fulfill({
      body: marked,
      contentType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
  );
  await page
    .getByRole("button", {
      name: "Contrôler la cohérence de l’acte",
      exact: true,
    })
    .click();
  await expect(dialog.getByText("Commentaires présents")).toBeVisible();
  await expect(
    dialog.getByText("Modifications suivies présentes"),
  ).toBeVisible();
  await expect(dialog).not.toContainText("Note interne sur la clause");
});
