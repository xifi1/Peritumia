import { openMatterSection } from "./matter-navigation";
import { test, expect, type APIRequestContext } from "@playwright/test";
import { register } from "./fixtures";
const headers = { "x-peritumia-client": "local" };
async function call(
  api: APIRequestContext,
  url: string,
  data?: unknown,
  status?: number,
) {
  const response = data
    ? await api.post("/api" + url, { headers, data })
    : await api.get("/api" + url, { headers });
  if (status) {
    expect(response.status(), url).toBe(status);
    return;
  }
  expect(
    response.ok(),
    url + " " + (response.ok() ? "" : await response.text()),
  ).toBeTruthy();
  return response.json();
}
test("Dossier restreint, double visa et procédure attribuée à un collègue", async ({
  browser,
  page,
  baseURL,
}) => {
  const owner = page.request;
  const me = (
    await register(owner, {
      name: "Carole",
      kind: "team",
      workspaceName: "Cabinet des Glycines",
    })
  ).identity.user.id;
  const contexts = await Promise.all(
    [0, 1, 2].map(() => browser.newContext({ baseURL })),
  );
  try {
    const ids: string[] = [];
    for (const [i, name] of ["Antoine", "Jeanne", "Martine"].entries()) {
      const email = crypto.randomUUID() + "@example.test";
      const invite = await call(owner, "/account/invitations", {
        email,
        role: "editor",
      });
      ids.push(
        (
          await register(contexts[i].request, {
            name,
            email,
            invitation: invite.token,
          })
        ).identity.user.id,
      );
    }
    const [a, b, c] = contexts.map((ctx) => ctx.request);
    const m = await call(owner, "/matters", {
      title: "Recouvrement Glycines",
      visibility: "team",
      client: "Glycines",
      area: "Civil",
    });
    const mid = "/matters/" + m.id;
    const doc = await call(owner, "/drafts", {
      matterId: m.id,
      title: "Lettre initiale",
      html: "<p>Confidentiel</p>",
    });
    const base = "/office/drafts/" + doc.id;
    const version = (await call(owner, base + "/versions"))[0].id;
    const prefix = base + "/versions/" + version;
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Mes dossiers", exact: true })
      .click();
    await page.getByRole("button", { name: /Recouvrement Glycines/ }).click();
    await openMatterSection(page, "gestion");
    await page
      .getByRole("button", { name: "Confidentialité du dossier" })
      .click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Limiter l’accès").check();
    await d.getByLabel(/Antoine/).check();
    await d.getByLabel(/Jeanne/).check();
    await d.getByLabel("Responsable des exports").selectOption(me);
    await d.getByLabel("Exiger deux visas").check();
    await d.getByLabel("Connexions autorisées").selectOption("none");
    await d.getByRole("button", { name: "Enregistrer les règles" }).click();
    await expect(d.getByRole("status")).toContainText("Règles enregistrées");
    await page.keyboard.press("Escape");
    await expect(d).toHaveCount(0);
    expect((await call(c, "/state")).matters).toHaveLength(0);
    await call(c, mid + "/policy", undefined, 404);
    await call(c, mid + "/procedures", undefined, 404);
    await call(c, base + "/versions", undefined, 404);
    const policy = (await call(owner, mid + "/policy")).policy;
    expect(policy.members.sort()).toEqual([me, ids[0], ids[1]].sort());
    await call(a, mid + "/policy", policy, 403);
    await call(owner, mid + "/policy", { ...policy, revision: 0 }, 409);
    await call(
      a,
      "/chat/preview",
      {
        provider: "openai",
        model: "simule",
        task: "Analyse",
        messages: [{ role: "user", content: "Tester" }],
        temporary: true,
        guided: false,
        matterId: m.id,
        pieceIds: [],
        temporaryPieces: [],
      },
      403,
    );
    const ask = (reviewerId: string, status?: number) =>
      call(
        owner,
        prefix + "/approvals",
        { id: crypto.randomUUID(), reviewerId },
        status,
      );
    await ask(ids[2], 400);
    const one = await ask(ids[0]);
    await ask(ids[1], 409);
    await call(a, prefix + "/approvals/" + one.id, { state: "approved" });
    await call(owner, prefix + "/docx", undefined, 403);
    await ask(ids[0], 409);
    const two = await ask(ids[1]);
    await call(b, prefix + "/approvals/" + two.id, { state: "approved" });
    await call(b, prefix + "/docx", undefined, 403);
    expect(
      (await owner.get("/api" + prefix + "/docx", { headers })).status(),
    ).toBe(200);
    expect(
      (await call(owner, mid + "/policy")).audit.some((e: { event: string }) =>
        e.event.includes("Export autorisé"),
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "Procédures", exact: true }).click();
    await d.getByLabel(/Vérifier les conflits/).selectOption(ids[0]);
    await d.getByRole("button", { name: "Démarrer la procédure" }).click();
    await expect(
      d.getByRole("combobox", { name: "Responsable", exact: true }),
    ).toHaveValue(ids[0]);
    await expect(d.getByRole("status")).toContainText("Procédure enregistrée");
    const step = (await call(a, "/pending-actions")).find(
      (s: { kind: string }) => s.kind === "procedure",
    );
    const action = { id: step.id, revision: 1, action: "validate" };
    await call(owner, mid + "/procedures", action, 403);
    await call(a, mid + "/procedures", action);
    await call(a, mid + "/procedures", action, 409);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Procédures", exact: true }).click();
    await d.getByRole("button", { name: "Ajouter au suivi client" }).click();
    await expect(d.getByText(/Confirmez la réception/)).toBeVisible();
    expect((await call(owner, mid + "/client")).requests[0].label).toEqual(
      "Facture impayée",
    );
    await call(owner, mid + "/temporary-export", {}, 403);
    await call(owner, mid + "/transfer", { matterId: "" }, 403);
    if (process.env.CLAUSE_OFFICE_TEST === "1") {
      test.setTimeout(150000);
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Mes documents", exact: true })
        .click();
      await page
        .locator(".document-preview")
        .filter({ hasText: doc.title })
        .click();
      await expect(
        page.getByText("Euro-Office connecté", { exact: true }),
      ).toBeVisible({ timeout: 90000 });
      await page
        .frameLocator(".office-frame iframe")
        .locator("#area_id")
        .focus();
      await page.keyboard.insertText("Nouvelle version restreinte. ");
      await page
        .getByRole("button", { name: "Enregistrer", exact: true })
        .click();
      await expect(
        page.getByText("Document enregistré", { exact: true }),
      ).toBeVisible({ timeout: 45000 });
      const head = (await call(owner, base + "/versions"))[0];
      expect(head.id).not.toEqual(version);
      expect((await call(owner, base + "/versions/" + head.id)).text).toContain(
        "Nouvelle version restreinte",
      );
      await expect(
        page.getByRole("button", { name: "Exporter en Word" }),
      ).toBeDisabled();
      await call(
        owner,
        base + "/versions/" + head.id + "/docx",
        undefined,
        403,
      );
    }
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});
