import { cabinetTest as test, expect, type Page } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
const headers = { "x-peritumia-client": "local" };

async function openSavedAnswer(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer },
  pages: number[],
  content: string,
) {
  const req = page.request;
  const m = await req.post("/api/matters", {
    headers,
    data: { title: "Livraison de recette", client: "Fictif", area: "Civil" },
  });
  expect(m.ok()).toBe(true);
  const matter = await m.json();
  const f = await req.post("/api/import", {
    headers,
    multipart: { matterId: matter.id, file },
  });
  expect(f.ok()).toBe(true);
  const piece = await f.json();
  const id = randomUUID();
  await page.route("**/api/state", async (route) => {
    const response = await route.fetch();
    const snapshot = await response.json();
    snapshot.conversations.push({
      id,
      title: "Test de citation",
      matterId: matter.id,
      task: "Recherche juridique",
      pieceIds: [piece.id],
      updatedAt: piece.createdAt,
      messages: [
        { role: "user", content: "Quelle date ?" },
        {
          role: "assistant",
          content,
          pieceReferences: [{ id: piece.id, name: file.name, pages }],
        },
      ],
    });
    await route.fulfill({ response, json: snapshot });
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Livraison de recette/ }).click();
  await openMatterSection(page, "travaux");
  await page
    .getByRole("group", { name: "Travaux", exact: true })
    .getByRole("button", { name: /Test de citation/ })
    .click();
  return page.locator(".message.assistant .markdown");
}

test("Renvois aux pièces en gras, italique et code dans un échange conservé", async ({
  page,
}) => {
  const variants = [
    "Simple [Bon.md, p. 1]",
    "Code dans le nom [`Bon.md`, p. 1]",
    "Gras dans le nom [**Bon.md**, p. 1]",
    "Italique dans le nom [*Bon.md*, p. 1]",
    "Code intégral `[Bon.md, p. 1]`",
    "Page absente [Bon.md, p. 9]",
    "Nom absent [Autre.md, p. 1]",
    "Gras intégral **[Bon.md, p. 1]**",
  ];
  let chat = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/chat")) chat++;
  });
  const answer = await openSavedAnswer(
    page,
    {
      name: "Bon.md",
      mimeType: "text/markdown",
      buffer: Buffer.from("Livraison fictive du 16 novembre."),
    },
    [1],
    variants.join("\n\n"),
  );
  await expect(answer.locator("p")).toHaveCount(variants.length);
  const clickability = () =>
    answer
      .locator("p")
      .evaluateAll((rows) =>
        rows.map(
          (r) =>
            r
              .querySelector("button.piece-citation")
              ?.getAttribute("aria-disabled") ?? "absent",
        ),
      );
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    const result = await clickability();
    expect(result[0]).toBe("false");
    expect(result[4]).toBe("absent");
    expect(result.slice(5)).toEqual(["true", "true", "false"]);
    expect(
      result.slice(1, 4),
      "Une référence déjà reconnue reste utilisable quand seul le nom est mis en forme",
    ).toEqual(["false", "false", "false"]);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const warning = page.waitForEvent("dialog");
  const transfer = page
    .getByRole("button", { name: "Ouvrir dans l’éditeur", exact: true })
    .click();
  const popup = await warning;
  const message = popup.message();
  await popup.dismiss();
  await transfer;
  expect(message).toContain("références sont indisponibles");
  expect(message).toContain("[Bon.md, p. 9]");
  await answer.locator("p").nth(1).getByRole("button").click();
  await expect(page.getByRole("dialog").locator("pre")).toContainText(
    "Livraison fictive du 16 novembre.",
  );
  expect(chat).toBe(0);
});

test("Une plage ouvre la première page citée et reste indisponible si une page intermédiaire a été retirée", async ({
  page,
}) => {
  const pdf = await PDFDocument.create();
  for (const n of [1, 2, 3, 4])
    pdf
      .addPage()
      .drawText(`Section ${n} du rapport technique fictif de livraison.`, {
        x: 30,
        y: 680,
        size: 14,
      });
  const valid = "[Expertise-LIN.pdf, p. 1–2]";
  const incomplete = "[Expertise-LIN.pdf, p. 1–4]";
  const answer = await openSavedAnswer(
    page,
    {
      name: "Expertise-LIN.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await pdf.save()),
    },
    // Page 3 exists in the PDF but was excluded from this answer’s sources.
    [1, 2, 4],
    `Constats ${valid}. Ensemble du rapport ${incomplete}.`,
  );
  await expect(answer.locator("button.piece-citation")).toHaveCount(2);
  const range = answer.getByRole("button", { name: valid, exact: true });
  await expect(range).toHaveText(valid);
  const missing = answer.getByRole("button", { name: incomplete });
  await expect(missing).toHaveAttribute("aria-disabled", "true");
  await expect(missing).toContainText("référence indisponible");
  await range.click();
  const viewer = page.getByRole("dialog", { name: "Expertise-LIN.pdf" });
  await expect(viewer.getByLabel("Page ou bloc de la pièce")).toHaveValue("1");
  await expect(viewer.locator("pre")).toContainText("Section 1");
  await viewer.getByRole("button", { name: "Page suivante" }).click();
  await expect(viewer.locator("pre")).toContainText("Section 2");
});
