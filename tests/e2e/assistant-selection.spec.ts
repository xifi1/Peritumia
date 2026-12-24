import { cabinetTest, expect, seedModel, type Page } from "./fixtures";
import { mockCustomAI } from "../helpers/mock-custom-ai";

const headers = { "x-peritumia-client": "local" };
const prompt = "Vérifier le seul contrat fictif.";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const question = (page: Page) => page.getByLabel("Votre demande juridique");
const status = (page: Page) => page.locator(".assistant-composer .input-draft");
const changed = (page: Page) =>
  page.getByText(/Les pièces du dossier ont changé/);
type FileRef = { id: string; name: string };

async function prepare(page: Page) {
  const created = await page.request.post("/api/matters", {
    headers,
    data: { title: "Contrat de recette", client: "Fictif", area: "Civil" },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const { id: matterId }: { id: string } = await created.json();
  async function add(name: string): Promise<FileRef> {
    const uploaded = await page.request.post("/api/import", {
      headers,
      multipart: {
        matterId,
        file: {
          name,
          mimeType: "text/plain",
          buffer: Buffer.from("Document fictif de recette · " + name),
        },
      },
    });
    expect(uploaded.ok(), await uploaded.text()).toBe(true);
    return uploaded.json();
  }
  const contract = await add("Contrat.txt");
  const note = await add("Note-interne.txt");

  async function open(temporary = false) {
    await page.goto("/app");
    await button(page, "Assistant juridique").click();
    if (temporary) await button(page, "Conservé").click();
    await page.getByLabel("Dossier de la conversation").selectOption(matterId);
    await expect(question(page)).toBeEnabled();
  }

  async function start(temporary = false) {
    await open(temporary);
    await button(page, "Retirer " + note.name).click();
    await question(page).fill(prompt);
    if (!temporary)
      await expect(status(page)).toContainText("Brouillon enregistré");
  }

  // Compare la sélection visible, les identifiants transmis et les extraits renvoyés.
  async function preview(files: FileRef[], temporary = false) {
    await expect(question(page)).toHaveValue(prompt);
    const names = files.map((file) => file.name).sort();
    const chips = page.locator(".assistant-composer .attachment-chips > span");
    expect.soft((await chips.allInnerTexts()).sort()).toEqual(names);
    const pending = page.waitForResponse("**/api/chat/preview");
    await button(page, "Envoyer la demande").click();
    const response = await pending;
    const body = response.request().postDataJSON();
    expect(body).toMatchObject({
      matterId,
      temporary,
      temporaryPieces: [],
      messages: [{ role: "user", content: prompt }],
    });
    expect
      .soft(body.pieceIds.sort())
      .toEqual(files.map((file) => file.id).sort());
    expect(response.ok(), await response.text()).toBe(true);
    const { blocks }: { blocks: { id: string; fileName?: string }[] } =
      await response.json();
    expect
      .soft(
        blocks
          .filter((b) => b.id.startsWith("piece-"))
          .map((b) => b.fileName)
          .sort(),
      )
      .toEqual(names);
    await button(page, "Revenir sans envoyer").click();
  }
  return { matterId, contract, note, add, open, start, preview };
}

const test = cabinetTest.extend<{
  dossier: Awaited<ReturnType<typeof prepare>>;
}>({
  dossier: async ({ page }, use) => {
    const mock = await mockCustomAI();
    let sends = 0;
    try {
      await page.route("**/api/chat", (route) => {
        sends++;
        return route.abort();
      });
      const key = await page.request.post("/api/keys", {
        headers,
        data: { provider: "ollama", baseUrl: mock.url },
      });
      expect(key.ok()).toBe(true);
      await seedModel(page, "ollama", "local-test-model");
      await use(await prepare(page));
    } finally {
      await mock.close();
      expect(sends).toBe(0);
      expect(mock.requests).toHaveLength(0);
    }
  },
});

test("Sélection du dossier et reprise depuis l’accueil gardent le même sous-ensemble malgré un ajout", async ({
  page,
  dossier,
}) => {
  const { contract, start, preview, add, open } = dossier;
  await start();
  await preview([contract]);
  await add("Nouvelle-piece.txt");
  await open();
  await expect(status(page)).toContainText("Brouillon repris");
  await expect(changed(page)).toBeVisible();
  await preview([contract]);
  await page.reload();
  await page
    .getByRole("region", { name: "Reprendre mon travail" })
    .getByRole("button", { name: /^Reprendre · Demande à l’assistant/ })
    .click();
  await expect(status(page)).toContainText("Brouillon repris");
  await expect(changed(page)).toBeVisible();
  await preview([contract]);
});

for (const temporary of [false, true]) {
  test(`Nouvelle session ${temporary ? "temporaire" : "conservée"} garde la demande et les pièces encore sélectionnées`, async ({
    page,
    dossier,
  }) => {
    const { start, contract, preview } = dossier;
    await start(temporary);
    await preview([contract], temporary);
    await button(page, "Nouvelle session").click();
    await preview([contract], temporary);
    if (temporary) await expect(status(page)).toHaveCount(0);
  });
}

test("Reprendre le brouillon du même dossier élimine l’import de la session temporaire", async ({
  page,
  dossier,
}) => {
  await dossier.start();
  await button(page, "Conservé").click();
  await button(page, "Ouvrir une session temporaire").click();
  await expect(page.getByLabel("Dossier de la conversation")).toHaveValue(
    dossier.matterId,
  );
  await question(page).fill("Demande temporaire à écarter");
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Joindre des pièces").click();
  await (
    await chooser
  ).setFiles({
    name: "Temporaire.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Extrait réservé à la session temporaire."),
  });
  const remove = button(page, "Retirer Temporaire.txt");
  await expect(remove).toBeEnabled();
  await button(page, "Vue d’ensemble").click();
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("region", { name: "Reprendre mon travail" })
    .getByRole("button", { name: /^Reprendre · Demande à l’assistant/ })
    .click();
  await expect(button(page, "Conservé")).toBeVisible();
  await expect(status(page)).toContainText("Brouillon repris");
  await expect.soft(remove).toHaveCount(0);
  await dossier.preview([dossier.contract]);
});

test("Un échec de lecture du brouillon suspend la demande jusqu’au réessai", async ({
  page,
  dossier,
}) => {
  await dossier.start();
  await page.reload();
  await button(page, "Assistant juridique").click();
  const read = (url: URL) =>
    url.pathname === "/api/input-drafts" &&
    url.searchParams.get("matterId") === dossier.matterId;
  await page.route(read, (route) => route.abort(), { times: 1 });
  await page
    .getByLabel("Dossier de la conversation")
    .selectOption(dossier.matterId);
  const retry = status(page).getByRole("button", { name: "Réessayer" });
  await expect(retry).toBeEnabled();
  await expect(question(page)).toBeDisabled();
  await expect(button(page, "Joindre des pièces")).toBeDisabled();
  await expect(button(page, "Envoyer la demande")).toBeDisabled();
  await expect(button(page, "Retirer Note-interne.txt")).toHaveCount(0);
  const response = page.waitForResponse((res) => read(new URL(res.url())));
  await retry.click();
  expect((await response).ok()).toBe(true);
  await expect(question(page)).toBeEnabled();
  await expect(status(page)).toContainText("Brouillon repris");
  await dossier.preview([dossier.contract]);
});

test("Retirer la dernière pièce après sauvegarde conserve une sélection vide sans retoucher le texte", async ({
  page,
  dossier,
}) => {
  await dossier.start();
  await button(page, "Retirer Contrat.txt").click();
  await expect(status(page)).toContainText("Brouillon enregistré");
  await dossier.open();
  await expect(status(page)).toContainText("Brouillon repris");
  await dossier.preview([]);
});

for (const withText of [true, false]) {
  test(`Une préparation explicite ${withText ? "avec" : "sans"} texte garde ses pièces malgré un brouillon antérieur`, async ({
    page,
    dossier,
  }) => {
    const { user, workspace } = await (
      await page.request.get("/api/auth/me", { headers })
    ).json();
    const scope = {
      userId: user.id,
      workspaceId: workspace.id,
      matterId: dossier.matterId,
      key: "assistant:matter",
    };
    const values = { prompt: "Ancienne demande", selection: [dossier.note.id] };
    const saved = await page.request.post("/api/input-drafts", {
      headers,
      data: { ...scope, revision: 0, values },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
    await page.goto("/app");
    await button(page, "Mes dossiers").click();
    await page
      .getByRole("button", { name: /Contrat de recette/ })
      .first()
      .click();
    if (withText)
      await page.getByLabel("Préparer une demande sur ce dossier").fill(prompt);
    await page.getByTitle("Choisir les pièces de la demande").click();
    await page.getByRole("checkbox", { name: /Note-interne\.txt/ }).uncheck();
    await button(page, "Appliquer la sélection").click();
    await expect(page.locator("#matter-request")).toContainText(
      "Brouillon enregistré",
    );
    await button(page, "Ouvrir l’assistant").click();
    await expect(question(page)).toBeEnabled();
    await expect(question(page)).toHaveValue(withText ? prompt : "");
    await expect(button(page, "Retirer Contrat.txt")).toBeVisible();
    await expect(button(page, "Retirer Note-interne.txt")).toHaveCount(0);
    const original = await page.request.get("/api/input-drafts", {
      headers,
      params: scope,
    });
    expect((await original.json()).values).toEqual(values);
    if (!withText) await question(page).fill(prompt);
    await dossier.preview([dossier.contract]);
  });
}

test("Un brouillon ancien sans sélection prévient et n’attache rien", async ({
  page,
  dossier,
}) => {
  const { user, workspace } = await (
    await page.request.get("/api/auth/me", { headers })
  ).json();
  const saved = await page.request.post("/api/input-drafts", {
    headers,
    data: {
      userId: user.id,
      workspaceId: workspace.id,
      matterId: dossier.matterId,
      key: "assistant:new",
      revision: 0,
      values: { prompt },
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await dossier.open();
  await expect
    .soft(page.getByText(/La sélection d’origine est inconnue/))
    .toBeVisible();
  await dossier.preview([]);
});

test("Une pièce disparue déclenche une alerte et son homonyme ne la remplace pas", async ({
  page,
  dossier,
}) => {
  await dossier.open();
  await question(page).fill(prompt);
  await expect(status(page)).toContainText("Brouillon enregistré");
  await dossier.preview([dossier.contract, dossier.note]);
  const deleted = await page.request.delete("/api/pieces/" + dossier.note.id, {
    headers,
  });
  expect(deleted.ok(), await deleted.text()).toBe(true);
  const replacement = await dossier.add(dossier.note.name);
  expect(replacement.id).not.toBe(dossier.note.id);
  await dossier.open();
  await expect(changed(page)).toBeVisible();
  await dossier.preview([dossier.contract]);
  await button(page, "Vérifier la sélection").click();
  const note = page.getByRole("checkbox", { name: /Note-interne\.txt/ });
  await expect(note).not.toBeChecked();
  await note.check();
  await button(page, "Terminer").click();
  await expect(status(page)).toContainText("Brouillon enregistré");
  await expect.soft(changed(page)).toHaveCount(0);
  await dossier.open();
  await expect(status(page)).toContainText("Brouillon repris");
  await expect.soft(changed(page)).toHaveCount(0);
  await dossier.preview([dossier.contract, replacement]);
});

test("Le trombone ajoute deux fichiers en une fois sans alerte ni retour de la note écartée", async ({
  page,
  dossier,
}) => {
  await dossier.start();
  const names = ["Bon.txt", "Annexe.txt"];
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Joindre des pièces").click();
  await (
    await chooser
  ).setFiles(
    names.map((name) => ({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from("Ajout volontaire · " + name),
    })),
  );
  for (const name of names)
    await expect(button(page, "Retirer " + name)).toBeVisible();
  await expect(status(page)).toContainText("Brouillon enregistré");
  const { pieces }: { pieces: FileRef[] } = await (
    await page.request.get("/api/state", { headers })
  ).json();
  const added = pieces.filter((file) => names.includes(file.name));
  expect(added).toHaveLength(2);
  await expect.soft(changed(page)).toHaveCount(0);
  await dossier.preview([dossier.contract, ...added]);
  await dossier.open();
  await expect(status(page)).toContainText("Brouillon repris");
  await expect.soft(changed(page)).toHaveCount(0);
  await dossier.preview([dossier.contract, ...added]);
});

for (const failure of ["second fichier", "rafraîchissement"]) {
  test(`Échec du ${failure} · les imports réussis restent dans le brouillon et l’aperçu`, async ({
    page,
    dossier,
  }) => {
    await dossier.start();
    const rejectFile = failure === "second fichier";
    let uploads = 0;
    if (rejectFile)
      await page.route("**/api/import", (route) =>
        ++uploads === 1
          ? route.continue()
          : route.fulfill({ status: 422, json: { error: "Fichier refusé" } }),
      );
    else
      await page.route(
        "**/api/state",
        (route) =>
          route.fulfill({ status: 503, json: { error: "Indisponible" } }),
        { times: 1 },
      );
    const chooser = page.waitForEvent("filechooser");
    await button(page, "Joindre des pièces").click();
    await (
      await chooser
    ).setFiles(
      ["Bon.txt", "Annexe.txt"].map((name) => ({
        name,
        mimeType: "text/plain",
        buffer: Buffer.from("Ajout volontaire · " + name),
      })),
    );
    await expect(page.locator(".error-banner")).toContainText(
      rejectFile ? "Annexe.txt" : "L’actualisation de l’espace a échoué",
    );
    await expect(status(page)).toContainText("Brouillon enregistré");
    const { pieces }: { pieces: FileRef[] } = await (
      await page.request.get("/api/state", { headers })
    ).json();
    const added = pieces.filter((file) =>
      ["Bon.txt", "Annexe.txt"].includes(file.name),
    );
    expect(added).toHaveLength(rejectFile ? 1 : 2);
    await dossier.preview([dossier.contract, ...added]);
    await dossier.open();
    await expect(status(page)).toContainText("Brouillon repris");
    await expect(changed(page)).toHaveCount(0);
    await dossier.preview([dossier.contract, ...added]);
  });
}

test("L’aperçu et la copie depuis Reprendre mon travail masquent les identifiants des pièces", async ({
  page,
  dossier,
}) => {
  await dossier.start();
  await page.reload();
  await page
    .getByRole("region", { name: "Reprendre mon travail" })
    .getByRole("button", { name: /^Aperçu · Demande à l’assistant/ })
    .click();
  const dialog = page.getByRole("dialog", { name: "Demande à l’assistant" });
  await expect(dialog).toContainText(prompt);
  // Le presse-papiers du poste ne doit jamais être modifié par ce test.
  await page.evaluate(() => {
    let copy = "";
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          copy = text;
        },
        readText: async () => copy,
      },
    });
  });
  await dialog.getByRole("button", { name: "Copier le texte" }).click();
  const copy = await page.evaluate(() => navigator.clipboard.readText());
  expect(copy).toContain(prompt);
  for (const text of [await dialog.innerText(), copy]) {
    expect.soft(text).not.toContain(dossier.contract.id);
    expect.soft(text).not.toContain(dossier.note.id);
  }
});
