import { test, expect } from "@playwright/test";
import { register } from "./fixtures";
const headers = { "x-peritumia-client": "local" };
test("Centre de sécurité · suivi, suspension IA et réponse limitée au cabinet", async ({
  page,
  browser,
  baseURL,
}) => {
  page.setDefaultTimeout(7000);
  const other = await browser.newContext({ baseURL });
  try {
    const a = page.request,
      b = other.request;
    const create = { kind: "team", workspaceName: "Cabinet fictif" };
    const me = await register(a, create);
    await register(b, create);
    const post = (route: string, data: unknown) =>
      a.post("/api/" + route, { headers, data });
    const read = async () =>
      await (await a.get("/api/security/center", { headers })).json();
    const initial = await read();
    expect(initial.coverage.admins).toBe(1);
    expect(initial.paused).toBe(false);
    const invite = await post("account/invitations", {
      email: "fictif-" + crypto.randomUUID() + "@example.test",
      role: "reader",
    });
    const invitation = await invite.json();
    const inviteOther = await (
      await b.post("/api/account/invitations", {
        headers,
        data: {
          email: "membre-" + crypto.randomUUID() + "@example.test",
          role: "reader",
        },
      })
    ).json();
    await page.goto("/app");
    await page.getByRole("button", { name: "Paramètres", exact: true }).click();
    await page.getByRole("button", { name: "Sécurité", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Centre de sécurité" }),
    ).toBeVisible();
    const menu = page.getByRole("group", { name: "Vues de sécurité" });
    await menu.getByRole("button", { name: "Contrôles" }).click();
    const list = page.getByRole("group", { name: "Mesures" });
    await expect(list.getByRole("button")).toHaveCount(42);
    await expect(page.getByLabel("Référentiel", { exact: true })).toHaveCount(
      0,
    );
    await expect(page.locator(".sc")).not.toContainText("OWASP");
    const search = page.getByRole("searchbox", {
      name: "Rechercher un contrôle",
    });
    await search.fill("authentification forte");
    await expect(
      list.getByRole("button", { name: /01 · Formation/ }),
    ).toHaveCount(0);
    await list
      .getByRole("button", { name: /13 · Authentification forte/ })
      .click();
    await search.clear();
    await expect(list.getByRole("button")).toHaveCount(42);
    await page
      .getByLabel("Responsable", { exact: true })
      .fill("Responsable de test");
    await page.getByLabel("Référence du justificatif").fill("PV-TEST-1");
    await page
      .getByRole("combobox", { name: "État", exact: true })
      .selectOption("verified");
    await page.getByRole("button", { name: "Enregistrer le suivi" }).click();
    await expect(
      page.getByText("Suivi enregistré.", { exact: true }),
    ).toBeVisible();
    const updated = await read();
    expect(updated.checks[0].id).toBe("13");
    await expect(page.getByText("Mesures vérifiées · 1 sur 42")).toBeVisible();
    expect(
      (
        await post("security/check", { ...updated.checks[0], updated: "" })
      ).status(),
    ).toBe(409);
    await page.setViewportSize({ width: 320, height: 760 });
    for (const name of [
      "Contrôles",
      "Accès et appareils",
      "Journal",
      "IA et incidents",
    ]) {
      await menu.getByRole("button", { name, exact: true }).click();
      await expect(page.locator(".sc")).toBeVisible();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth + 1 &&
            document.querySelector(".sc")!.scrollWidth <=
              document.querySelector(".sc")!.clientWidth + 1,
        ),
        name,
      ).toBeTruthy();
    }
    page.on("dialog", (d) => d.accept());
    await page
      .getByRole("button", { name: "Révoquer les liens et suspendre l’IA" })
      .click();
    await expect(
      page.getByRole("button", { name: "Réactiver les envois IA" }),
    ).toBeVisible();
    expect(
      (await post("auth/invitation", { token: invitation.token })).ok(),
    ).toBe(false);
    expect(
      (await post("auth/invitation", { token: inviteOther.token })).ok(),
    ).toBe(true);
    expect(
      (
        await post("security/respond", {
          action: "resume",
          revision: initial.revision,
          confirmed: true,
        })
      ).status(),
    ).toBe(409);
    const prompt = {
      provider: "openai",
      model: "test",
      task: "test",
      matterId: "",
      messages: [{ role: "user", content: "Texte de test fictif" }],
      guided: false,
      temporary: true,
      pieceIds: [],
    };
    expect((await post("chat/preview", prompt)).status()).toBe(403);
    const elsewhere = await (
      await b.get("/api/security/center", { headers })
    ).json();
    expect(elsewhere.paused).toBe(false);
    expect(elsewhere.checks).toHaveLength(0);
    await page.getByRole("button", { name: "Réactiver les envois IA" }).click();
    await expect(
      page.getByRole("button", {
        name: "Suspendre les envois IA",
        exact: true,
      }),
    ).toBeVisible();
    expect((await post("chat/preview", prompt)).ok()).toBe(true);
    const current = await read();
    const prevented = await post("security/providers", {
      revision: current.revision,
      blocked: ["openai"],
    });
    expect(prevented.status()).toBe(200);
    expect((await post("chat/preview", prompt)).status()).toBe(403);
    expect(
      (await post("chat/preview", { ...prompt, provider: "mistral" })).status(),
    ).toBe(200);
    expect(
      (
        await post("security/providers", {
          revision: current.revision,
          blocked: [],
        })
      ).status(),
    ).toBe(409);
    const report = await (await post("security/report", {})).json();
    expect(report.controls).toHaveLength(42);
    expect(report.checks).toEqual(updated.checks);
    expect(report.controls).not.toContainEqual(
      expect.objectContaining({ id: "A07" }),
    );
    expect(report.intact).toBe(true);
    for (const privateField of [
      me.email,
      me.password,
      me.identity.user.id,
      invitation.token,
      prompt.messages[0].content,
    ])
      expect(JSON.stringify(report)).not.toContain(privateField);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exporter le rapport" }).click();
    expect((await download).suggestedFilename()).toMatch(
      /peritumia-securite-.*\.json/,
    );
  } finally {
    await other.close();
  }
});
test("Dossier confidentiel · seuls les modèles locaux explicitement choisis sont admis", async ({
  page,
}) => {
  const request = page.request;
  await register(request);
  const post = (route: string, data: unknown) =>
    request.post("/api/" + route, { headers, data });
  const matter = await (
    await post("matters", {
      title: "Confidentiel",
      area: "Civil",
      client: "Fictif",
      visibility: "private",
    })
  ).json();
  const path = "matters/" + matter.id + "/policy";
  const { policy } = await (
    await request.get("/api/" + path, { headers })
  ).json();
  expect((await post(path, { ...policy, confidential: true })).status()).toBe(
    403,
  );
  const saved = await (
    await post(path, { ...policy, confidential: true, ai: "none" })
  ).json();
  expect(saved.policy.maskClient).toBe(true);
  const chat = await post("chat/preview", {
    provider: "openai",
    model: "fictif",
    task: "test",
    matterId: matter.id,
    messages: [{ role: "user", content: "Test" }],
    guided: false,
    temporary: true,
    pieceIds: [],
  });
  expect(chat.status()).toBe(403);
});
