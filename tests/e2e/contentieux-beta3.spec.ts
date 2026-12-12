import { cabinetTest as test, expect, type Page } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import mammoth from "mammoth";
const headers = { "x-peritumia-client": "local" };
async function dossier(
  page: Page,
  title: string,
  files: [string, Buffer | string][],
) {
  const request = page.context().request;
  const response = await request.post("/api/matters", {
    headers,
    data: {
      title,
      client: "Mme Confidentielle",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(response.ok()).toBe(true);
  const { id } = await response.json();
  for (const [name, text] of files) {
    const imported = await request.post("/api/import", {
      headers,
      multipart: {
        matterId: id,
        file: {
          name,
          mimeType:
            typeof text === "string" ? "text/markdown" : "application/pdf",
          buffer: typeof text === "string" ? Buffer.from(text) : text,
        },
      },
    });
    expect(imported.ok(), await imported.text()).toBe(true);
  }
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  return id;
}
const claim =
  "Demande le paiement du solde Horizon de 6 000 EUR le 12 juin 2026.";
const receipt =
  "Le paiement du solde Horizon de 3 000 EUR est daté du 15 juin 2026.";
test("Contrôler les citations, préparer la réplique et confronter deux preuves", async ({
  page,
}) => {
  test.setTimeout(80000);
  const sent: unknown[] = [];
  await page.route("**/citation-lookup", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        text:
          sent.length === 1
            ? "Décision fictive 22-12.345 · JURITEXT000000000001"
            : JSON.stringify({
                number: "22-12.345",
                text: quotation,
                zones: { moyens: [{ start: 0, end: quotation.length }] },
              }),
      },
    });
  });
  const quotation = "Le passage est ici purement fictif.";
  const reference =
    "Mme Confidentielle invoque Cass., n° 22-12.345 « " +
    quotation +
    " ».\nLEGIARTI000000000002 « Deuxième paragraphe conservé. »";
  await dossier(page, "Réplique et chronologie", [
    ["Conclusions.md", claim + "\n" + reference],
    ["Reçu.md", receipt],
    ["Décision.md", "Cass. 22-12.345\nRéponse de la Cour\n" + quotation],
  ]);
  await openMatterSection(page, "citations");
  const audit = page.getByRole("region", { name: "Références juridiques" });
  await audit
    .getByLabel("Écrit à contrôler")
    .selectOption({ label: "Conclusions.md" });
  await audit.getByRole("button", { name: "Contrôler localement" }).click();
  const judicial = audit.getByRole("article").filter({ hasText: "22-12.345" });
  await judicial
    .getByLabel("Confronter à une pièce")
    .selectOption({ label: "Décision.md" });
  await expect(judicial).toContainText("Concordance textuelle");
  await expect(judicial).toContainText("Réponse de la Cour · titre repéré");
  if (process.env.PERITUMIA_TEST_LEGI === "1")
    await expect(
      audit.getByRole("article").filter({ hasText: "LEGIARTI000000000002" }),
    ).toContainText("Concordance textuelle");
  expect(sent).toHaveLength(0);
  await judicial.getByRole("button", { name: /via Openlegi/ }).click();
  await expect(judicial).toContainText("résultats");
  expect(sent).toEqual([
    { query: "22-12.345", kind: "judicial", consent: true },
  ]);
  await judicial
    .getByRole("button", { name: /Consulter JURITEXT000000000001/ })
    .click();
  await expect(judicial).toContainText("Moyens des parties · zone fournie");
  expect(sent[1]).toEqual({
    query: "JURITEXT000000000001",
    kind: "judicial",
    consent: true,
  });

  await openMatterSection(page, "conclusions");
  const board = page.getByRole("region", {
    name: "Réponse aux conclusions adverses",
  });
  await board
    .getByRole("button", { name: "Nouveau jeu de conclusions" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Intitulé du jeu").fill("Premier jeu");
  await dialog
    .getByLabel("Pièce contenant les conclusions")
    .selectOption({ label: "Conclusions.md" });
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await board
    .getByRole("button", { name: "Préremplir les points adverses" })
    .click();
  await expect(board).toContainText("Montants différents");
  await board.getByRole("button", { name: /Insérer une trame/ }).click();
  await board.getByRole("button", { name: "Valider le point" }).click();
  await expect(board.getByRole("table")).toContainText(receipt);
  const reply = page.waitForEvent("download");
  await board
    .getByRole("button", { name: /Exporter le projet de réponse/ })
    .click();
  const word = await mammoth.extractRawText({
    path: await (await reply).path(),
  });
  expect(word.value).toContain(receipt);
  expect(word.value).toContain(claim);

  await openMatterSection(page, "suivi");
  const book = page.getByRole("region", { name: "Suivi du dossier" });
  await book.getByRole("button", { name: "Repérer les événements" }).click();
  await book
    .locator(".matter-note")
    .filter({ hasText: claim })
    .getByRole("button", { name: "Examiner ce fait" })
    .click();
  await dialog.getByLabel("Personnes ou organisations").fill("Horizon");
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await book
    .getByRole("button", { name: "Masquer les événements proposés" })
    .click();
  await book
    .getByLabel("Ajouter une preuve")
    .selectOption({ label: "N° 2 · Reçu.md" });
  await dialog.getByLabel("Texte du passage").evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await dialog
    .getByRole("button", { name: "Relier le passage sélectionné" })
    .click();
  const edit = page.getByRole("dialog", { name: "Fait de la chronologie" });
  await edit.getByLabel("Lien avec le fait").selectOption("Contredit");
  await edit.getByRole("button", { name: "Enregistrer" }).click();
  await expect(book).toContainText("Preuve contraire signalée");
  await expect(book).toContainText("Dates différentes");
  await expect(book).toContainText("Montants différents");
  await book.getByLabel("Confrontation").selectOption("warnings");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const chronology = page.waitForEvent("download");
  await book
    .getByRole("button", { name: /Exporter la chronologie affichée/ })
    .click();
  const summary = await mammoth.extractRawText({
    path: await (await chronology).path(),
  });
  expect(summary.value).toContain(receipt);
  expect(summary.value).toContain("Contredit");
});
test("Tamponner une copie PDF depuis le bordereau et vérifier son aperçu", async ({
  page,
}) => {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Justificatif fictif de paiement et de livraison", {
    x: 45,
    y: 420,
    size: 12,
  });
  const buffer = Buffer.from(await pdf.save());
  pdf.setTitle("Document à exclure");
  const excluded = Buffer.from(await pdf.save());
  await dossier(page, "Pièce numérotée", [
    ["Preuve.pdf", buffer],
    ["Exclure.pdf", excluded],
  ]);
  await openMatterSection(page, "pieces");
  await page.getByRole("button", { name: "Tamponner les pièces PDF" }).click();
  const modal = page.getByRole("dialog", { name: "Tamponner les pièces PDF" });
  await modal
    .getByLabel("Rattacher le PDF original de la pièce n° 2")
    .setInputFiles({
      name: "Exclure.pdf",
      mimeType: "application/pdf",
      buffer: excluded,
    });
  const omitted = modal.getByRole("checkbox", { name: /Exclure.pdf/ });
  await expect(omitted).toBeChecked();
  await omitted.uncheck();
  await modal
    .getByLabel("Rattacher le PDF original")
    .setInputFiles({ name: "Preuve.pdf", mimeType: "application/pdf", buffer });
  await modal.getByLabel("Mention facultative").fill("Cabinet fictif");
  await expect(omitted).not.toBeChecked();
  await modal.getByRole("button", { name: "Voir le tampon" }).click();
  await expect(
    modal.getByAltText("Aperçu de la page 1 après tamponnage"),
  ).toBeVisible({ timeout: 20000 });
  const archive = page.waitForEvent("download");
  await modal.getByRole("button", { name: /Télécharger le ZIP/ }).click();
  const zip = await JSZip.loadAsync(
    await readFile(await (await archive).path()),
  );
  expect(zip.file("Bordereau.docx")).toBeTruthy();
  expect(zip.file("Piece-2.pdf")).toBeNull();
  const stamped = await zip.file("Piece-1.pdf")!.async("nodebuffer");
  expect(stamped.equals(buffer)).toBe(false);
  expect((await PDFDocument.load(stamped)).getPageCount()).toBe(1);
});
