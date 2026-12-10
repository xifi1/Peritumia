import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Document, Footer, Header, Packer, Paragraph } from "docx";
import mammoth from "mammoth";
import JSZip from "jszip";
import { test, expect } from "./fixtures";
const headers = { "x-peritumia-client": "local" };

test("Un point d’étape sur papier à en-tête réclame seulement les deux justificatifs manquants et préserve la passation interne", async ({
  page,
  context,
}, testInfo) => {
  const request = context.request;
  await request.post("/api/account/teams", {
    headers,
    data: { name: "Cabinet des Aulnes" },
  });
  await request.post("/api/account/onboarding", {
    headers,
    data: { step: 0, status: "deferred" },
  });
  const matter = await (
    await request.post("/api/matters", {
      headers,
      data: {
        title: "Dossier de collecte",
        client: "Client fictif",
        area: "Civil",
        visibility: "team",
      },
    })
  ).json();
  const file = await Packer.toBuffer(
    new Document({
      sections: [
        {
          headers: {
            default: new Header({
              children: [new Paragraph("CABINET DES AULNES")],
            }),
          },
          footers: {
            default: new Footer({
              children: [new Paragraph("12 rue de l'Étude")],
            }),
          },
          children: [new Paragraph("Instructions privées du modèle")],
        },
      ],
    }),
  );
  const names = [
    "Contrat signé",
    "Facture",
    "Courrier",
    "Relevé de compte",
    "Preuve de livraison",
  ];
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Créer un modèle", exact: true })
    .click();
  const modal = page.getByRole("dialog");
  await modal
    .getByLabel("Importer un fichier Word")
    .setInputFiles({
      name: "Correspondance.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: file,
    });
  await expect(modal.getByLabel("Nom du modèle")).toHaveValue("Correspondance");
  await modal.getByLabel("Pièces attendues du modèle").fill(names.join("\n"));
  await modal.getByRole("button", { name: "Publier la version 1" }).click();
  await expect(modal).toHaveCount(0);
  for (const [kind, text] of [
    ["fact", "Audience tenue"],
    ["fact", "Fait à garder en interne"],
    ["check", "Stratégie confidentielle"],
  ]) {
    const content =
      kind === "fact"
        ? { kind, text, status: "Établi", date: "2026-03-05", source: null }
        : {
            kind,
            text,
            category: "Question ouverte",
            resolved: false,
            source: null,
          };
    const posted = await request.post(`/api/matters/${matter.id}/notes`, {
      headers,
      data: { id: randomUUID(), expected: 0, content },
    });
    expect(posted.ok()).toBe(true);
  }
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Dossier de collecte/ }).click();
  const section = page.getByRole("region", { name: "Suivi client" });
  await section
    .getByRole("button", { name: "Reprendre la liste d’un modèle" })
    .click();
  await modal
    .getByRole("button", { name: "Ajouter les pièces au suivi" })
    .click();
  await expect(section.getByText("0 sur 5 reçues")).toBeVisible();
  for (const [i, n] of names.slice(0, 3).entries()) {
    await section
      .getByRole("button", { name: "Marquer reçu " + n, exact: true })
      .click();
    await expect(section.getByText(`${i + 1} sur 5 reçues`)).toBeVisible();
  }
  await section
    .getByRole("button", { name: "Préparer un point d’étape client" })
    .click();
  await modal.getByRole("checkbox", { name: /Audience tenue/ }).check();
  await expect(modal.getByText("Stratégie confidentielle")).toHaveCount(0);
  await modal
    .getByLabel("Prochaine étape confirmée")
    .fill("Échange prévu jeudi");
  await modal.getByRole("button", { name: "Relire le courrier" }).click();
  const preview = modal.getByLabel("Courrier à relire");
  await expect(preview).toHaveValue(
    /Audience tenue[\s\S]*Échange prévu jeudi[\s\S]*Relevé de compte[\s\S]*Preuve de livraison/,
  );
  const reviewed = await preview.inputValue();
  expect(reviewed).not.toMatch(
    /Stratégie|garder en interne|Contrat signé|Facture|• Courrier/,
  );
  await preview.fill(reviewed + "\nMe Aulnes");
  await modal
    .getByLabel("Papier à en-tête pour Word")
    .selectOption({ label: "Correspondance · v1" });
  const download = page.waitForEvent("download");
  await modal
    .getByRole("button", { name: "Télécharger le courrier Word" })
    .click();
  const path = testInfo.outputPath("point-etape.docx");
  await (await download).saveAs(path);
  const buffer = await readFile(path);
  const archive = await JSZip.loadAsync(buffer);
  expect(
    await archive.file(/client-header.*\.xml$/)[0].async("string"),
  ).toContain("CABINET DES AULNES");
  const text = (await mammoth.extractRawText({ buffer })).value;
  expect(text).toContain("Me Aulnes");
  expect(text).toContain("Relevé de compte");
  expect(text).not.toMatch(
    /Stratégie|garder en interne|Instructions privées|Contrat signé/,
  );
  await modal.getByRole("button", { name: "Fermer", exact: true }).click();
  await section.getByRole("button", { name: "Préparer une relance" }).click();
  await modal.getByLabel("Destinataire du courrier").fill("Madame Martin");
  await modal.getByRole("button", { name: "Relire le courrier" }).click();
  await expect(modal.getByLabel("Courrier à relire")).toHaveValue(
    /Madame Martin[\s\S]*Relevé de compte[\s\S]*Preuve de livraison/,
  );
});
