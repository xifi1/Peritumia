import { openMatterSection } from "./matter-navigation";
import { test, expect } from "./fixtures";
import { createCanvas } from "@napi-rs/canvas";
import PDFDocument from "pdfkit";
import mammoth from "mammoth";
import { readFile } from "node:fs/promises";
const headers = { "x-peritumia-client": "local" };

async function mixedInvoice() {
  const image = createCanvas(960, 240);
  const ctx = image.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 960, 240);
  ctx.fillStyle = "black";
  ctx.font = "bold 64px Arial";
  ctx.fillText("TOTAL 4250 EUR", 30, 130);
  const doc = new PDFDocument();
  const chunks: Buffer[] = [];
  const buffer = new Promise<Buffer>((resolve) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
  });
  doc.text("Premiere page du dossier de qualification des pieces.");
  doc
    .addPage()
    .text(
      "Facture civile numero F-2026-003 pour la prestation de maintenance.",
    );
  doc.image(image.toBuffer("image/png"), 50, 180, { width: 440 });
  doc.end();
  return buffer;
}

test("Vérifier une facture mixte, retrouver le montant et exporter son bordereau", async ({
  page,
  request,
}) => {
  test.setTimeout(150000);
  page.setDefaultTimeout(15000);
  const matter = await (
    await request.post("/api/matters", {
      headers,
      data: {
        title: "Assignation en paiement",
        client: "Client fictif",
        area: "Civil",
      },
    })
  ).json();
  const pdf = {
    name: "facture.pdf",
    mimeType: "application/pdf",
    buffer: await mixedInvoice(),
  };
  const upload = () =>
    request.post("/api/import", {
      headers,
      multipart: { matterId: matter.id, file: pdf },
    });
  const first = await (await upload()).json();
  expect(first.number).toBe(1);
  expect(first.pages[1].text).not.toContain("4250");
  expect(first.pages[1].mixedPdf).toBe(true);
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Assignation en paiement/ }).click();
  await openMatterSection(page, "pieces");
  await expect(page.locator(".piece-row")).toContainText(
    /2 pages · [1-9]\d*(?:,\d)? Ko/,
  );
  await page.getByLabel("PDF à vérifier").setInputFiles(pdf);
  const review = page.getByRole("dialog", {
    name: "Vérifier le PDF avant import",
  });
  await review.getByLabel("Page du PDF").selectOption("2");
  await expect(review.locator("pre")).toContainText("F-2026-003");
  await expect(review.getByRole("alert")).toContainText(
    "Page 2 · image non lue",
  );
  await expect(review.locator("img")).toHaveJSProperty("complete", true);
  await review
    .getByRole("button", { name: "Relancer l’OCR sur cette page" })
    .click();
  await expect(review.locator("pre")).toContainText("4250", { timeout: 90000 });
  await expect(review.locator("pre")).toContainText("F-2026-003");
  await expect(review.getByRole("alert")).toHaveCount(0);
  await expect(
    review.getByText(/Version OCR 2 de la pièce n° 1/),
  ).toBeVisible();
  await review.getByRole("button", { name: "Importer le PDF" }).click();
  await expect(review).toHaveCount(0, { timeout: 20000 });
  await page.getByRole("button", { name: "Modifier la pièce n° 2" }).click();
  await page.getByLabel("Libellé de la pièce").fill("Facture acquittée");
  await page.getByLabel("Date de la pièce").fill("2026-07-14");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Enregistrer" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Rechercher dans les pièces").fill("4250");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: /N° 2 · Facture acquittée · Page 2/ })
    .click();
  await expect(page.getByRole("dialog").locator("pre")).toContainText("4250");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Fermer" })
    .click();
  const downloaded = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Exporter le bordereau Word" })
    .click();
  const project = page.getByRole("dialog", { name: "Projet de bordereau" });
  await expect(project.getByRole("checkbox")).toHaveCount(2);
  for (const box of await project.getByRole("checkbox").all())
    await box.check();
  await project.getByRole("button", { name: "Télécharger le projet" }).click();
  const download = await downloaded;
  const { value } = await mammoth.extractRawText({
    buffer: await readFile((await download.path())!),
  });
  expect(value).toContain("Assignation en paiement");
  expect(value).toContain("Facture acquittée");
  expect(value).toContain("14/07/2026");
  expect(value).not.toContain("facture.pdf");
  expect(value).toContain("Projet à finaliser");
  const state = await (await request.get("/api/state", { headers })).json();
  const second = state.pieces.find((p: { number: number }) => p.number === 2);
  expect(
    state.pieces.find((p: { id: string }) => p.id === first.id).pages,
  ).toEqual(first.pages);
  expect(second.ocrRevision).toEqual({
    sourceId: first.id,
    sourceNumber: 1,
    version: 2,
    pages: [2],
  });
  expect(second.contentHash).toBe(first.contentHash);
  expect(second.pages[1].mixedPdf).toBeUndefined();
  expect(second.name).toBe("facture.pdf");
  expect(second.pages.map((p: { ocr: boolean }) => p.ocr)).toEqual([
    false,
    true,
  ]);
  // Replay an answer saved before the piece was relabelled, as in the review suite.
  await page.route("**/api/state", async (route) => {
    const response = await route.fetch();
    const snapshot = await response.json();
    snapshot.conversations.push({
      id: crypto.randomUUID(),
      title: "Relecture de la facture",
      matterId: matter.id,
      task: "Recherche juridique",
      pieceIds: [first.id, second.id],
      updatedAt: second.createdAt,
      messages: [
        { role: "user", content: "Contrôler la pièce d’origine" },
        {
          role: "assistant",
          content: "[facture.pdf, p. 2]",
          pieceReferences: [
            { id: first.id, name: "facture.pdf", pages: [1, 2] },
          ],
        },
        { role: "user", content: "Retrouver le montant" },
        {
          role: "assistant",
          content: "[facture.pdf, p. 2]",
          pieceReferences: [
            { id: second.id, name: "facture.pdf", pages: [1, 2] },
          ],
        },
      ],
    });
    await route.fulfill({ response, json: snapshot });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.reload();
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Assignation en paiement/ }).click();
  await openMatterSection(page, "travaux");
  await page
    .getByRole("group", { name: "Travaux", exact: true })
    .getByRole("button", { name: /Relecture de la facture/ })
    .click();
  const references = page.getByRole("button", {
    name: "[facture.pdf, p. 2]",
    exact: true,
  });
  await expect(references).toHaveCount(2);
  await references.first().click();
  const original = page.getByRole("dialog", { name: "facture.pdf" });
  await expect(original.getByLabel("Page ou bloc de la pièce")).toHaveValue(
    "2",
  );
  await expect(original.getByRole("alert")).toContainText("n’a pas été lue");
  await expect(original.locator("pre")).not.toContainText("4250");
  await original.getByRole("button", { name: "Fermer" }).click();
  await references.last().click();
  const citation = page.getByRole("dialog", { name: "Facture acquittée" });
  await expect(citation.getByLabel("Page ou bloc de la pièce")).toHaveValue(
    "2",
  );
  await expect(citation.locator("pre")).toContainText("4250");
  await request.delete(`/api/pieces/${second.id}`, { headers });
  expect((await (await upload()).json()).number).toBe(3);
});
