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
  await setup(page);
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
  await modal.getByRole("button", { name: "Lancer la procédure" }).click();
  await modal.getByRole("button", { name: "Voir les procédures" }).click();
  await expect(page.getByRole("dialog")).toContainText("Vérifier les conflits");
  await inspect(page, "procedure-mobile");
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
