import { openMatterSection } from "./matter-navigation";
import { readFile } from "node:fs/promises";
import { test, expect, register, type Page } from "./fixtures";
import mammoth from "mammoth";
const headers = { "x-peritumia-client": "local" };
test("Passation du dossier fictif depuis le solde scanné jusqu’au bordereau et à la version relue", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(150000);
  const request = page.context().request;
  await request.post("/api/account/teams", {
    headers,
    data: { name: "Cabinet passation" },
  });
  await request.post("/api/account/onboarding", {
    headers,
    data: { step: 0, status: "deferred" },
  });
  const title = "FICTIF — Assignation en paiement";
  const matter = await (
    await request.post("/api/matters", {
      headers,
      data: {
        title,
        client: "Créancier fictif",
        area: "Civil",
        visibility: "team",
      },
    })
  ).json();
  const draft = await (
    await request.post("/api/drafts", {
      headers,
      data: {
        matterId: matter.id,
        title: "Note de passation",
        html: "<p>Première analyse à vérifier.</p>",
      },
    })
  ).json();
  await request.post("/api/drafts", {
    headers,
    data: { ...draft, html: "<p>Analyse révisée.</p>" },
  });
  const imported = await request.post("/api/import", {
    headers,
    multipart: {
      matterId: matter.id,
      file: {
        name: "chronologie-litige.md",
        mimeType: "text/markdown",
        buffer: await readFile(
          "tests/fixtures/qualification/04-acte/chronologie-litige.md",
        ),
      },
    },
  });
  expect(imported.ok()).toBe(true);
  async function dossier(target: Page = page) {
    await target.goto("/app");
    await target
      .getByRole("button", { name: "Mes dossiers", exact: true })
      .click();
    await target.getByRole("button", { name: new RegExp(title) }).click();
  }
  await dossier();
  await openMatterSection(page, "pieces");
  await page
    .getByLabel("PDF à vérifier")
    .setInputFiles("tests/fixtures/qualification/04-acte/facture-et-suivi.pdf");
  const modal = page.getByRole("dialog");
  await expect(modal.locator("pre")).toContainText(
    /Total facturé TTC\s*9\s?600,00 EUR/,
    { timeout: 20000 },
  );
  await modal.getByLabel("Page du PDF").selectOption("2");
  await modal
    .getByRole("button", { name: "Relancer l’OCR sur cette page" })
    .click();
  await expect(modal.locator("pre")).toContainText(/6\s?000 EUR TTC/, {
    timeout: 90000,
  });
  await expect(modal.locator("pre")).toContainText(/3\s?600 EUR/);
  await expect(modal.getByAltText("Page 2 du PDF original")).toBeVisible();
  await modal.getByRole("button", { name: "Importer le PDF" }).click();
  await expect(modal).toHaveCount(0, { timeout: 20000 });
  await page.getByLabel("Rechercher dans les pièces").fill("Solde");
  await page
    .getByRole("button", { name: /facture-et-suivi.pdf · Page 2/ })
    .click();
  const text = modal.getByLabel("Texte du passage");
  const quote = await text.evaluate((el) => {
    const t = el.firstChild!,
      match = t.textContent!.match(/Solde[^\n]*?6\s?000 EUR TTC/i)!;
    const r = document.createRange();
    r.setStart(t, match.index!);
    r.setEnd(t, match.index! + match[0].length);
    const sel = getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
    return r.toString();
  });
  await modal.getByRole("button", { name: "Ajouter à la chronologie" }).click();
  const form = page.getByRole("dialog", { name: "Fait de la chronologie" });
  await form
    .getByLabel("Description du fait")
    .fill("Solde déclaré par le créancier");
  await form.getByLabel("Date du fait").fill("2026-06-20");
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await openMatterSection(page, "suivi");
  const book = page.getByRole("region", { name: "Suivi du dossier" });
  await book.getByRole("button", { name: /Pièce n° 2/ }).click();
  await expect(modal.getByLabel("Page ou bloc de la pièce")).toHaveValue("2");
  await expect(modal.locator("mark")).toHaveText(quote);
  await modal.getByRole("button", { name: "Fermer" }).click();
  await book.getByRole("button", { name: "À vérifier", exact: true }).click();
  await book.getByRole("button", { name: "Ajouter un point" }).click();
  await modal
    .getByLabel("Point à transmettre")
    .fill("Demander le justificatif bancaire");
  await modal
    .getByLabel("Nature du point")
    .selectOption("Justificatif manquant");
  await modal.getByRole("button", { name: "Enregistrer" }).click();
  await book.getByRole("button", { name: "Marquer comme traité" }).click();
  await book.getByLabel("Afficher les points").selectOption("closed");
  await book.getByRole("button", { name: "Rouvrir le point" }).click();
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Historique de Note de passation" })
    .click();
  await modal.getByRole("button", { name: /Version 1 / }).click();
  await modal
    .getByRole("button", { name: "Ajouter une réserve sur cette version" })
    .click();
  const check = page.getByRole("dialog", { name: "Point à vérifier" });
  await check
    .getByLabel("Point à transmettre")
    .fill("Réexaminer le solde sur la première version");
  // dossier() reloads the app. Wait for the note itself, not just its autosave.
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname ===
        "/api/matters/" + matter.id + "/notes",
  );
  await check.getByRole("button", { name: "Enregistrer" }).click();
  const recorded = await saved;
  expect(recorded.ok(), await recorded.text()).toBe(true);
  expect(await recorded.json()).toMatchObject({
    kind: "check",
    source: { kind: "version", draftId: draft.id },
    text: "Réexaminer le solde sur la première version",
  });
  await expect(check).toHaveCount(0);
  await dossier();
  await openMatterSection(page, "suivi");
  await book.getByRole("button", { name: "À vérifier", exact: true }).click();
  await expect(
    book.getByText("Demander le justificatif bancaire"),
  ).toBeVisible();
  await expect(
    book.getByText("Réexaminer le solde sur la première version"),
  ).toBeVisible();
  await book
    .getByRole("button", { name: "Ouvrir la version de Note de passation" })
    .click();
  await expect(modal.locator(".version-preview pre")).toHaveText(
    "Première analyse à vérifier.",
  );
  await modal.getByRole("button", { name: "Fermer" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await openMatterSection(page, "pieces");
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Exporter le bordereau Word" })
    .click();
  const project = page.getByRole("dialog", { name: "Projet de bordereau" });
  await expect(project.getByRole("checkbox")).toHaveCount(2);
  for (const box of await project.getByRole("checkbox").all())
    await box.check();
  await project.getByRole("button", { name: "Télécharger le projet" }).click();
  const word = await mammoth.extractRawText({
    path: (await (await download).path())!,
  });
  expect(word.value).toContain("Pièce 1");
  expect(word.value).toContain("Pièce 2");
  expect(word.value).not.toMatch(/facture-et-suivi|chronologie-litige/);

  const email = "confrere-" + crypto.randomUUID() + "@example.test";
  const invitation = await (
    await request.post("/api/account/invitations", {
      headers,
      data: { email, role: "reader" },
    })
  ).json();
  const colleague = await browser.newContext({ baseURL });
  try {
    await register(colleague.request, { email, invitation: invitation.token });
    const next = await colleague.newPage();
    await dossier(next);
    await openMatterSection(next, "suivi");
    const handoff = next.getByRole("region", { name: "Suivi du dossier" });
    await expect(handoff.getByText("20 juin 2026 · Allégué")).toBeVisible();
    await expect(handoff.getByRole("blockquote")).toHaveText(quote);
    await handoff.getByRole("button", { name: /Pièce n° 2/ }).click();
    const source = next.getByRole("dialog", { name: "facture-et-suivi.pdf" });
    await expect(source.getByLabel("Page ou bloc de la pièce")).toHaveValue(
      "2",
    );
    await expect(source.locator("mark")).toHaveText(quote);
    await next.getByRole("button", { name: "Fermer", exact: true }).click();
    await handoff
      .getByRole("button", { name: "À vérifier", exact: true })
      .click();
    await expect(
      handoff.getByText("Demander le justificatif bancaire"),
    ).toBeVisible();
    await expect(handoff.getByText("Justificatif manquant")).toBeVisible();
    await expect(
      handoff.getByRole("button", { name: "Marquer comme traité" }),
    ).toHaveCount(0);
    await handoff
      .getByRole("button", { name: "Ouvrir la version de Note de passation" })
      .click();
    await expect(
      next.getByRole("dialog").locator(".version-preview pre"),
    ).toHaveText("Première analyse à vérifier.");
  } finally {
    await colleague.close();
  }
});

