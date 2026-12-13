import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import { PDFDocument } from "pdf-lib";

const headers = { "x-peritumia-client": "local" };
async function pdf(name: string, text: string) {
  const doc = await PDFDocument.create();
  doc.addPage().drawText(text, { size: 11, x: 20, y: 720 });
  return {
    name,
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  };
}
test("Valider un livrable, le remplacer par avenant et retrouver la preuve sur le dossier", async ({
  page,
  context,
}) => {
  const http = context.request;
  const title = "Dossier du contrat suivi";
  const created = await http.post("/api/matters", {
    headers,
    data: { title, client: "SARL Exemple", area: "Contrats" },
  });
  expect(created.ok()).toBe(true);
  const mid = (await created.json()).id;
  await page.goto("/app");
  const matters = page.getByRole("button", {
    name: "Mes dossiers",
    exact: true,
  });
  const menu = page.getByRole("button", {
    name: "Ouvrir le menu",
    exact: true,
  });
  if (!(await matters.isVisible()) && (await menu.isVisible()))
    await menu.click();
  await matters.click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "contrats-signes");
  await page.getByRole("button", { name: "Suivre un contrat signé" }).click();
  const registration = page.getByRole("dialog", {
    name: "Suivre un contrat signé",
  });
  await registration
    .getByLabel("Intitulé du contrat")
    .fill("Maintenance du portail");
  await registration.getByLabel("Responsable du suivi").fill("Cabinet");
  await registration
    .getByLabel("Suivre une reconduction ou un préavis")
    .uncheck();
  await registration
    .getByLabel("Contrat signé (PDF)", { exact: true })
    .setInputFiles(
      await pdf(
        "Maintenance.pdf",
        "Le prestataire doit livrer le rapport au plus tard le 15/09/2020.",
      ),
    );
  await registration
    .getByRole("button", { name: "Enregistrer le suivi" })
    .click();
  await page.getByRole("button", { name: "Obligations et avenants" }).click();
  const tracking = page.getByRole("dialog", { name: "Exécution du contrat" });
  const source = page.getByRole("dialog", { name: "Passages contractuels" });
  const editor = page.getByRole("dialog", {
    name: "Valider une obligation contractuelle",
  });
  const examine = tracking.getByRole("button", {
    name: "Examiner les passages",
  });
  await examine.focus();
  await page.keyboard.press("Enter");
  const manual = source.getByRole("button", {
    name: "Sélectionner un autre passage",
  });
  await manual.focus();
  await page.keyboard.press("Enter");
  await expect(source.getByLabel("Texte à sélectionner")).toBeFocused();
  await expect(manual).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(examine).toBeFocused();
  await page.keyboard.press("Enter");
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 760 });
  await expect(source.getByLabel("Page de l’acte")).toBeVisible();
  expect(
    await source.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await page.setViewportSize(viewport);
  await source
    .getByRole("button", { name: "Préparer le suivi de ce passage" })
    .click();
  await expect(editor.getByLabel("Date d’échéance")).toHaveValue("2020-09-15");
  await editor
    .getByLabel("Intitulé de l’obligation")
    .fill("Rapport périodique");
  await editor.getByLabel("Rappel dans l’application").selectOption("7");
  await expect(
    editor.getByRole("button", { name: "Valider l’obligation" }),
  ).toBeDisabled();
  const reminds = async () =>
    await (
      await http.get("/api/contract-obligations/reminders?today=2026-12-01", {
        headers,
      })
    ).json();
  expect(await reminds()).toHaveLength(0);
  await editor.getByLabel("J’ai vérifié le passage").check();
  await expect(editor.getByText("Brouillon enregistré")).toBeVisible();
  await page.reload();
  await page
    .getByRole("button", {
      name: "Reprendre · Obligation contractuelle · " + title,
    })
    .click();
  await expect(editor.getByLabel("Intitulé de l’obligation")).toHaveValue(
    "Rapport périodique",
  );
  await expect(editor.getByLabel("Rappel dans l’application")).toHaveValue("7");
  await expect(editor.getByLabel("J’ai vérifié le passage")).not.toBeChecked();
  expect(await reminds()).toHaveLength(0);
  await editor.getByLabel("J’ai vérifié le passage").check();
  await editor.getByRole("button", { name: "Valider l’obligation" }).click();
  await expect(
    tracking.getByRole("heading", { name: "Rapport périodique" }),
  ).toBeVisible();
  expect(
    (await reminds()).filter((r: { matterId: string }) => r.matterId === mid),
  ).toHaveLength(1);
  await page.reload();
  await page
    .getByRole("region", { name: "À traiter" })
    .getByRole("button", {
      name: /Obligation contractuelle.*Rapport périodique/,
    })
    .click();
  await expect(
    tracking.getByRole("heading", { name: "Rapport périodique" }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole("button", { name: "Pilotage du cabinet", exact: true })
    .click();
  const dashboard = page.locator(".practice");
  await dashboard.getByRole("button", { name: /^Contrats / }).click();
  await dashboard.getByRole("button", { name: /Rapport périodique/ }).click();
  await expect(
    tracking.getByRole("heading", { name: "Rapport périodique" }),
  ).toBeVisible();
  await tracking.getByRole("button", { name: "Ajouter un avenant" }).click();
  const amend = page.getByRole("dialog", { name: "Ajouter un avenant signé" });
  await amend.getByLabel("Date de signature de l’avenant").fill("2026-01-03");
  await amend
    .getByLabel("Avenant signé (PDF)")
    .setInputFiles(
      await pdf(
        "Avenant.pdf",
        "Le prestataire devra livrer le bilan au plus tard le 20 octobre 2026.",
      ),
    );
  await amend.getByRole("button", { name: "Enregistrer l’avenant" }).click();
  await tracking
    .locator(".contract-document")
    .filter({ hasText: "Avenant.pdf" })
    .getByRole("button")
    .click();
  await source
    .getByRole("button", { name: "Préparer le suivi de ce passage" })
    .click();
  await editor.getByLabel("Intitulé de l’obligation").fill("Bilan final");
  await editor
    .getByLabel("Obligation modifiée par cet avenant")
    .selectOption({ label: "Rapport périodique" });
  await editor.getByLabel("Rappel dans l’application").selectOption("1");
  await editor.getByLabel("J’ai vérifié le passage").check();
  await editor.getByRole("button", { name: "Valider l’obligation" }).click();
  const revised = tracking
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "Bilan final" }) });
  await revised.getByRole("button", { name: /Ouvrir le passage/ }).click();
  await expect(source.locator("mark")).toHaveText(/20 octobre 2026/);
  await source
    .getByRole("button", { name: "Retour au suivi du contrat" })
    .click();
  await revised.getByRole("button", { name: "Consigner l’exécution" }).click();
  const proof = page.getByRole("dialog", { name: "Consigner l’exécution" });
  await proof.getByLabel("Date d’exécution").fill("2026-01-04");
  await proof
    .getByLabel("Diligence ou livrable réalisé")
    .fill("Bilan accepté par le client.");
  await proof
    .getByLabel("Justificatif PDF")
    .setInputFiles(
      await pdf(
        "Reception.pdf",
        "Le client confirme la bonne reception du bilan final.",
      ),
    );
  await proof.getByLabel("Confirmer l’exécution complète").check();
  await proof.getByRole("button", { name: "Enregistrer l’exécution" }).click();
  await expect(revised).toContainText("Exécutée");
  await expect(revised).toContainText("Bilan accepté par le client.");
  const download = page.waitForEvent("download");
  await revised.getByRole("button", { name: "Reception.pdf" }).click();
  expect((await download).suggestedFilename()).toBe("Reception.pdf");
  expect(await reminds()).toHaveLength(0);
  const after = await http.get("/api/practice-dashboard", { headers });
  expect(after.ok()).toBe(true);
  expect((await after.json()).actions).toHaveLength(0);
});
