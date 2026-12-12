import { openMatterSection } from "./matter-navigation";
import { cabinetTest as test, expect } from "./fixtures";
import { readFile } from "node:fs/promises";
test("Ouvrir sur pièce, retrouver un passage, classer un message, valider une échéance et exporter les dates", async ({
  page,
  context,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const title = "Cimes Alizé / Démo Rivage";
  const headers = { "x-peritumia-client": "local" };
  const content = [
    "Tribunal de commerce de Paris",
    "RG n° 26/18294",
    "Demandeur : Cimes Alizé",
    "Contre : Démo Rivage",
    "SIREN : 552 100 554",
    "Rupture du contrat pour défaut de livraison",
    "Audience le 15 avril 2027",
    "Pièce 2 : Facture initiale",
  ].join("\n");
  await page.goto("/app");
  await button("Mes dossiers").click();
  await button("Nouveau dossier").click();
  const dlg = page.getByRole("dialog");
  await dlg.getByText("Préremplir depuis un document").click();
  await dlg
    .locator("input[type=file]")
    .setInputFiles({
      name: "assignation.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(content),
    });
  await expect(dlg.getByLabel("Intitulé du dossier")).toHaveValue(title);
  await expect(dlg.getByLabel("Numéro de RG")).toHaveValue("26/18294");
  await expect(dlg.getByLabel("Matière")).toHaveValue("Droit commercial");
  await dlg.getByRole("checkbox", { name: /15\/04\/2027/ }).check();
  await dlg.getByRole("checkbox", { name: /Facture initiale/ }).check();
  const created = page.waitForResponse((r) =>
    r.url().endsWith("/api/matters/from-document"),
  );
  await button("Créer le dossier").click();
  const response = await created;
  expect(response.ok(), await response.text()).toBe(true);
  const matter = await response.json();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/RG 26\/18294/)).toBeVisible();
  await openMatterSection(page, "echeances");
  await expect(
    page.getByRole("region", { name: "Échéances du dossier" }),
  ).toContainText("15 avril 2027");
  await page.keyboard.press("Control+k");
  await dlg.getByLabel("Texte à retrouver").fill("defaut livraison");
  await expect(
    dlg.getByRole("button", { name: /assignation.txt/ }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await dlg.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBeTruthy();
  await dlg.getByRole("button", { name: /assignation.txt/ }).click();
  await expect(dlg).toContainText("livraison");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 940 });
  await button("Mes dossiers").click();
  await page.setViewportSize({ width: 360, height: 800 });
  const directory = page.getByRole("navigation", { name: "Vues des dossiers" });
  const search = page.getByRole("textbox", { name: "Rechercher un dossier" });
  const row = page.getByRole("button", { name: /Cimes Alizé.*Démo Rivage/ });
  await search.fill("alize paris RG 26/18294");
  await expect(row).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await directory.getByRole("button", { name: "Échéancier" }).click();
  await expect(search).toHaveCount(0);
  await directory
    .getByRole("button", { name: "Dossiers", exact: true })
    .click();
  await expect(search).toHaveValue("alize paris RG 26/18294");
  await search.fill("RG 26/99999");
  await expect(row).toHaveCount(0);
  await button("Effacer la recherche").click();
  await expect(search).toBeFocused();
  await expect(row).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 940 });
  await button("Classer un message").click();
  const email = [
    "From: client@example.test",
    "To: avocat@example.test",
    "Subject: Dossier " + matter.reference,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "",
    "Merci de transmettre la facture avant le 25/05/2027.",
  ].join("\r\n");
  await dlg
    .locator("input[type=file]")
    .setInputFiles({
      name: "question.eml",
      mimeType: "message/rfc822",
      buffer: Buffer.from(email),
    });
  await dlg.getByRole("button", { name: /Cimes Alizé.*référence/ }).click();
  await expect(dlg.getByLabel("Dossier de destination")).toHaveValue(matter.id);
  await expect(dlg.getByLabel("Proposition de réponse")).toHaveValue(
    /transmettre la facture/,
  );
  await button("Confirmer le classement").click();
  await page.getByRole("button", { name: /Préparer une échéance/ }).click();
  const deadline = page.getByRole("dialog", { name: "Nouvelle échéance" });
  await deadline
    .getByLabel("Intitulé de l’échéance")
    .fill("Vérifier la facture");
  await button("Confirmer l’échéance").click();
  await button("Ouvrir le dossier").click();
  await openMatterSection(page, "echeances");
  await expect(
    page.getByRole("region", { name: "Échéances du dossier" }),
  ).toContainText("Vérifier la facture");
  const dates = await context.request.get(
    "/api/matters/" + matter.id + "/deadlines",
    { headers },
  );
  expect(await dates.json()).toHaveLength(2);
  await button("Mes dossiers").click();
  await button("Échéancier").click();
  await page.getByText("Agenda Outlook ou Google Calendar").click();
  const download = page.waitForEvent("download");
  await button("Télécharger l’agenda (.ics)").click();
  const body = await readFile(await (await download).path(), "utf8");
  expect(body).toContain("20270525");
  expect(body).toContain("20270415");
  expect(body).not.toMatch(/Cimes|facture|Rivage|18294/);
});
