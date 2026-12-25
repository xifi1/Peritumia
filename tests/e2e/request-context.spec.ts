import { cabinetTest as test, expect, seedModel, type Page } from "./fixtures";

const headers = { "x-peritumia-client": "local" };
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function matter(page: Page, title: string, file?: string) {
  const res = await page.request.post("/api/matters", {
    headers,
    data: { title, client: "Fictif", area: "Civil" },
  });
  expect(res.ok(), await res.text()).toBe(true);
  const { id, reference }: { id: string; reference: string } = await res.json();
  expect(reference).toBeTruthy();
  if (file) {
    const upload = await page.request.post("/api/import", {
      headers,
      multipart: {
        matterId: id,
        file: {
          name: file,
          mimeType: "text/plain",
          buffer: Buffer.from("Pièce fictive de " + title),
        },
      },
    });
    expect(upload.ok(), await upload.text()).toBe(true);
  }
  return { id, reference };
}

async function note(page: Page) {
  await button(page, "Modèles juridiques").click();
  await page
    .locator(".workflow-item")
    .filter({ hasText: "Note juridique" })
    .click();
  return page.getByRole("dialog", { name: "Note juridique" });
}

test("Le statut du brouillon reste aligné sur les pièces et le trombone de l’assistant", async ({
  page,
}) => {
  const { id } = await matter(page, "Orme", "Contrat.txt");
  const draft = page.locator(".assistant-composer .input-draft");
  for (const status of ["Brouillon enregistré", "Brouillon repris"]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/app");
    await button(page, "Assistant juridique").click();
    await page.getByLabel("Dossier de la conversation").selectOption(id);
    if (status === "Brouillon enregistré")
      await page
        .getByLabel("Votre demande juridique")
        .fill("Relire le contrat");
    await expect(draft).toContainText(status);
    await expect(button(page, "Retirer Contrat.txt")).toBeVisible();
    for (const width of [1440, 834, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const { text, piece, clip } = await draft.evaluate((el) => {
        const form = el.closest("form")!;
        const left = (selector: string) =>
          form.querySelector(selector)!.getBoundingClientRect().left;
        const range = document.createRange();
        range.selectNodeContents(el.firstChild!);
        return {
          text: range.getBoundingClientRect().left,
          piece: left(".attachment-chips > span"),
          clip: left(".composer-controls .icon-button svg"),
        };
      });
      expect(
        Math.abs(text - piece),
        `${status} · pièce · ${width}`,
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(text - clip),
        `${status} · trombone · ${width}`,
      ).toBeLessThanOrEqual(1);
    }
  }
});

test("Pièces longues · la sélection complète reste accessible sans défilement imbriqué", async ({
  page,
}) => {
  const { id } = await matter(page, "Orme");
  const names = Array.from(
    { length: 6 },
    (_, i) =>
      `Compte rendu de la réunion de préparation de la convention du cabinet - version ${i}.txt`,
  );
  for (const name of names) {
    const response = await page.request.post("/api/import", {
      headers,
      multipart: {
        matterId: id,
        file: { name, mimeType: "text/plain", buffer: Buffer.from(name) },
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
  }
  await page.goto("/app");
  await button(page, "Assistant juridique").click();
  await page.getByLabel("Dossier de la conversation").selectOption(id);
  await page
    .getByLabel("Votre demande juridique")
    .fill("Relire les six pièces.");
  await expect(page.locator(".assistant-composer .input-draft")).toContainText(
    "Brouillon enregistré",
  );
  const chips = page.locator(".attachment-chips");
  for (const [width, height] of [
    [320, 720],
    [390, 844],
    [844, 390],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(chips).toBeVisible();
    expect(
      await chips.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.scrollHeight <= el.clientHeight,
      ),
    ).toBe(true);
    const show = button(page, "Voir les 6 pièces jointes");
    const visible = await chips.locator(":scope > span:visible").count();
    expect(visible).toBe(height <= 700 ? 2 : 4);
    await expect(button(page, "Envoyer la demande")).toBeInViewport({
      ratio: 1,
    });
    await expect(show.locator("span:visible")).toHaveText(
      `(+${names.length - visible})`,
    );
    await show.click();
    const picker = page.getByRole("dialog", {
      name: "Pièces de la conversation",
    });
    await expect(picker.getByRole("checkbox", { checked: true })).toHaveCount(
      6,
    );
    expect(
      await picker.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await page.keyboard.press("Escape");
  }
});

test("La note suit le dernier dossier explicite et un changement confirmé isole la demande jusque dans l’aperçu", async ({
  page,
}) => {
  const { id: a, reference: refA } = await matter(page, "Orme");
  const { id: b, reference: refB } = await matter(page, "Lilas", "Lilas.txt");
  const key = await page.request.post("/api/keys", {
    headers,
    data: { provider: "openai", key: "test-only-preview" },
  });
  expect(key.ok()).toBe(true);
  await seedModel(page, "openai", "test-modele");
  let sends = 0;
  await page.route("**/api/chat", (route) => {
    sends++;
    return route.abort();
  });
  await page.goto("/app");
  await button(page, "Mes dossiers").click();
  await page.getByRole("button", { name: /Lilas/ }).first().click();
  await expect(
    page.getByLabel("Préparer une demande sur ce dossier"),
  ).toBeVisible();
  await button(page, "Assistant juridique").click();
  const selector = page.getByLabel("Dossier de la conversation");
  await selector.selectOption(a);
  const form = await note(page);
  await expect(form.getByLabel("Dossier de travail")).toHaveValue(a);
  await expect(form.locator("option:checked")).toContainText(refA);
  await form.getByLabel("Session temporaire").check();
  await form
    .getByLabel("Question juridique")
    .fill("Quel délai fictif pour Orme ?");
  await form.getByLabel("Faits et chronologie").fill("Faits réservés à Orme");
  await button(page, "Préparer avec l’IA").click();
  const sheet = page.locator(".workflow-context");
  await sheet.locator("summary").click();
  await selector.selectOption(b);
  const confirm = page.getByRole("dialog", { name: "Changer de dossier ?" });
  await expect(confirm).toContainText(refB);
  await page.keyboard.press("Escape");
  await expect(selector).toHaveValue(a);
  await expect(sheet).toContainText("Faits réservés à Orme");
  await expect(sheet).not.toContainText("Lilas.txt");
  await selector.selectOption(b);
  await confirm.getByRole("button", { name: "Changer de dossier" }).click();
  await expect(selector).toHaveValue(b);
  await expect(sheet).toHaveCount(0);
  const prompt = page.getByLabel("Votre demande juridique");
  await expect(prompt).toHaveValue("");
  await button(page, "Pièces (0)").click();
  await page.getByLabel(/Lilas.txt/).check();
  await button(page, "Terminer").click();
  await prompt.fill("Demande limitée à Lilas");
  const preview = page.waitForRequest("**/api/chat/preview");
  await button(page, "Envoyer la demande").click();
  const request = (await preview).postDataJSON();
  expect(request).toMatchObject({
    matterId: b,
    temporary: true,
    temporaryPieces: [],
    legiIds: [],
    judilibre: [],
  });
  expect(request.pieceIds).toHaveLength(1);
  expect(request.workflow).toBeUndefined();
  expect(JSON.stringify(request)).not.toContain("Orme");
  await button(page, "Revenir sans envoyer").click();
  await selector.selectOption(a);
  await confirm.getByRole("button", { name: "Changer de dossier" }).click();
  await expect(prompt).toHaveValue("");
  await expect(page.locator(".attachment-chips")).toHaveCount(0);
  await selector.selectOption("");
  await expect((await note(page)).getByLabel("Dossier de travail")).toHaveValue(
    "",
  );
  expect(sends).toBe(0);
});

test("Fiche temporaire et demande mobile · annuler garde la saisie, confirmer ne l’enregistre jamais", async ({
  page,
}) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/input-drafts"))
      writes.push(r.postData() || "");
  });
  await page.goto("/app");
  const form = await note(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const toggle = form.getByLabel("Session temporaire");
  const question = form.getByLabel("Question juridique");
  await toggle.check();
  await question.fill("Marqueur éphémère 001");
  await form.getByLabel("Faits et chronologie").fill("Marqueur éphémère 002");
  await form.getByLabel("Importer une pièce pour le modèle").setInputFiles({
    name: "ephemere.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Marqueur éphémère 003"),
  });
  await expect(form.getByLabel(/ephemere.txt/)).toBeChecked();
  const warning = page.getByRole("dialog", {
    name: "Quitter la session temporaire ?",
  });
  await toggle.click();
  await warning.getByRole("button", { name: "Annuler" }).click();
  await expect(toggle).toBeChecked();
  await expect(question).toHaveValue("Marqueur éphémère 001");
  await expect(form.getByLabel(/ephemere.txt/)).toBeChecked();
  await toggle.click();
  await warning.getByRole("button", { name: "Effacer et changer" }).click();
  await expect(toggle).not.toBeChecked();
  await expect(question).toHaveValue("");
  await expect(form.getByLabel("Faits et chronologie")).toHaveValue("");
  await expect(form.getByLabel(/ephemere.txt/)).toHaveCount(0);
  await form.getByRole("button", { name: "Annuler" }).click();
  await button(page, "Ouvrir le menu").click();
  await button(page, "Assistant juridique").click();
  await button(page, "Conservé").click();
  const input = page.getByLabel("Votre demande juridique");
  await input.fill("Marqueur éphémère 004");
  await button(page, "Temporaire").click();
  await page.keyboard.press("Escape");
  await expect(input).toHaveValue("Marqueur éphémère 004");
  await button(page, "Temporaire").click();
  await warning.getByRole("button", { name: "Effacer et changer" }).click();
  await expect(input).toBeEnabled();
  await expect(input).toHaveValue("");
  await page.reload();
  await expect(page.getByLabel("Votre demande juridique")).toHaveValue("");
  expect(writes.join(" ")).not.toContain("Marqueur éphémère");
});

test("Les fichiers homonymes gardent leur provenance et l’accueil permet de repartir sans dossier", async ({
  page,
}) => {
  const { id: a, reference: refA } = await matter(page, "Orme", "copie.txt");
  const { reference: refB } = await matter(page, "Lilas", "copie.txt");
  const { id: c } = await matter(page, "Dossier vide");
  await page.goto("/app");
  await button(page, "Assistant juridique").click();
  const selector = page.getByLabel("Dossier de la conversation");
  await button(page, "Pièces (0)").click();
  const picker = page.getByRole("dialog", {
    name: "Pièces de la conversation",
  });
  for (const reference of [refA, refB]) {
    const piece = picker
      .getByRole("group", { name: reference })
      .getByLabel(/copie.txt/);
    await piece.check();
  }
  await button(page, "Terminer").click();
  await button(page, `Retirer copie.txt · ${refA} · Orme`).click();
  await expect(page.locator(".attachment-chips button")).toHaveCount(1);
  await button(page, `Retirer copie.txt · ${refB} · Lilas`).click();
  await selector.selectOption(c);
  await button(page, "Pièces (0)").click();
  await expect(picker).toContainText("Aucune pièce dans");
  await expect(picker.getByRole("checkbox")).toHaveCount(0);
  await button(page, "Terminer").click();
  await selector.selectOption(a);
  await button(page, "Pièces (1)").click();
  await expect(picker.getByRole("checkbox")).toHaveCount(1);
  await button(page, "Terminer").click();
  await button(page, "Vue d’ensemble").click();
  const home = page.locator(".home-composer");
  await expect(home).toContainText(refA + " · Orme");
  await expect(home).toContainText("copie.txt");
  await page.setViewportSize({ width: 320, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await button(page, "Repartir sans dossier").click();
  await button(page, "Changer de dossier").click();
  await expect(home).not.toContainText("copie.txt");
  await expect(home).not.toContainText("Orme");
});
