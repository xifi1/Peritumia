import mammoth from "mammoth";
import { cabinetTest as test, expect } from "./fixtures";

test.skip(
  process.env.CLAUSE_OFFICE_TEST !== "1",
  "Serveur Euro-Office de test requis.",
);

const original = "La société Boréale remettra le lot bleu le 17 juin 2027.";
const pasted =
  "La société Atelier du Sud remettra le lot bleu le 17 juin 2027.";
const revised =
  'Le 17 juin 2027, la société Atelier "du Sud" remettra le lot bleu.';
const note = " Révision interne M-47.";

for (const changed of [false, true]) {
  const title = changed
    ? "Refuser la proposition si le passage collé a ensuite changé"
    : "Remplacer uniquement le passage collé parmi deux textes identiques";
  test(title, async ({ page }) => {
    test.setTimeout(150000);
    const response = await page.context().request.post("/api/drafts", {
      headers: { "x-peritumia-client": "local" },
      data: {
        title,
        matterId: "",
        html: `<p>Lot A</p><p>${original}</p><p>Lot B</p><p>${pasted}</p>`,
      },
    });
    expect(response.ok()).toBe(true);
    await page.goto("/app");
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await button("Mes documents").click();
    await button("Ouvrir " + title).click();
    const revise = button("Réviser des passages");
    await expect(revise).toBeEnabled({ timeout: 90000 });

    // Use Word's own paste operation, so the resulting runs and selection
    // match a user edit rather than a pre-rendered paragraph from the API.
    const bridge = page
      .frames()
      .find((f) => f.url().includes("/office-bridge/"))!;
    const word = (command: string) =>
      bridge.evaluate(
        (source) =>
          new Promise((resolve) =>
            (window as any).Asc.plugin.callCommand(
              new Function(source),
              false,
              true,
              resolve,
            ),
          ),
        command,
      );
    const index = await word(`
      const doc = Api.GetDocument();
      const paragraphs = doc.GetAllParagraphs();
      const index = paragraphs.findIndex(p => p.GetText().trimEnd() === ${JSON.stringify(original)});
      if (index < 0) return -1;
      paragraphs[index].GetRange(0, ${original.length}).Select();
      return doc.GetRangeBySelect().GetText() === ${JSON.stringify(original)} ? index : -1;
    `);
    expect(index).toBeGreaterThanOrEqual(0);
    await bridge.evaluate(
      (text) =>
        new Promise((resolve) =>
          (window as any).Asc.plugin.executeMethod(
            "PasteText",
            [text],
            resolve,
          ),
        ),
      pasted,
    );

    await revise.click();
    const dialog = page.getByRole("dialog");
    const matches = dialog.getByRole("checkbox", { name: /Atelier du Sud/ });
    await expect(matches).toHaveCount(2);
    await matches.first().check();
    await button("Réviser manuellement").click();
    await dialog.getByLabel(/suivi des modifications/).uncheck();
    const proposal = dialog.getByRole("textbox");
    await expect(proposal).toHaveValue(pasted);
    await proposal.fill(revised);
    if (changed) {
      await word(
        `Api.GetDocument().GetAllParagraphs()[${index}].AddText(${JSON.stringify(note)});`,
      );
    }
    await button("Accepter").click();
    if (changed) {
      await expect(dialog.getByRole("alert")).toContainText(
        "Le passage a changé",
      );
      await button("Refuser").click();
    } else {
      await expect(
        dialog.getByText("Remplacement transmis à Word."),
      ).toBeVisible({
        timeout: 15000,
      });
    }
    await button("Retour au document").click();
    const download = page.waitForEvent("download");
    await button("Exporter en Word").click();
    const path = (await (await download).path())!;
    const { value } = await mammoth.extractRawText({ path });
    expect(value.trim().split(/\n+/)).toEqual([
      "Lot A",
      changed ? pasted + note : revised,
      "Lot B",
      pasted,
    ]);
  });
}
