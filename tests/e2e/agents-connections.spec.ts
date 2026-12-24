import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect, type Page } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
const headers = { "x-peritumia-client": "local" };
async function setup(page: Page) {
  const api = page.context().request;
  const res = await api.post("/api/matters", {
    headers,
    data: {
      title: "Suivi des livraisons",
      client: "Client fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(res.ok(), await res.text()).toBe(true);
  const m = await res.json();
  const imported = await api.post("/api/import", {
    headers,
    multipart: {
      matterId: m.id,
      file: {
        name: "reception.md",
        mimeType: "text/markdown",
        buffer: Buffer.from("Livraison contestée, facture à vérifier."),
      },
    },
  });
  expect(imported.ok(), await imported.text()).toBe(true);
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  return m;
}
async function inspect(page: Page, name: string) {
  const box = page.locator('[role="dialog"]:visible, dialog[open]').last();
  const visible = (await box.count())
    ? box
    : page.locator(".connect-panel[open]").last();
  await expect(visible).toBeVisible();
  await expect
    .poll(() => visible.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1);
  if (process.env.PERITUMIA_CAPTURE)
    await page.screenshot({
      path: process.env.PERITUMIA_CAPTURE + "/" + name + ".png",
      animations: "disabled",
    });
}
test("Gestion · créer un agent, reprendre la saisie, analyser puis ouvrir la procédure", async ({
  page,
}) => {
  const matter = await setup(page);
  await page.getByRole("button", { name: /Suivi des livraisons/ }).click();
  await openMatterSection(page, "gestion");
  const open = page.getByRole("button", {
    name: "Automatisations",
    exact: true,
  });
  await open.click();
  const modal = page.getByRole("dialog", {
    name: "Automatisations du dossier",
  });
  await modal.getByRole("button", { name: "Créer un agent" }).click();
  const name = modal.getByLabel("Nom de l’agent");
  await name.fill("Relire les factures");
  await modal.getByLabel(/Mots ou expressions/).fill("facture");
  await modal.getByLabel("Suite à donner").selectOption("recouvrement");
  await modal
    .getByLabel(/Consigne en tête/)
    .fill("Examiner {{nombre}} pièce(s) de {{client}}.");
  await expect(modal.getByText("Brouillon enregistré")).toBeVisible();
  await inspect(page, "agent-creation");
  await page.keyboard.press("Escape");
  await open.click();
  await modal.getByRole("button", { name: "Créer un agent" }).click();
  await expect(name).toHaveValue("Relire les factures");
  await page.setViewportSize({ width: 360, height: 800 });
  await inspect(page, "agent-mobile");
  await modal.getByRole("button", { name: "Activer l’agent" }).click();
  await modal.getByRole("button", { name: "Modifier", exact: true }).click();
  await modal.getByLabel("Nom de l’agent").fill("Factures à relire");
  await modal
    .getByRole("button", { name: "Enregistrer les modifications" })
    .click();
  await expect(modal).toContainText("Factures à relire");
  await modal.getByRole("button", { name: "Analyser maintenant" }).click();
  await expect(modal).toContainText("Examiner 1 pièce(s) de Client fictif.");
  await inspect(page, "agent-resultat");
  await modal
    .getByRole("button", { name: "Lancer la procédure" })
    .press("Enter");
  const see = modal.getByRole("button", { name: "Voir les procédures" });
  await expect(see).toBeFocused();
  // A second run of the same template must not steal the link from the report.
  const url = "/api/matters/" + matter.id + "/procedures";
  const { runs } = await (await page.request.get(url, { headers })).json();
  expect(runs).toHaveLength(1);
  const { plan, assignments } = runs[0];
  const started = await page.request.post(url, {
    headers,
    data: {
      action: "start",
      id: randomUUID(),
      template: plan.id,
      revision: plan.revision,
      assignments,
    },
  });
  expect(started.ok()).toBe(true);
  await see.press("Enter");
  const procedures = page.getByRole("dialog", {
    name: "Procédures du dossier",
  });
  await expect(procedures).toContainText("Vérifier les conflits");
  await expect(procedures.locator(".control-run")).toHaveCount(2);
  await expect(procedures.getByLabel(/Note de suivi/).last()).toBeFocused();
  await inspect(page, "procedure-mobile");
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
});
test("Automatisations · conserver le clavier et retirer le brouillon de l’agent supprimé", async ({
  page,
}) => {
  const matter = await setup(page);
  const modal = page.getByRole("dialog", {
    name: "Automatisations du dossier",
  });
  const button = (name: string) =>
    modal.getByRole("button", { name, exact: true });
  const name = modal.getByLabel("Nom de l’agent");
  const row = modal.locator("article.control-run");
  const saved = modal.getByText("Brouillon enregistré");
  const focus = async (target: ReturnType<typeof button>) => {
    await expect(modal.locator(".agent-body")).toHaveAttribute(
      "aria-busy",
      "false",
    );
    await expect(target).toBeFocused();
    await expect(target).toBeInViewport();
  };
  const press = async (label: string) => {
    await expect(button(label)).toBeEnabled();
    await button(label).press("Enter");
  };
  await page.getByRole("button", { name: /Suivi des livraisons/ }).click();
  await openMatterSection(page, "gestion");
  const launcher = page.getByRole("button", {
    name: "Automatisations",
    exact: true,
  });
  await launcher.press("Enter");
  await press("Créer un agent");
  await focus(name);
  await press("Retour");
  await focus(button("Créer un agent"));
  await press("Créer un agent");
  await focus(name);
  await name.fill("Factures reçues");
  await modal.getByLabel("Fréquence").selectOption("daily");
  await modal.getByLabel(/Mots ou expressions/).fill("facture");
  await modal.getByLabel(/Consigne en tête/).fill("{{nombre}} pièce à relire");
  await expect(saved).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(launcher).toBeFocused();

  await page.setViewportSize({ width: 320, height: 844 });
  await page.reload();
  const index = page.getByRole("region", { name: "Reprendre mon travail" });
  const resume = index.getByRole("button", {
    name: /^Reprendre · Agent du dossier · Suivi des livraisons/,
  });
  await resume.press("Enter");
  await expect(name).toHaveValue("Factures reçues");
  await expect(modal.getByLabel("Fréquence")).toHaveValue("daily");
  await focus(name);
  await inspect(page, "agent-reprise-clavier");
  await press("Activer l’agent");
  await expect(row).toContainText("Factures reçues · Actif");
  await focus(button("Créer un agent"));
  await page.keyboard.press("Tab");
  await focus(button("Actualiser"));
  const reloaded = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === `/api/matters/${matter.id}/agents` &&
      r.request().method() === "GET",
  );
  await press("Actualiser");
  expect((await reloaded).ok()).toBe(true);
  await focus(button("Actualiser"));
  await press("Modifier");
  await focus(name);
  await press("Retour");
  await focus(button("Modifier"));
  await press("Suspendre");
  await focus(button("Reprendre"));
  await page.keyboard.press("Tab");
  await focus(button("Modifier"));
  await press("Modifier");
  await focus(name);
  await expect(modal.locator("form")).toContainText(/restera en pause/i);
  await name.fill("Factures à relire");
  await press("Enregistrer les modifications");
  await expect(row).toContainText("Factures à relire · En pause");
  await focus(button("Modifier"));
  await press("Reprendre");
  await focus(button("Suspendre"));
  await press("Analyser maintenant");
  await expect(row).toContainText("1 pièce à relire");
  await focus(button("Analyser maintenant"));
  await press("Marquer comme lu");
  await expect(row).toContainText("Dernier rapport");
  await focus(button("Analyser maintenant"));

  await press("Modifier");
  await name.fill("Modification non validée");
  await expect(saved).toBeVisible();
  await press("Retour");
  await focus(button("Modifier"));
  const { user, workspace } = await (
    await page.request.get("/api/auth/me", { headers })
  ).json();
  const drafts = async () => {
    const response = await page.request.get("/api/input-drafts/index", {
      headers,
      params: { userId: user.id, workspaceId: workspace.id },
    });
    expect(response.ok()).toBe(true);
    const data: { drafts: { matterId: string; key: string }[] } =
      await response.json();
    return data.drafts
      .filter(
        (d) => d.matterId === matter.id && d.key.startsWith("local-agent"),
      )
      .map((d) => d.key);
  };
  expect(await drafts()).toEqual([expect.stringMatching(/^local-agent:/)]);
  page.once("dialog", (dialog) => dialog.accept());
  await press("Supprimer");
  await expect(row).toHaveCount(0);
  await focus(button("Créer un agent"));
  await expect.poll(drafts).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await page.reload();
  await expect(index).toBeVisible();
  await expect(resume).toHaveCount(0);
});

test("Automatisations · revenir au bon agent et respecter un déplacement du clavier", async ({
  page,
}) => {
  const matter = await setup(page);
  await page.getByRole("button", { name: /Suivi des livraisons/ }).click();
  await openMatterSection(page, "gestion");
  await page
    .getByRole("button", { name: "Automatisations", exact: true })
    .press("Enter");
  const modal = page.getByRole("dialog", {
    name: "Automatisations du dossier",
  });
  const name = modal.getByLabel("Nom de l’agent");
  const rows = modal.locator("article.control-run");
  for (const label of ["Factures", "Livraisons"]) {
    await modal.getByRole("button", { name: "Créer un agent" }).press("Enter");
    await name.fill(label);
    await modal.getByRole("button", { name: "Activer l’agent" }).press("Enter");
    await expect(rows.filter({ hasText: label })).toBeVisible();
  }
  const second = rows.nth(1);
  const label = (await second.locator("strong").first().innerText()).split(
    " · ",
  )[0];
  const row = rows.filter({ hasText: label });
  const modify = row.getByRole("button", { name: "Modifier" });
  await modify.press("Enter");
  await expect(name).toHaveValue(label);
  await expect(name).toBeFocused();
  await modal.getByRole("button", { name: "Retour" }).press("Enter");
  await expect(modify).toBeFocused();
  const analyze = row.getByRole("button", { name: "Analyser maintenant" });
  await analyze.press("Enter");
  await expect(row).toContainText("Rapport à lire");
  await expect(analyze).toBeFocused();
  await row.getByRole("button", { name: "Marquer comme lu" }).press("Enter");
  await expect(row).toContainText("Dernier rapport");
  await expect(analyze).toBeFocused();

  const close = modal.getByRole("button", { name: "Fermer" });
  await page.route(
    `**/api/matters/${matter.id}/agents`,
    async (route) => {
      await close.focus();
      await route.continue();
    },
    { times: 1 },
  );
  await row.getByRole("button", { name: "Suspendre" }).press("Enter");
  await expect(row.getByRole("button", { name: "Reprendre" })).toBeEnabled();
  await expect(close).toBeFocused();
});

test("Automatisations · récupérer le texte d’un ancien brouillon dont l’agent est indisponible", async ({
  page,
}) => {
  const matter = await setup(page);
  await page.getByRole("button", { name: /Suivi des livraisons/ }).click();
  await openMatterSection(page, "gestion");
  await page
    .getByRole("button", { name: "Automatisations", exact: true })
    .click();
  const modal = page.getByRole("dialog", {
    name: "Automatisations du dossier",
  });
  const name = modal.getByLabel("Nom de l’agent");
  await modal.getByRole("button", { name: "Créer un agent" }).click();
  await name.fill("Factures");
  await modal.getByRole("button", { name: "Activer l’agent" }).click();
  await modal.getByRole("button", { name: "Modifier" }).click();
  await name.fill("Vérifier la réception");
  await modal.getByLabel(/Mots ou expressions/).fill("bon de livraison");
  await modal.getByLabel(/Consigne en tête/).fill("Comparer les dates.");
  await expect(modal.getByText("Brouillon enregistré")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 320, height: 844 });
  await page.reload();
  // Simulate an older server that retained the edit after deleting its agent.
  await page.route(`**/api/matters/${matter.id}/agents`, async (route) => {
    expect(route.request().method()).toBe("GET");
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), agents: [] },
    });
  });
  const resume = page.getByRole("button", {
    name: /^Reprendre · Agent du dossier/,
  });
  await resume.click();
  const recovered = modal.getByLabel("Texte du brouillon");
  await expect(recovered).toHaveValue(
    /Vérifier la réception[\s\S]*bon de livraison[\s\S]*Comparer les dates\./,
  );
  await expect(recovered).toHaveJSProperty("readOnly", true);
  await expect(recovered).toBeFocused();
  await expect(
    modal.getByRole("button", { name: "Activer l’agent" }),
  ).toHaveCount(0);
  await inspect(page, "agent-brouillon-indisponible");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          if (!value.includes("Comparer les dates.")) throw Error();
        },
      },
    });
  });
  await modal.getByRole("button", { name: "Copier le texte" }).press("Enter");
  await expect(modal.getByText("Texte copié.")).toBeVisible();
  const discard = modal.getByRole("button", { name: "Effacer le brouillon" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await discard.press("Enter");
  await expect(recovered).toHaveValue(/Comparer les dates/);
  page.once("dialog", (dialog) => dialog.accept());
  await discard.press("Enter");
  await expect(recovered).toHaveCount(0);
  await expect(modal.getByRole("button", { name: "Retour" })).toBeFocused();
  await expect(modal.locator(".input-draft")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await page.reload();
  await expect(page.getByText("Aucun brouillon à reprendre.")).toBeVisible();
});

test("Messagerie et agenda · choisir un courriel puis vérifier une date externe avant enregistrement", async ({
  page,
}) => {
  const matter = await setup(page);
  const revision = randomUUID(),
    id = randomUUID();
  const eml = Buffer.from(
    [
      "From: client@example.test",
      "To: bureau@example.test",
      "Subject: Dossier " + matter.reference,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "",
      "Merci de transmettre la facture.",
    ].join("\r\n"),
  ).toString("base64");
  let date = "2027-01-12";
  await page.route("**/api/connections**", (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p.endsWith("/mail"))
      return r.fulfill({
        json: r.request().postDataJSON().id
          ? { eml }
          : {
              messages: [
                {
                  id: "mail-1",
                  subject: "Pièce à contrôler pour le dossier de livraison",
                  from: "client@example.test",
                  date,
                },
              ],
            },
      });
    if (p.endsWith("/calendar"))
      return r.fulfill({
        json: {
          events: [
            {
              id,
              label: "Contrôle des éléments",
              calendar: "a".repeat(64),
              date,
              time: "10:30 · Paris",
            },
          ],
          copied: [],
          more: false,
          eligible: [],
        },
      });
    return r.fulfill({
      json: {
        hosts: ["mail.example.test"],
        microsoft: true,
        outlook: { mail: true, calendar: true, revision },
      },
    });
  });
  await page.getByRole("button", { name: "Classer un message" }).click();
  const box = page.getByRole("dialog", { name: "Classer un message" });
  await box.getByText("Depuis une boîte IMAP ou Outlook").click();
  await box.getByRole("button", { name: "Lire la boîte Outlook" }).click();
  await expect(
    box.getByText("client@example.test", { exact: false }),
  ).toBeVisible();
  await page.setViewportSize({ width: 375, height: 820 });
  await inspect(page, "courrier-mobile");
  await box.getByRole("button", { name: "Examiner ce message" }).click();
  await expect(box).toContainText("Merci de transmettre la facture.");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.getByRole("button", { name: /Suivi des livraisons/ }).click();
  await openMatterSection(page, "echeances");
  await page.getByText("Comparer avec l’agenda Outlook").click();
  const fetchCalendar = page.getByRole("button", {
    name: "Consulter les rendez-vous",
  });
  await fetchCalendar.click();
  await expect(page.getByText("Contrôle des éléments")).toBeVisible();
  await inspect(page, "agenda");
  await page.setViewportSize({ width: 360, height: 800 });
  await inspect(page, "agenda-mobile");
  await page.getByRole("button", { name: "Proposer une échéance" }).click();
  const form = page.getByRole("dialog", { name: "Nouvelle échéance" });
  await expect(form.getByLabel("Date vérifiée sur la pièce")).toHaveValue(date);
  await form.getByRole("button", { name: "Confirmer l’échéance" }).click();
  await expect(page.getByText("Date identique")).toBeVisible();
  date = "2027-01-19";
  await fetchCalendar.click();
  await page
    .getByRole("button", { name: "Examiner le changement de date" })
    .click();
  const edit = page.getByRole("dialog", { name: "Modifier l’échéance" });
  await expect(edit.getByLabel("Date vérifiée sur la pièce")).toHaveValue(date);
  await page.keyboard.press("Escape");
  const rows = await (
    await page
      .context()
      .request.get("/api/matters/" + matter.id + "/deadlines", { headers })
  ).json();
  expect(rows).toHaveLength(1);
  expect(rows[0].dueDate).toBe("2027-01-12");
});
