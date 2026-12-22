import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { randomUUID } from "node:crypto";
import { openMatterSection } from "./matter-navigation";
import { cabinetTest as test, expect } from "./fixtures";

test("Chronologie de l’assistant dans Euro-Office et exports DOCX et PDF", async ({
  page,
  request,
}, info) => {
  test.skip(
    process.env.CLAUSE_OFFICE_TEST !== "1",
    "Euro-Office de test requis.",
  );
  test.setTimeout(150000);
  const title = "Chronologie des livraisons fictives";
  const headers = { "x-peritumia-client": "local" };
  const files = ["01-commande.docx", "02-avis-scan.pdf", "03-avis-mixte.pdf"];
  const refs = files.map((name) => ({
    id: randomUUID(),
    name,
    pages: [1],
  }));
  const content = [
    "| Date | Fait | Source |",
    "|---|---|---|",
    "| 3 novembre 2026 | Commande de 8 étagères pour 12 000 €. | [**01-commande.docx**, bloc 1] |",
    "| 3 novembre 2026 | Acompte de 3 600 € exigible. Le bon ne vaut pas quittance et ne contient aucune preuve de versement. | [01-commande.docx, bloc 1] |",
    "| 1er décembre 2026 | Livraison prévue. Aucune preuve de livraison effective. | [01-commande.docx, bloc 1] |",
    "| 3 décembre 2026 | Le camion a quitté le dépôt. | [02-avis-scan.pdf, p. 1] |",
    "| 4 décembre 2026 | Avis du transporteur MISTRAL 7429. | [02-avis-scan.pdf, p. 1] |",
    "| 9 décembre 2026 | Livraison reportée. Aucun reçu de livraison signé. | [02-avis-scan.pdf, p. 1] |",
    "",
    "- [03-avis-mixte.pdf, p. 1] Extrait très incomplet.",
    "- À vérifier [03-avis-mixte.pdf, p. 9].",
  ].join("\n");
  const created = await request.post("/api/matters", {
    headers,
    data: { title, client: "Fictif", area: "Civil" },
  });
  expect(created.ok()).toBeTruthy();
  const { id: matterId } = await created.json();
  const updatedAt = new Date().toISOString();
  const conversation = {
    id: randomUUID(),
    title: "Échange de recette",
    task: "Synthèse de dossier",
    matterId,
    updatedAt,
    pieceIds: refs.map((r) => r.id),
    messages: [
      { role: "user", content: "Produis la chronologie." },
      { role: "assistant", content, pieceReferences: refs },
    ],
  };
  // Only the saved conversation and its sources are fictitious. Exercise the
  // actual chat renderer, confirmation dialog, draft creation and Office server.
  await page.route("**/api/state", async (route) => {
    const response = await route.fetch();
    const snapshot = await response.json();
    snapshot.conversations.push(conversation);
    snapshot.pieces.push(
      ...refs.map(({ id, name }, index) => ({
        id,
        name,
        number: index + 1,
        matterId,
        createdAt: updatedAt,
        pages: [{ number: 1, text: "Livraison fictive." }],
      })),
    );
    await route.fulfill({ response, json: snapshot });
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "travaux");
  await page
    .getByRole("group", { name: "Travaux", exact: true })
    .getByRole("button", { name: /Échange de recette/ })
    .click();
  await expect(page.locator(".message.assistant tr")).toHaveCount(7);
  const warning = page.waitForEvent("dialog");
  const opening = page
    .getByRole("button", { name: "Ouvrir dans l’éditeur", exact: true })
    .click();
  const popup = await warning;
  const notice = popup.message();
  await popup.accept();
  await opening;
  expect(notice).toContain("[03-avis-mixte.pdf, p. 9]");
  expect(notice).not.toContain("01-commande.docx");
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({ timeout: 60000 });
  async function download(format: "Word" | "PDF") {
    const pending = page.waitForEvent("download", { timeout: 35000 });
    await page
      .getByRole("button", { name: "Exporter en " + format, exact: true })
      .click();
    const file = await pending;
    const dest = info.outputPath(
      format === "Word" ? "chronologie.docx" : "chronologie.pdf",
    );
    await file.saveAs(dest);
    return readFile(dest);
  }
  function verify(text: string) {
    const value = text.replace(/\s+/gu, "");
    expect(value).not.toContain("|");
    for (const word of [
      ...files,
      "Extrait très incomplet",
      "référence indisponible",
      "MISTRAL 7429",
      "Aucun reçu",
      "étagères",
      "quitté le dépôt",
    ])
      expect(value).toContain(word.replace(/\s+/gu, ""));
  }
  const doc = await JSZip.loadAsync(await download("Word"));
  const xml = await doc.file("word/document.xml")!.async("string");
  expect(xml.match(/<w:tbl[ >]/g)).toHaveLength(1);
  expect(xml.match(/<w:tr[ >]/g)).toHaveLength(7);
  expect(xml.match(/<w:tc[ >]/g)).toHaveLength(21);
  verify(xml.replace(/<[^>]+>/g, ""));
  const pdf = getDocument({
    data: new Uint8Array(await download("PDF")),
    useSystemFonts: true,
  });
  try {
    const file = await pdf.promise;
    let text = "";
    for (let i = 1; i <= file.numPages; i++) {
      const p = await file.getPage(i);
      const items = (await p.getTextContent()).items;
      text += items.map((e) => ("str" in e ? e.str : "")).join("");
      if (i === 1) {
        const headers = ["Date", "Fait", "Source"].map((key) =>
          items.find((e) => "str" in e && e.str.trim() === key),
        );
        const x = headers.map((e) =>
          e && "transform" in e ? e.transform[4] : Number.NaN,
        );
        expect(x[1]).toBeGreaterThan(x[0]);
        expect(x[2]).toBeGreaterThan(x[1]);
      }
    }
    verify(text);
  } finally {
    await pdf.destroy();
  }
});
