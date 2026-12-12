import { openMatterSection } from "./matter-navigation";
import { cabinetTest as test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
import PDFKit from "pdfkit";
import JSZip from "jszip";

test("Masquer des mentions, relire la copie et la remettre au destinataire choisi", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  const request = context.request,
    headers = { "x-peritumia-client": "local" };
  const doc = new PDFKit({ size: [400, 400] });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve) => {
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
  });
  doc.text(
    "Une mention confidentielle a masquer sur la copie du client.",
    40,
    40,
  );
  doc.end();
  const file = {
    name: "Facture.pdf",
    mimeType: "application/pdf",
    buffer: await done,
  };
  const created = await request.post("/api/matters", {
    headers,
    data: {
      title: "Remise de copies expurgées",
      client: "Mme Martin",
      area: "Civil",
    },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const mid = (await created.json()).id;
  const upload = await request.post("/api/import", {
    headers,
    multipart: { file, matterId: mid },
  });
  expect(upload.ok(), await upload.text()).toBe(true);
  const piece = await upload.json();
  const original = await request.post(
    "/api/matters/" + mid + "/delivery/pieces/" + piece.id + "/original",
    { headers, multipart: { file } },
  );
  expect(original.ok(), await original.text()).toBe(true);

  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page
    .getByRole("button", { name: /Remise de copies expurgées/ })
    .click();
  await openMatterSection(page, "remises");
  const region = page.getByRole("region", { name: "Remises et dépôts" });
  await region.getByRole("button", { name: "Préparer la remise" }).click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Nom du destinataire").fill("Mme Martin");
  await modal
    .getByRole("button", { name: "Préparer une copie expurgée" })
    .click();
  await expect(
    modal.getByRole("img", { name: "Aperçu de la page 1" }),
  ).toBeVisible();
  const box = await modal.locator(".redaction-page").boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box!.x + 1, box!.y + 1);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width - 1, box!.y + box!.height / 2, {
    steps: 4,
  });
  await page.mouse.up();
  await expect(
    modal.getByText("1 zone à masquer", { exact: true }),
  ).toBeVisible();
  await modal.getByRole("button", { name: "Générer le PDF à relire" }).click();
  const review = page.waitForEvent("download");
  await modal
    .getByRole("link", { name: "Télécharger le PDF pour relecture" })
    .click();
  const checked = await readFile((await (await review).path())!);
  await modal
    .getByRole("button", { name: "Utiliser cette copie relue" })
    .click();
  await expect(
    modal.getByText("Copie expurgée sélectionnée pour Mme Martin."),
  ).toBeVisible();
  await modal.getByLabel("Nom du destinataire").fill("Me Bernard");
  const save = modal.getByRole("button", {
    name: "Enregistrer la remise et télécharger",
  });
  await expect(save).toBeDisabled();
  await modal.getByLabel("Nom du destinataire").fill("Mme Martin");
  const result = page.waitForEvent("download");
  await save.click();
  const batch = await JSZip.loadAsync(
    await readFile((await (await result).path())!),
  );
  const copies = Object.values(batch.files).filter(
    (f) => !f.dir && f.name.startsWith("Fichiers/"),
  );
  expect(copies).toHaveLength(1);
  expect(copies[0].name).toContain("copie expurgée.pdf");
  expect(await copies[0].async("nodebuffer")).toEqual(checked);
  expect(checked).not.toEqual(file.buffer);
});
