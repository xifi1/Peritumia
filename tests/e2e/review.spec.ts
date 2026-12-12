import { openMatterSection } from "./matter-navigation";
import { test, expect } from "./fixtures";
import PDFDocument from "pdfkit";
import mammoth from "mammoth";
import { readFile } from "node:fs/promises";
const headers = { "x-peritumia-client": "local" };

test("Dossier : recherche des travaux, versions Word, restauration et citations aux pages", async ({
  page,
  request,
}) => {
  test.setTimeout(120000);
  const matter = await (
    await request.post("/api/matters", {
      headers,
      data: {
        title: `Relecture ${Date.now()}`,
        client: "Client test",
        area: "Droit civil",
        visibility: "private",
      },
    })
  ).json();
  let draft: any;
  try {
    draft = await (
      await request.post("/api/drafts", {
        headers,
        data: {
          title: "Acte version initiale",
          matterId: matter.id,
          html: "<h1>Version initiale</h1><p>Première rédaction à conserver.</p>",
        },
      })
    ).json();
    const updated = await (
      await request.post("/api/drafts", {
        headers,
        data: {
          id: draft.id,
          title: "Acte version révisée",
          matterId: matter.id,
          html: "<h1>Version révisée</h1><p>Deuxième rédaction.</p>",
        },
      })
    ).json();
    const pdf = await new Promise<Buffer>((resolve) => {
      const doc = new PDFDocument();
      const chunks: Buffer[] = [];
      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.text(
        "Premiere page : les faits figurent dans cette piece de demonstration.",
      );
      doc
        .addPage()
        .text(
          "Deuxieme page : la clause citee se trouve precisement sur cette page du document.",
        );
      doc.end();
    });
    const piece = await (
      await request.post("/api/import", {
        headers,
        multipart: {
          matterId: matter.id,
          temporary: "false",
          file: {
            name: `piece-${matter.id}.pdf`,
            mimeType: "application/pdf",
            buffer: pdf,
          },
        },
      })
    ).json();
    expect(piece.pages).toHaveLength(2);
    const c = {
      id: crypto.randomUUID(),
      title: "Analyse des obligations du client",
      task: "Recherche juridique",
      matterId: matter.id,
      pieceIds: [piece.id],
      updatedAt: new Date().toISOString(),
      messages: [
        { role: "user", content: "Analyser la pièce jointe." },
        {
          role: "assistant",
          content: `Le passage à vérifier se trouve ici : [${piece.name}, p. 2].`,
          pieceReferences: [{ id: piece.id, name: piece.name, pages: [1, 2] }],
        },
      ],
    };
    await page.route("**/api/state", async (route) => {
      const response = await route.fetch();
      const state = await response.json();
      state.conversations.push(c);
      await route.fulfill({ response, json: state });
    });
    await page.goto("/app");
    const openMatter = async () => {
      await page
        .getByRole("button", { name: "Mes dossiers", exact: true })
        .click();
      await page
        .getByRole("button", { name: new RegExp(matter.title) })
        .click();
      await openMatterSection(page, "travaux");
      await expect(
        page.getByRole("heading", { name: "Travaux du dossier" }),
      ).toBeVisible();
    };
    await openMatter();
    await page
      .getByLabel("Rechercher dans les travaux du dossier")
      .fill("obligations");
    await expect(page.locator(".matter-work-row")).toHaveCount(1);
    await page.getByLabel("Rechercher dans les travaux du dossier").fill("");
    await page.getByRole("button", { name: "Documents", exact: true }).click();
    await expect(page.locator(".matter-work-row")).toHaveCount(1);
    await page.locator(".matter-work-row").click();
    await expect(
      page.getByText("Euro-Office connecté", { exact: true }),
    ).toBeVisible({ timeout: 90000 });
    await page
      .getByRole("button", { name: "Historique du document", exact: true })
      .click();
    let history = page.getByRole("dialog", { name: "Historique du document" });
    await history.getByRole("button", { name: /^Version 1 / }).click();
    await expect(history.locator(".version-preview")).toContainText(
      "Première rédaction à conserver.",
    );
    const download = page.waitForEvent("download");
    await history
      .getByRole("button", { name: "Télécharger cette version" })
      .click();
    const buffer = await readFile((await (await download).path())!);
    expect((await mammoth.extractRawText({ buffer })).value).toContain(
      "Première rédaction à conserver.",
    );
    await history
      .getByRole("button", { name: "Restaurer cette version" })
      .click();
    await history
      .getByRole("button", { name: "Confirmer la restauration" })
      .click();
    await expect(history).toHaveCount(0);
    await expect(page.getByLabel("Titre du document")).toHaveValue(draft.title);
    await expect(
      page.getByText("Euro-Office connecté", { exact: true }),
    ).toBeVisible();
    const versions = await (
      await request.get(`/api/office/drafts/${draft.id}/versions`, { headers })
    ).json();
    expect(versions).toHaveLength(3);
    expect(versions[0].restoredFrom).toBe(versions[2].id);
    const state = await (await request.get("/api/state", { headers })).json();
    expect(state.drafts.find((d: any) => d.id === draft.id).matterId).toBe(
      matter.id,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .getByRole("button", { name: "Historique du document", exact: true })
      .click();
    history = page.getByRole("dialog", { name: "Historique du document" });
    await expect(
      history.getByRole("button", { name: /^Version 3 / }),
    ).toBeVisible();
    expect(
      await history.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
    await page.screenshot({ path: "test-results/history-mobile.png" });
    await history.getByRole("button", { name: "Fermer", exact: true }).click();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await openMatter();
    await page
      .getByRole("button", { name: "Analyses et recherches", exact: true })
      .click();
    await page.locator(".matter-work-row").click();
    await page
      .getByRole("button", { name: `[${piece.name}, p. 2]`, exact: true })
      .click();
    const viewer = page.getByRole("dialog", { name: piece.name });
    await expect(viewer.getByLabel("Page ou bloc de la pièce")).toHaveValue(
      "2",
    );
    await expect(viewer.locator("pre")).toContainText("Deuxieme page");
    await viewer.getByRole("button", { name: "Page précédente" }).click();
    await expect(viewer.locator("pre")).toContainText("Premiere page");
    await viewer.getByRole("button", { name: "Fermer", exact: true }).click();
    await request.delete(`/api/pieces/${piece.id}`, { headers });
    await page.reload();
    await openMatter();
    await page
      .getByRole("button", { name: "Analyses et recherches", exact: true })
      .click();
    await page.locator(".matter-work-row").click();
    await expect(page.locator(".piece-citation")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  } finally {
    await request.delete(`/api/matters/${matter.id}`, { headers });
    if (draft)
      expect(
        (
          await request.get(`/api/office/drafts/${draft.id}/versions`, {
            headers,
          })
        ).status(),
      ).toBe(404);
  }
});
