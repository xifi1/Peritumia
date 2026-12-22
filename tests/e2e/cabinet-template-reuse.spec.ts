import { readFile } from "node:fs/promises";
import { DOMParser } from "@xmldom/xmldom";
import { Document, Footer, Header, Packer, Paragraph, TextRun } from "docx";
import JSZip from "jszip";
import { cabinetTest as test, expect } from "./fixtures";

// Euro-Office may split a paragraph into different runs when saving it.
// Compare the exact characters across runs, including headers and footers.
async function paragraphs(archive: JSZip, part: RegExp) {
  const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const result: string[] = [];
  for (const file of archive.file(part)) {
    const xml = await file.async("string");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    for (const p of Array.from(doc.getElementsByTagNameNS(ns, "p"))) {
      const text = Array.from(
        p.getElementsByTagNameNS(ns, "t"),
        (node) => node.textContent,
      ).join("");
      if (text) result.push(text);
    }
  }
  return result;
}

test("Réutiliser le même modèle Word dans deux dossiers sans mélanger les champs du corps, de l’en-tête et du pied de page", async ({
  page,
}) => {
  test.skip(
    process.env.CLAUSE_OFFICE_TEST !== "1",
    "Euro-Office de test requis.",
  );
  test.setTimeout(240000);
  const cases = [
    {
      title: "Lettre Érable",
      client: 'Atelier "Érable" & Fils',
      ref: "A-52 · 75 $ < 90 $",
    },
    { title: "Lettre Orme", client: "L’Orme « Bleu »", ref: "B-47 · $& et $1" },
  ];
  const source = await Packer.toBuffer(
    new Document({
      sections: [
        {
          headers: {
            default: new Header({
              children: [new Paragraph("Courrier pour {{Destinataire}}")],
            }),
          },
          footers: {
            default: new Footer({
              children: [new Paragraph("Suivi {{Référence}}")],
            }),
          },
          children: [
            new Paragraph({
              children: [
                new TextRun("À {{Desti"),
                new TextRun({ text: "nataire}}", bold: true }),
              ],
            }),
            new Paragraph("Notre référence {{Référence}}"),
          ],
        },
      ],
    }),
  );
  const dossiers = [];
  for (const { title, client, ref } of cases) {
    const response = await page.request.post("/api/matters", {
      headers: { "x-peritumia-client": "local" },
      data: { title, client, area: "Civil", visibility: "team" },
    });
    expect(response.ok(), await response.text()).toBe(true);
    dossiers.push({
      title,
      client,
      ref,
      id: (await response.json()).id as string,
    });
  }

  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const form = page.getByRole("dialog");
  const titleField = page.getByLabel("Titre du document");
  const matterField = page.getByLabel("Dossier du document");
  const library = button("Modèles juridiques");
  const connected = page.getByText("Euro-Office connecté", { exact: true });
  await page.goto("/app");
  await library.click();
  await button("Créer un modèle").click();
  const upload = form.getByLabel("Importer un fichier Word");
  await expect(upload).toBeEnabled();
  await upload.setInputFiles({
    name: "Courrier de suivi.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: source,
  });
  await expect(form.getByLabel("Nom du modèle")).toHaveValue(
    "Courrier de suivi",
  );
  await button("Publier la version 1").click();
  await expect(form).toHaveCount(0);

  for (const dossier of dossiers) {
    await page
      .getByRole("button", { name: /Cabinet · v1 .*Courrier de suivi/ })
      .click();
    await form.getByLabel("Dossier de travail").selectOption(dossier.id);
    const recipient = form.getByLabel("Destinataire");
    const reference = form.getByLabel("Référence");
    await expect(recipient).toHaveValue("");
    await expect(reference).toHaveValue("");
    await recipient.fill(dossier.client);
    await reference.fill(dossier.ref);
    await button("Créer une trame Word").click();
    await expect(titleField).toHaveValue("Courrier de suivi — trame");
    await expect(matterField).toHaveValue(dossier.id);
    await expect(connected).toBeVisible({ timeout: 90000 });
    await titleField.fill(dossier.title);
    await button("Enregistrer").click();
    await expect(
      page.getByText("Document enregistré", { exact: true }),
    ).toBeVisible({ timeout: 60000 });
    await library.click();
  }

  // Reopen both saved copies after the second merge, without the editor's live state.
  await page.reload();
  for (const dossier of dossiers) {
    await button("Mes documents").click();
    await button("Ouvrir " + dossier.title).click();
    await expect(titleField).toHaveValue(dossier.title);
    await expect(matterField).toHaveValue(dossier.id);
    await expect(connected).toBeVisible({ timeout: 90000 });
    const download = page.waitForEvent("download");
    await button("Exporter en Word").click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(dossier.title + ".docx");
    const archive = await JSZip.loadAsync(await readFile((await file.path())!));
    expect(await paragraphs(archive, /^word\/document\.xml$/)).toEqual([
      "À " + dossier.client,
      "Notre référence " + dossier.ref,
    ]);
    expect(await paragraphs(archive, /^word\/header\d+\.xml$/)).toEqual([
      "Courrier pour " + dossier.client,
    ]);
    expect(await paragraphs(archive, /^word\/footer\d+\.xml$/)).toEqual([
      "Suivi " + dossier.ref,
    ]);
  }
});
