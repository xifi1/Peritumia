import { openMatterSection } from "./matter-navigation";
import { test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
import { Document, Packer, Paragraph } from "docx";
import JSZip from "jszip";
import mammoth from "mammoth";
const headers = { "x-peritumia-client": "local" };
test("Rattacher un original, remettre en main propre et préparer les copies Télérecours", async ({
  page,
  context,
}) => {
  const request = context.request;
  const matter = await request.post("/api/matters", {
    headers,
    data: {
      title: "Recours de l’association",
      client: "Association du Parc",
      area: "Public",
    },
  });
  expect(matter.ok()).toBe(true);
  const mid = (await matter.json()).id;
  const doc = await Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph(
              "Délibération de l’association du Parc. Document fictif.",
            ),
          ],
        },
      ],
    }),
  );
  const file = {
    name: "Délibération.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: doc,
  };
  const upload = await request.post("/api/import", {
    headers,
    multipart: { file, matterId: mid },
  });
  expect(upload.ok(), await upload.text()).toBe(true);
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Recours de l’association/ }).click();
  await openMatterSection(page, "remises");
  const region = page.getByRole("region", { name: "Remises et dépôts" });
  await region.getByRole("button", { name: "Préparer la remise" }).click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Nom du destinataire").fill("Me Perrin");
  await modal.getByLabel("Qualité du destinataire").selectOption("successor");
  await modal.getByLabel("Date de remise").fill("2026-03-05");
  await modal
    .getByLabel(/Rattacher l’original de/)
    .setInputFiles({ ...file, buffer: Buffer.from("incorrect") });
  await expect(modal.getByRole("alert")).toContainText("empreinte");
  await modal.getByLabel(/Rattacher l’original de/).setInputFiles(file);
  const review = page.waitForEvent("download");
  await modal
    .getByRole("button", { name: "Vérifier le fichier Délibération.docx" })
    .click();
  expect(await readFile((await (await review).path())!)).toEqual(doc);
  const selected = modal.getByRole("checkbox", { name: /Délibération/ });
  await selected.check();
  await modal.getByLabel(/Originaux papier remis/).fill("Lettre manuscrite");
  const ready = page.waitForEvent("download");
  await modal
    .getByRole("button", { name: "Enregistrer la remise et télécharger" })
    .click();
  const handover = await JSZip.loadAsync(
    await readFile((await (await ready).path())!),
  );
  expect(
    await handover.file("Fichiers/001 Délibération.docx")!.async("nodebuffer"),
  ).toEqual(doc);
  expect(
    (
      await mammoth.extractRawText({
        buffer: await handover.file("Inventaire.docx")!.async("nodebuffer"),
      })
    ).value,
  ).toContain("Lettre manuscrite");
  await region.locator("summary").filter({ hasText: "Me Perrin" }).click();
  await region.getByRole("button", { name: "Rattacher un accusé" }).click();
  await modal.getByLabel("Date de réception").fill("2026-03-06");
  const receipt = {
    name: "reçu.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Reçu par Me Perrin."),
  };
  await modal.getByLabel("Fichier de l’accusé").setInputFiles(receipt);
  await modal.getByRole("button", { name: "Enregistrer l’accusé" }).click();
  const acknowledgement = page.waitForEvent("download");
  await region.getByRole("button", { name: "Accusé du 06/03/2026" }).click();
  expect(await readFile((await (await acknowledgement).path())!)).toEqual(
    receipt.buffer,
  );
  await region
    .getByRole("button", { name: "Préparer un dépôt Télérecours" })
    .click();
  await modal.getByRole("checkbox", { name: /Délibération/ }).check();
  await modal
    .getByLabel("Intitulé pour le dépôt")
    .fill("Délibération du bureau");
  await expect(
    modal.getByText("001 Deliberation du bureau.docx", { exact: true }),
  ).toBeVisible();
  const deposit = page.waitForEvent("download");
  await modal
    .getByRole("button", { name: "Télécharger le lot Télérecours" })
    .click();
  const batch = await JSZip.loadAsync(
    await readFile((await (await deposit).path())!),
  );
  expect(
    await batch
      .file("Fichiers/001 Deliberation du bureau.docx")!
      .async("nodebuffer"),
  ).toEqual(doc);
  expect(
    (
      await mammoth.extractRawText({
        buffer: await batch.file("Inventaire.docx")!.async("nodebuffer"),
      })
    ).value,
  ).toContain("001 Deliberation du bureau.docx");
});
