import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import type { Locator, Page } from "@playwright/test";

const headers = { "x-peritumia-client": "local" };

async function prepare(page: Page, title: string) {
  const request = page.context().request;
  const response = await request.post("/api/matters", {
    headers,
    data: {
      title,
      client: "Client fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(response.ok()).toBe(true);
  const { id } = await response.json();
  for (const [name, text] of [
    ["Conclusions A.md", "Demande le paiement du solde."],
    [
      "Conclusions B.md",
      "Demande le paiement des factures. Sollicite des intérêts.",
    ],
    [
      "Jugement.md",
      "Condamne au paiement de 6 000 euros. Ordonne la remise des clés.",
    ],
  ]) {
    const imported = await request.post("/api/import", {
      headers,
      multipart: {
        matterId: id,
        file: { name, mimeType: "text/markdown", buffer: Buffer.from(text) },
      },
    });
    expect(imported.ok()).toBe(true);
  }
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
}
async function selectPassage(
  page: Page,
  form: Locator,
  name: string,
  text: string,
) {
  await form.getByRole("button", { name: "Sélectionner un passage" }).click();
  const viewer = page.getByRole("dialog", { name, exact: true });
  await viewer.getByLabel("Texte du passage").evaluate((el, needle) => {
    const node = el.firstChild!;
    const index = node.textContent!.indexOf(needle);
    if (index < 0) throw new Error("Extrait introuvable");
    const range = document.createRange();
    range.setStart(node, index);
    range.setEnd(node, index + needle.length);
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  }, text);
  await viewer
    .getByRole("button", { name: "Relier le passage sélectionné" })
    .click();
  await expect(form.locator("blockquote")).toContainText(text);
}

test("Comparer les points adverses entre deux jeux et retrouver la réponse antérieure", async ({
  page,
}) => {
  await prepare(page, "Réplique fictive");
  await openMatterSection(page, "conclusions");
  const board = page.getByRole("region", {
    name: "Réponse aux conclusions adverses",
  });
  async function start(title: string, file: string) {
    await board
      .getByRole("button", { name: "Nouveau jeu de conclusions" })
      .click();
    const form = page.getByRole("dialog", {
      name: "Nouveau jeu de conclusions",
    });
    await form.getByLabel("Intitulé du jeu").fill(title);
    await form
      .getByLabel("Pièce contenant les conclusions")
      .selectOption({ label: file });
    await form.getByRole("button", { name: "Enregistrer" }).click();
    await expect(form).toHaveCount(0);
  }
  await start("Premier jeu", "Conclusions A.md");
  await board.getByRole("button", { name: "Ajouter un point adverse" }).click();
  const form = page.getByRole("dialog", { name: "Ajouter un point adverse" });
  await form
    .getByLabel("Prétention ou moyen adverse")
    .fill("Paiement du solde");
  await selectPassage(page, form, "Conclusions A.md", "paiement du solde");
  await form.getByLabel("Réponse du cabinet").fill("Le client a payé.");
  await form.getByLabel("Pièce d’appui").selectOption({ label: "Jugement.md" });
  await form.getByLabel("État de la réponse").selectOption("Répondu");
  await form.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(board).toContainText("0 à finaliser sur 1");
  await start("Second jeu", "Conclusions B.md");
  await expect(board).toContainText("À vérifier dans ce jeu");
  await board.getByRole("button", { name: "Modifier le point" }).click();
  const edit = page.getByRole("dialog", { name: "Modifier le point adverse" });
  await selectPassage(page, edit, "Conclusions B.md", "paiement des factures");
  await expect(edit.getByLabel("Réponse du cabinet")).toHaveValue(
    "Le client a payé.",
  );
  await edit.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(board.getByText("À traiter · Modifié")).toBeVisible();
  await board.getByRole("button", { name: "Ajouter un point adverse" }).click();
  await form
    .getByLabel("Prétention ou moyen adverse")
    .fill("Intérêts demandés");
  await selectPassage(page, form, "Conclusions B.md", "Sollicite des intérêts");
  await form.getByRole("button", { name: "Enregistrer", exact: true }).click();
  const shown = board.getByRole("combobox", {
    name: "Points affichés",
    exact: true,
  });
  await shown.selectOption({ label: "Réponses à finaliser" });
  await expect(board.getByRole("rowheader")).toHaveCount(2);
  await shown.selectOption({ label: "Points sans réponse" });
  await expect(board.getByRole("rowheader")).toHaveCount(1);
  await expect(board.getByRole("rowheader")).toContainText("Intérêts demandés");
  await board.getByRole("button", { name: "Modifier le point" }).click();
  await edit
    .getByLabel("Réponse du cabinet")
    .fill("La date de départ reste discutée.");
  await edit.getByLabel("État de la réponse").selectOption("En préparation");
  await edit.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(board).toContainText("Aucun point ne correspond au filtre.");
  await shown.selectOption({ label: "Arguments nouveaux" });
  await expect(board.getByRole("rowheader")).toHaveCount(1);
  await expect(board.getByRole("rowheader")).toContainText("Intérêts demandés");
  await board
    .getByRole("combobox", { name: "Jeu de conclusions", exact: true })
    .selectOption({ index: 0 });
  await expect(board).toContainText("0 à finaliser sur 1");
  await expect(
    board.getByRole("button", { name: "Modifier le point" }),
  ).toHaveCount(0);
});
test("Suivre séparément le solde d’une condamnation et la remise de clés", async ({
  page,
}) => {
  await prepare(page, "Exécution fictive");
  await openMatterSection(page, "execution");
  const board = page.getByRole("region", { name: "Exécution des décisions" });
  async function obligation(title: string, quote: string, amount?: string) {
    await board
      .getByRole("button", { name: "Confirmer une obligation" })
      .click();
    const form = page.getByRole("dialog", { name: "Confirmer une obligation" });
    await form
      .getByLabel("Décision du dossier")
      .selectOption({ label: "Jugement.md" });
    await selectPassage(page, form, "Jugement.md", quote);
    await form.getByLabel("Obligation prononcée").fill(title);
    await form.getByLabel("Débiteur").fill("Société débitrice");
    await form.getByLabel("Bénéficiaire").fill("Client fictif");
    if (amount) await form.getByLabel("Montant accordé en euros").fill(amount);
    else await form.getByLabel("Nature de l’obligation").selectOption("act");
    await form
      .getByRole("button", { name: "Enregistrer", exact: true })
      .click();
    await expect(form).toHaveCount(0);
  }
  await obligation("Paiement du principal", "paiement de 6 000 euros", "6000");
  await board.getByRole("button", { name: "Enregistrer un versement" }).click();
  const payment = page.getByRole("dialog", { name: "Versement" });
  await payment.getByLabel("Libellé de l’opération").fill("Premier règlement");
  await payment.getByLabel("Montant du versement en euros").fill("2000");
  await payment
    .getByLabel("Justificatif de l’opération")
    .selectOption({ label: "Conclusions A.md" });
  await payment
    .getByRole("button", { name: "Enregistrer", exact: true })
    .click();
  await expect(board).toContainText(/Reste à verser · 4\s000,00/);
  await obligation("Remise des clés", "remise des clés");
  await board.getByRole("button", { name: "Consigner une démarche" }).click();
  const step = page.getByRole("dialog", { name: "Démarche d’exécution" });
  await step
    .getByLabel("Libellé de l’opération")
    .fill("Clés remises au client");
  await step.getByLabel("Résultat de la démarche").selectOption("done");
  await step.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(board.getByText("Exécutée", { exact: true })).toBeVisible();
  await expect(
    board.getByText("Partiellement réglée", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