test("Rattacher un fait sans justificatif et conserver son signalement si la pièce disparaît", async ({
  page,
}) => {
  const api = page.context().request;
  const matter = await (
    await api.post("/api/matters", {
      headers,
      data: {
        title: "Suivi de la relance",
        client: "Client fictif",
        area: "Civil",
      },
    })
  ).json();
  const response = await api.post("/api/import", {
    headers,
    multipart: {
      matterId: matter.id,
      file: {
        name: "relance.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Relance du 10 mai. Relance du 10 mai."),
      },
    },
  });
  const piece = await response.json();
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Suivi de la relance/ }).click();
  await openMatterSection(page, "suivi");
  const book = page.getByRole("region", { name: "Suivi du dossier" }),
    dialog = page.getByRole("dialog");
  await book.getByRole("button", { name: "Ajouter un fait" }).click();
  await dialog.getByLabel("Description du fait").fill("Envoi d’une relance");
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await book.getByRole("button", { name: "À vérifier", exact: true }).click();
  await expect(
    book.getByText("Faits sans justificatif disponible"),
  ).toBeVisible();
  await book.getByLabel("Relier à un passage").selectOption(piece.id);
  await dialog.getByLabel("Texte du passage").evaluate((el) => {
    const node = el.firstChild!,
      offset = node.textContent!.lastIndexOf("Relance");
    const r = document.createRange();
    r.setStart(node, offset);
    r.setEnd(node, offset + 7);
    const sel = getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  });
  await dialog
    .getByRole("button", { name: "Relier le passage sélectionné" })
    .click();
  await page
    .getByRole("dialog", { name: "Fait de la chronologie" })
    .getByRole("button", { name: "Enregistrer" })
    .click();
  await expect(
    book.getByText("Faits sans justificatif disponible"),
  ).toHaveCount(0);
  await book.getByRole("button", { name: "Chronologie", exact: true }).click();
  await book.getByRole("button", { name: /Pièce n° 1/ }).click();
  expect(
    await dialog
      .locator("mark")
      .evaluate((el) => el.previousSibling?.textContent),
  ).toBe("Relance du 10 mai. ");
  await dialog.getByRole("button", { name: "Fermer" }).click();
  await openMatterSection(page, "pieces");
  await page.getByRole("button", { name: "Supprimer relance.txt" }).click();
  await dialog.getByRole("button", { name: "Supprimer", exact: true }).click();
  await openMatterSection(page, "suivi");
  await book.getByRole("button", { name: "À vérifier", exact: true }).click();
  await expect(book.getByText("Passage source indisponible")).toBeVisible();
});
