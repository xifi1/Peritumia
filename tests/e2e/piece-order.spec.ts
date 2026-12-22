import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { cabinetTest as test, expect, seedModel } from "./fixtures";
import { mockCustomAI } from "../helpers/mock-custom-ai";
import type { Piece } from "../../src/types";

const headers = { "x-peritumia-client": "local" };

async function mixedPdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 400]);
  page.drawText("Suivi de la livraison fictive du 16 novembre.", {
    x: 30,
    y: 350,
    size: 14,
  });
  const scan = createCanvas(1000, 200);
  const ctx = scan.getContext("2d");
  ctx.font = "42px Arial";
  ctx.fillText("REFERENCE MISTRAL 7429", 30, 95);
  page.drawImage(await doc.embedPng(scan.toBuffer("image/png")), {
    x: 30,
    y: 170,
    width: 500,
    height: 100,
  });
  return Buffer.from(await doc.save());
}

for (const single of [false, true]) {
  test(`Conserver les numéros à la relecture · ${single ? "troisième pièce seule" : "sélection complète"}`, async ({
    page,
    context,
  }) => {
    const request = context.request;
    const mock = await mockCustomAI();
    let chats = 0;
    try {
      await page.route("**/api/chat", (route) => {
        chats++;
        return route.abort();
      });
      const key = await request.post("/api/keys", {
        headers,
        data: { provider: "ollama", baseUrl: mock.url },
      });
      expect(key.ok()).toBeTruthy();
      await seedModel(page, "ollama", "local-test-model");
      const title = single
        ? "Livraison de recette A"
        : "Livraison de recette B";
      const matter = await (
        await request.post("/api/matters", {
          headers,
          data: { title, client: "Fictif", area: "Civil" },
        })
      ).json();
      const pieces: Piece[] = [];
      for (const name of [
        "Contrat.md",
        "Facture.txt",
        "Transport.md",
        "Avis.pdf",
      ]) {
        const file = name.endsWith(".pdf")
          ? { name, mimeType: "application/pdf", buffer: await mixedPdf() }
          : {
              name,
              mimeType: "text/plain",
              buffer: Buffer.from(
                "Livraison fictive du 16 novembre. Document " + name,
              ),
            };
        const upload = await request.post("/api/import", {
          headers,
          multipart: { matterId: matter.id, file },
        });
        expect(upload.ok()).toBeTruthy();
        const piece = await upload.json();
        expect(piece).toMatchObject({ name, number: pieces.length + 1 });
        pieces.push(piece);
      }
      await page.goto("/app");
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await button("Mes dossiers").click();
      await page
        .getByRole("button", { name: new RegExp(title) })
        .first()
        .click();
      const question =
        "Prépare une synthèse factuelle à partir des seules pièces sélectionnées.";
      await page
        .getByLabel("Préparer une demande sur ce dossier")
        .fill(question);
      await page.getByTitle("Choisir les pièces de la demande").click();
      const choice = page.getByRole("dialog", { name: "Pièces de la demande" });
      for (const { name, number } of pieces)
        await expect(
          choice.getByRole("checkbox", {
            name: `N° ${number} · ${name}`,
            exact: true,
          }),
        ).toBeChecked();
      if (single) {
        await choice.getByRole("button", { name: "Tout retirer" }).click();
        await choice.getByRole("checkbox", { name: /Transport.md/ }).check();
      }
      await choice
        .getByRole("button", { name: "Appliquer la sélection" })
        .click();
      await button("Ouvrir l’assistant").click();
      await expect(page.getByLabel("Votre demande juridique")).toHaveValue(
        question,
      );
      await page
        .getByLabel("Mission juridique")
        .selectOption({ label: "Synthèse de dossier" });
      await button("Envoyer la demande").click();
      const dialog = page.getByRole("dialog", {
        name: "Relire avant l’envoi à l’IA",
      });
      const selected = single ? [pieces[2]] : pieces;
      const summaries = dialog
        .locator("summary")
        .filter({ hasText: /^Pièce n° / });
      await expect(summaries).toHaveCount(selected.length);
      for (const piece of selected) {
        const isPdf = piece.name.endsWith(".pdf");
        const unit = isPdf ? "page 1" : "bloc 1";
        const label = `Pièce n° ${piece.number} · ${piece.name} · ${unit}${isPdf ? " · image non lue" : ""}`;
        const section = dialog
          .locator("details")
          .filter({ has: page.locator("summary", { hasText: label }) });
        await expect(section.locator("summary")).toHaveText(label);
        await expect(section.locator("pre")).toContainText(
          `[Pièce : ${piece.name} — ${unit}]`,
        );
      }
      const warning = dialog
        .getByRole("alert")
        .filter({ hasText: "image non lue" });
      if (single) {
        await expect(warning).toHaveCount(0);
      } else {
        await expect(warning).toContainText("Pièce n° 4 · Avis.pdf · page 1");
        const mixed = dialog
          .locator("details")
          .filter({
            has: page.locator("summary", { hasText: "Avis.pdf · page 1" }),
          });
        await mixed.locator("summary").click();
        await mixed.getByRole("button", { name: "Retirer de l’envoi" }).click();
        await expect(warning).toHaveCount(0);
      }
      await dialog
        .getByRole("button", { name: "Revenir sans envoyer" })
        .click();
      await expect(dialog).toBeHidden();
      expect(chats).toBe(0);
      expect(mock.requests).toHaveLength(0);
    } finally {
      await mock.close();
    }
  });
}
