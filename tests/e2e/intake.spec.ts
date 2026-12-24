import { randomUUID } from "node:crypto";
import type { Locator } from "@playwright/test";
import { cabinetTest, test, expect, type Page } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
test("Un premier contact et un homonyme restent traçables à l’ouverture du dossier", async ({
  page,
  context,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const old = await context.request.post("/api/matters", {
    headers,
    data: {
      title: "Dossier antérieur",
      client: "Élisa Neige",
      visibility: "private",
      area: "Civil",
    },
  });
  expect(old.ok()).toBe(true);
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page
    .getByRole("button", { name: "Premiers contacts et conflits" })
    .click();
  await page.getByRole("button", { name: "Nouveau premier contact" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Client ou organisation").fill("Alice Bernard");
  await dialog.getByRole("button", { name: "Ajouter une partie" }).click();
  await dialog.getByLabel("Nom de la partie 2").fill("Neige Elisa");
  await dialog.getByRole("button", { name: "Vérifier les noms" }).click();
  await expect(
    dialog.getByText(/Élisa Neige.*Dossier antérieur/),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Enregistrer le premier contact" })
    .click();
  await dialog
    .getByRole("combobox", { name: "Décision", exact: true })
    .selectOption("homonym");
  await dialog
    .getByLabel("Rapprochement concerné")
    .selectOption({ label: "Neige Elisa / Élisa Neige · Dossier antérieur" });
  await dialog
    .getByLabel("Motif de ma décision")
    .fill("Personnes distinctes après vérification.");
  await dialog.getByRole("button", { name: "Enregistrer ma décision" }).click();
  await expect(dialog.getByText("Décision enregistrée.")).toBeVisible();
  await dialog
    .getByRole("button", { name: "Ouvrir un dossier pour ce contact" })
    .click();
  await dialog
    .getByLabel("Intitulé du dossier")
    .fill("Dossier ouvert après contrôle");
  await dialog.getByRole("button", { name: "Vérifier les noms" }).click();
  await expect(
    dialog.getByRole("heading", { name: "Rapprochements à examiner" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Créer le dossier" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Dossier ouvert après contrôle",
      exact: true,
    }),
  ).toBeVisible();
  await openMatterSection(page, "gestion");
  await page.getByRole("button", { name: "Contrôle des parties" }).click();
  await expect(
    dialog.getByText(/Homonyme écarté.*Personnes distinctes/),
  ).toBeVisible();

  const motif = dialog.getByLabel("Motif de ma décision");
  await motif.fill("Contrôle poursuivi sur le dossier ouvert");
  await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await page
    .getByRole("button", { name: /^Reprendre · Contrôle des conflits/ })
    .press("Enter");
  await focused(motif);
  await expect(motif).toHaveValue("Contrôle poursuivi sur le dossier ouvert");
  await expect(
    dialog.getByRole("combobox", { name: "Décision", exact: true }),
  ).toHaveValue("discuss");
  await page.keyboard.press("Escape");
  await focused(page.getByRole("button", { name: "Contrôle des parties" }));
});

const headers = { "x-peritumia-client": "local" };

async function focused(target: Locator) {
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport();
}

async function registry(page: Page) {
  const { user, workspace } = await (
    await page.request.get("/api/auth/me", { headers })
  ).json();
  const drafts = async () => {
    const response = await page.request.get("/api/input-drafts/index", {
      headers,
      params: { userId: user.id, workspaceId: workspace.id },
    });
    expect(response.ok()).toBe(true);
    const { drafts }: { drafts: { key: string }[] } = await response.json();
    return drafts
      .map(({ key }) => key)
      .filter((key) => key.startsWith("intake"));
  };
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes dossiers", exact: true })
    .press("Enter");
  await page.setViewportSize({ width: 320, height: 740 });
  const open = page.getByRole("button", {
    name: "Premiers contacts et conflits",
  });
  const dialog = page.getByRole("dialog");
  const button = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  const decision = dialog.getByRole("combobox", {
    name: "Décision",
    exact: true,
  });
  const note = dialog.getByLabel("Motif de ma décision");
  const submit = button("Enregistrer ma décision");
  await open.press("Enter");
  await expect(button("Nouveau premier contact")).toBeVisible();
  return { open, dialog, button, decision, note, submit, drafts };
}

async function existingContact(page: Page) {
  const id = randomUUID();
  const name = "Lila Delmas";
  const response = await page.request.post("/api/intake/contacts", {
    headers,
    data: { id, parties: [{ name, role: "client", aliases: [] }] },
  });
  expect(response.ok()).toBe(true);
  const controls = await registry(page);
  await controls.dialog
    .getByRole("button", { name: /Lila Delmas/ })
    .press("Enter");
  await focused(controls.dialog.getByRole("heading", { name, level: 3 }));
  return { ...controls, id, name };
}

cabinetTest(
  "Premier contact · le clavier suit les parties, le contrôle et la décision sur mobile",
  async ({ page }) => {
    const { open, dialog, button, decision, note, submit, drafts } =
      await registry(page);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await focused(open);
    await page.keyboard.press("Enter");
    await button("Nouveau premier contact").press("Enter");
    const client = dialog.getByLabel("Client ou organisation");
    await focused(client);
    await client.fill("Alix Grenier");
    const add = button("Ajouter une partie");
    await add.press("Enter");
    const party = dialog.getByLabel("Nom de la partie 2");
    await focused(party);
    await party.fill("Jean Valois");
    await add.press("Enter");
    const third = dialog.getByLabel("Nom de la partie 3");
    await focused(third);
    await button("Retirer la partie 3").press("Enter");
    await focused(add);
    await button("Retirer la partie 2").press("Enter");
    await expect(party).toHaveCount(0);
    await focused(add);
    await page.keyboard.press("Tab");
    await focused(button("Vérifier les noms"));
    await page.keyboard.press("Enter");
    await focused(dialog.getByText(/Aucun rapprochement parmi/).locator(".."));
    await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
    expect(await drafts()).toEqual(["intake:contact::"]);
    await page.keyboard.press("Tab");
    await focused(button("Annuler"));
    await page.keyboard.press("Tab");
    await focused(button("Enregistrer le premier contact"));
    await page.keyboard.press("Enter");
    await focused(
      dialog.getByRole("heading", { name: "Alix Grenier", level: 3 }),
    );
    await expect(submit).toBeEnabled();
    await expect(decision).toHaveValue("discuss");
    await decision.selectOption("cleared");
    await expect(decision).toHaveValue("cleared");
    await note.fill("Aucun conflit relevé après vérification.");
    await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
    expect(await drafts()).toEqual([
      expect.stringMatching(/^intake-decision:/),
    ]);
    await submit.press("Enter");
    await focused(dialog.getByText("Décision enregistrée.", { exact: true }));
    await expect(
      dialog
        .getByRole("listitem")
        .filter({ hasText: /Intervention retenue.*Aucun conflit relevé/ }),
    ).toHaveCount(1);
    await expect(decision).toHaveValue("discuss");
    await expect(note).toHaveValue("");
    await expect(button("Effacer le brouillon")).toHaveCount(0);
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await page.keyboard.press("Escape");
    await focused(open);
    await expect.poll(drafts).toEqual([]);
  },
);

cabinetTest(
  "Premier contact · un dossier homonyme impose de revoir la décision sans perdre le motif",
  async ({ page }) => {
    const { id, name, dialog, button, decision, note, submit, drafts } =
      await existingContact(page);
    const reason = "Après examen des éléments disponibles.";
    await expect(submit).toBeEnabled();
    await decision.selectOption("cleared");
    await note.fill(reason);
    await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
    const matter = await page.request.post("/api/matters", {
      headers,
      data: {
        title: "Dossier homonyme concurrent",
        client: name,
        visibility: "private",
        area: "Civil",
      },
    });
    expect(matter.ok()).toBe(true);
    const [conflict] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/intake/files/" + id + "/decisions") &&
          response.request().method() === "POST",
      ),
      submit.press("Enter"),
    ]);
    expect(conflict.status()).toBe(409);
    const error = dialog.getByRole("alert");
    await expect(error).toContainText("Le contrôle a changé");
    await focused(error);
    await expect(submit).toBeDisabled();
    await expect(note).toHaveValue(reason);
    expect(await drafts()).toEqual(["intake-decision:" + id + ":1"]);
    await page.keyboard.press("Tab");
    await focused(button("Actualiser le contrôle"));
    await page.keyboard.press("Enter");
    await focused(dialog.getByRole("heading", { name, level: 3 }));
    await expect(
      dialog
        .getByRole("listitem")
        .filter({ hasText: "Dossier homonyme concurrent" }),
    ).toBeVisible();
    await expect(note).toHaveValue(reason);
    await expect(decision).toHaveValue("discuss");
    await expect(
      dialog.getByRole("heading", { name: "Mes décisions" }),
    ).toHaveCount(0);
    await decision.selectOption("declined");
    await expect(submit).toBeEnabled();
    await submit.press("Enter");
    await focused(dialog.getByText("Décision enregistrée.", { exact: true }));
    await expect(
      dialog.getByRole("listitem").filter({ hasText: reason }),
    ).toContainText("Intervention déclinée");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect.poll(drafts).toEqual([]);
  },
);

cabinetTest(
  "Premier contact · la reprise depuis l’accueil protège les parties modifiées entre-temps",
  async ({ page }) => {
    const { id, open, button, dialog, drafts } = await existingContact(page);
    await button("Modifier les parties et vérifier").press("Enter");
    await dialog.getByLabel("Client ou organisation").fill("Ancien brouillon");
    await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    const change = await page.request.post(
      "/api/intake/files/" + id + "/parties",
      {
        headers,
        data: {
          expected: 1,
          parties: [{ name: "Nouvelle fiche", role: "client", aliases: [] }],
        },
      },
    );
    expect(change.ok()).toBe(true);
    await page.reload();
    await page
      .getByRole("button", { name: /^Reprendre · Parties du dossier/ })
      .press("Enter");
    await expect(dialog).toHaveAccessibleName("Anciennes parties");
    await expect(dialog).toContainText("lecture seule");
    await expect(dialog.getByLabel("Contenu du brouillon")).toContainText(
      "Ancien brouillon",
    );
    await expect(dialog.getByRole("textbox")).toHaveCount(0);
    await expect(button("Reprendre")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await focused(open);
    expect(await drafts()).toEqual(["intake:parties:" + id + ":1"]);
    await page.keyboard.press("Enter");
    await expect(
      dialog.getByRole("button", { name: /Nouvelle fiche/ }),
    ).toBeVisible();
  },
);
