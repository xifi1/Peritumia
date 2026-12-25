import { cabinetTest as test, expect, type Page } from "./fixtures";

const headers = { "x-peritumia-client": "local" };
const excerpt = "Ajouter un extrait à la mémoire";
const consistency = "Contrôler la cohérence de l’acte";
const negotiation = "Tableau de négociation";

async function documents(page: Page) {
  const matter = await page.request.post("/api/matters", {
    headers,
    data: {
      title: "Dossier fictif",
      client: "Essai",
      area: "Civil",
      visibility: "team",
    },
  });
  expect(matter.ok(), await matter.text()).toBe(true);
  const title = "Contrat de restitution";
  const doc = await page.request.post("/api/drafts", {
    headers,
    data: {
      title,
      matterId: (await matter.json()).id,
      html: "<p>Le matériel sera rendu sous quinze jours.</p>",
    },
  });
  expect(doc.ok(), await doc.text()).toBe(true);
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .press("Enter");
  await expect(page.getByRole("main", { name: "Mes documents" })).toBeFocused();
  const history = page.getByRole("dialog", { name: "Historique du document" });
  const trigger = page.getByRole("button", { name: "Historique de " + title });
  await expect(trigger).toBeVisible();
  return { history, trigger };
}

for (const [action, title] of [
  [excerpt, "Valider un extrait anonymisé"],
  [consistency, consistency],
  [negotiation, negotiation],
]) {
  for (const close of ["Échap", "Fermer"]) {
    test(`Historique · ${action} · ${close} revient à la commande d’origine`, async ({
      page,
    }) => {
      const { history, trigger } = await documents(page);
      const opener = history.getByRole("button", { name: action, exact: true });
      const child = page.getByRole("dialog", { name: title, exact: true });
      for (const width of [1440, 834, 390, 320]) {
        await test.step(`${width} px`, async () => {
          await page.setViewportSize({ width, height: 844 });
          await trigger.press("Enter");
          await expect(history).toBeVisible();
          await opener.press("Enter");
          await expect(child).toBeVisible();
          if (close === "Échap") await page.keyboard.press("Escape");
          else
            await child
              .getByRole("button", { name: "Fermer", exact: true })
              .press("Enter");
          await expect(child).toBeHidden();
          await expect(history).toBeVisible();
          await expect(opener).toBeFocused();
          await expect(opener).toBeInViewport();
          await page.keyboard.press("Escape");
          await expect(history).toBeHidden();
          await expect(trigger).toBeFocused();
          await expect(trigger).toBeInViewport();
        });
      }
    });
  }
}

test("Annuler le choix d’une annexe laisse le contrôle et son historique ouverts", async ({
  page,
}) => {
  const { history, trigger } = await documents(page);
  await trigger.click();
  const opener = history.getByRole("button", { name: consistency });
  await opener.click();
  const child = page.getByRole("dialog", { name: consistency });
  await child.getByText("Vérifier des annexes jointes séparément").click();
  await child.locator('input[type="file"]').dispatchEvent("cancel", {
    bubbles: true,
    cancelable: false,
  });
  await expect(child).toBeVisible();
  await child.getByRole("button", { name: "Fermer le contrôle" }).click();
  await expect(opener).toBeFocused();
});

for (const [name, moved] of [
  ["rend le focus à la commande", false],
  ["respecte un déplacement du focus pendant la lecture", true],
] as const) {
  test(`Échec de lecture Word · ${name}`, async ({ page }) => {
    const { history, trigger } = await documents(page);
    await trigger.press("Enter");
    const opener = history.getByRole("button", { name: consistency });
    const other = history.getByRole("button", { name: excerpt });
    await page.route(
      "**/api/office/drafts/*/versions/*/docx",
      async (route) => {
        if (moved) await other.focus();
        await route.fulfill({
          status: 503,
          json: { error: "Lecture interrompue" },
        });
      },
    );
    await opener.press("Enter");
    await expect(history.getByRole("alert")).toContainText(
      "Lecture interrompue",
    );
    await expect(moved ? other : opener).toBeFocused();
  });
}

test("Échap pendant la vérification d’un extrait laisse les deux fenêtres ouvertes", async ({
  page,
}) => {
  const { history, trigger } = await documents(page);
  await trigger.press("Enter");
  const opener = history.getByRole("button", { name: excerpt });
  await opener.press("Enter");
  const child = page.getByRole("dialog", {
    name: "Valider un extrait anonymisé",
  });
  await child.getByLabel("Titre générique").fill("Délai de restitution");
  const url = "**/api/cabinet-memory/preview";
  let release!: () => void;
  const pending = new Promise<void>((done) => {
    release = done;
  });
  await page.route(url, async (route) => {
    await pending;
    await route.continue();
  });
  const check = child.getByRole("button", { name: "Vérifier le masquage" });
  try {
    await Promise.all([page.waitForRequest(url), check.click()]);
    await expect(check).toBeDisabled();
    await page.keyboard.press("Escape");
  } finally {
    release();
  }
  await expect(child.getByRole("checkbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
});
