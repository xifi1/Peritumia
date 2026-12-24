import { expectDialogInset } from "./dialog-inset";
import { test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import mammoth from "mammoth";
import PDFDocument from "pdfkit";

const headers = { "x-peritumia-client": "local" };
test("Classer un ZIP e-Barreau, retrouver ses originaux et contrôler un export Word", async ({
  page,
  request,
}) => {
  const matter = await (
    await request.post("/api/matters", {
      headers,
      data: {
        title: "Conclusions pour Durand",
        client: "Client fictif",
        area: "Civil",
      },
    })
  ).json();
  const body = await new Promise<Buffer>((resolve) => {
    const pdf = new PDFDocument();
    const chunks: Buffer[] = [];
    pdf.on("data", (c) => chunks.push(c));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.text(
      "Message fictif : communication de deux documents pour le dossier.",
    );
    pdf.end();
  });
  const zip = new JSZip();
  zip
    .file("Corps du message.pdf", body)
    .file("Facture.txt", "Prestation du mois de mars.")
    .file("Réponse.txt", "Position de la partie adverse.");
  const upload = {
    name: "Communication.zip",
    mimeType: "application/zip",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  };
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Conclusions pour Durand/ }).click();
  await openMatterSection(page, "pieces");
  const file = page.getByLabel("Archive ZIP e-Barreau");
  await file.setInputFiles(upload);
  const classification = page.getByRole("dialog", {
    name: "Classer un message e-Barreau",
  });
  await classification
    .getByRole("button", { name: "Lire l’aperçu de Corps du message.pdf" })
    .click();
  await expect(classification.locator(".barreau-excerpt")).toContainText(
    "communication de deux documents",
  );
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 720 });
  await expectDialogInset(classification.locator(".barreau-files"));
  await expectDialogInset(classification.locator(".barreau-excerpt"));
  if (viewport) await page.setViewportSize(viewport);
  await classification
    .getByRole("checkbox", { name: "Réponse.txt", exact: true })
    .uncheck();
  await classification
    .getByRole("button", { name: "Classer le message", exact: true })
    .click();
  await expect(classification).toHaveCount(0);
  await page
    .getByRole("button", { name: "Message d’origine", exact: true })
    .click();
  const exchange = page.locator("details.barreau-message[open]");
  const downloaded = page.waitForEvent("download");
  await exchange
    .getByRole("button", { name: "Corps du message.pdf", exact: true })
    .click();
  expect(await readFile((await (await downloaded).path())!)).toEqual(body);
  await exchange.getByRole("button", { name: "Retirer ce message" }).click();
  const removal = page.getByRole("dialog", {
    name: "Retirer le message du dossier",
  });
  await expectDialogInset(removal.getByRole("paragraph"));
  await removal.getByRole("button", { name: "Annuler" }).click();

  await file.setInputFiles(upload);
  await expect(
    classification.getByRole("checkbox", { name: /Facture\.txt/ }),
  ).toBeDisabled();
  await classification
    .getByRole("button", { name: "Classer le message", exact: true })
    .click();
  await expect(classification).toHaveCount(0);
  await page.getByRole("button", { name: "Modifier la pièce n° 2" }).click();
  const edit = page.getByRole("dialog");
  await edit
    .getByRole("combobox", { name: "Bordereau", exact: true })
    .selectOption("adverse");
  await edit.getByLabel("Numéro sur le bordereau adverse").fill("7");
  await edit.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(edit).toHaveCount(0);
  const regDownload = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Exporter le bordereau Word" })
    .click();
  const project = page.getByRole("dialog", { name: "Projet de bordereau" });
  await expect(project.getByRole("checkbox")).toHaveCount(1);
  for (const box of await project.getByRole("checkbox").all())
    await box.check();
  await project.getByRole("button", { name: "Télécharger le projet" }).click();
  const register = await mammoth.extractRawText({
    buffer: await readFile((await (await regDownload).path())!),
  });
  expect(register.value).toContain("Pièce 1");
  expect(register.value).not.toContain("Facture.txt");
  expect(register.value).not.toContain("Réponse.txt");

  await request.post("/api/drafts", {
    headers,
    data: {
      title: "Conclusions du cabinet",
      matterId: matter.id,
      html: "<p>Voir pièce adverse n° 7.</p><p>Notre pièce n° 7 expose les faits.</p>",
    },
  });
  await page.reload();
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Historique de Conclusions du cabinet" })
    .click();
  await page.getByRole("button", { name: "Télécharger cette version" }).click();
  const review = page.getByRole("dialog", {
    name: "Vérifier les pièces citées",
  });
  await expect(review).toBeVisible();
  await expect(review.locator("details[open]")).toContainText(
    "Pièce du cabinet n° 7",
  );
  await expect(review.locator("details[open]")).toContainText(
    "Absente du bordereau",
  );
  await expect(review.locator("details:not([open])")).toContainText(
    "Réponse.txt",
  );
  await expect(review.locator("mark").first()).toHaveText(/pièce/i);
  const output = page.waitForEvent("download");
  await review
    .getByRole("button", { name: "Télécharger après relecture" })
    .click();
  expect((await output).suggestedFilename()).toBe("version-1.docx");
});
