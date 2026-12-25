import { cabinetTest as test, expect, register } from "./fixtures";

test("Partager une version Word privée crée une copie lisible sans l’historique de l’original", async ({
  page,
  browser,
  baseURL,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const author = page.request;
  const reader = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const email = `lecture-${crypto.randomUUID()}@example.test`;
    const invite = await author.post("/api/account/invitations", {
      headers,
      data: { email, role: "reader" },
    });
    expect(invite.ok()).toBe(true);
    await register(reader.request, {
      email,
      invitation: (await invite.json()).token,
    });
    const matter = await author.post("/api/matters", {
      headers,
      data: {
        title: "Dossier partagé",
        client: "Client fictif",
        area: "Civil",
        visibility: "team",
      },
    });
    expect(matter.ok(), await matter.text()).toBe(true);
    const matterId = (await matter.json()).id;
    const draft = {
      id: crypto.randomUUID(),
      title: "Note de synthèse",
      matterId: "",
    };
    for (const text of ["Note de travail privée", "Conclusion validée"]) {
      const saved = await author.post("/api/drafts", {
        headers,
        data: { ...draft, html: `<p>${text}</p>` },
      });
      expect(saved.ok(), await saved.text()).toBe(true);
    }

    await page.goto("/app");
    await page
      .getByRole("button", { name: "Mes documents", exact: true })
      .click();
    await page.getByRole("button", { name: "Ouvrir Note de synthèse" }).click();
    const destination = page.getByLabel("Dossier du document");
    const sharing = page.getByRole("dialog", { name: "Partager le document" });
    const clausier = page.getByRole("button", {
      name: "Clausier",
      exact: true,
    });
    for (const moved of [false, true]) {
      const error = "Lecture du partage impossible " + (moved ? "B" : "A");
      await page.route(
        "**/api/office/drafts/*/sharing?matterId=*",
        async (route) => {
          if (moved) await page.locator(".assistant-toggle").focus();
          await route.fulfill({ status: 503, json: { error } });
        },
        { times: 1 },
      );
      await destination.focus();
      await destination.selectOption(matterId);
      await expect(page.getByRole("alert")).toContainText(error);
      await expect(sharing).toBeHidden();
      await expect(destination).toHaveValue("");
      await expect(
        moved ? page.locator(".assistant-toggle") : destination,
      ).toBeFocused();
    }
    for (const close of ["Échap", "Annuler"]) {
      await destination.focus();
      await destination.selectOption(matterId);
      await expect(sharing).toBeVisible();
      if (close === "Échap") await page.keyboard.press("Escape");
      else await sharing.getByRole("button", { name: close }).press("Enter");
      await expect(sharing).toBeHidden();
      await expect(destination).toHaveValue("");
      await expect(destination).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(clausier).toBeFocused();
    }
    await destination.selectOption(matterId);
    await expect(
      sharing.getByLabel("Version à copier").locator("option:checked"),
    ).toHaveText(/Version 2/);
    await expect(sharing.getByRole("checkbox")).not.toBeChecked();
    const result = page.waitForResponse(
      (r) => r.url().endsWith("/sharing") && r.request().method() === "POST",
    );
    await sharing.getByRole("button", { name: "Créer la copie" }).click();
    const copy = await (await result).json();
    expect(copy.id).toBeTruthy();
    expect(copy.id).not.toBe(draft.id);
    await expect(sharing).toHaveCount(0);
    const versions = async (id: string) =>
      reader.request.get(`/api/office/drafts/${id}/versions`, { headers });
    expect((await versions(draft.id)).status()).toBe(404);
    const history = await (await versions(copy.id)).json();
    expect(history).toHaveLength(1);
    const preview = await reader.request.get(
      `/api/office/drafts/${copy.id}/versions/${history[0].id}`,
      { headers },
    );
    expect((await preview.json()).text.trim()).toBe("Conclusion validée");
  } finally {
    await reader.close();
  }
});
