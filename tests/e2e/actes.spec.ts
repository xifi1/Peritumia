import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import { cabinetTest as test, expect, type Page } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

const headers = { "x-peritumia-client": "local" };
async function seed(page: Page) {
  const http = page.context().request;
  const matter = await http.post("/api/matters", {
    headers,
    data: {
      title: "Contrat à étudier",
      area: "Contrats",
      client: "Client fictif",
      visibility: "private",
    },
  });
  expect(matter.ok()).toBe(true);
  const mid = (await matter.json()).id;
  const draft = await http.post("/api/drafts", {
    headers,
    data: {
      matterId: mid,
      title: "Maintenance annuelle",
      html: "<p>Le préavis est de 90 jours.</p><p>Le tarif est de 500 €.</p>",
    },
  });
  expect(draft.ok()).toBe(true);
  return { mid, draftId: (await draft.json()).id, http };
}
test("Négociation dans Word · position, repli et révision suivie", async ({
  page,
}) => {
  test.skip(
    process.env.CLAUSE_OFFICE_TEST !== "1",
    "Serveur Euro-Office de test requis.",
  );
  test.setTimeout(180000);
  const { mid, draftId, http } = await seed(page);
  const setup = await http.post("/api/matters/" + mid + "/reviews", {
    headers,
    data: {
      action: "rules",
      policy: 0,
      rules: [
        {
          id: randomUUID(),
          title: "Préavis",
          terms: "préavis",
          mode: "time",
          preferred: "30 jours",
          fallback: "60 jours",
          clause: null,
        },
      ],
    },
  });
  expect(setup.ok(), await setup.text()).toBe(true);
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page
    .locator(".document-preview")
    .filter({ hasText: "Maintenance annuelle" })
    .click();
  await expect(
    page.getByText("Euro-Office connecté", { exact: true }),
  ).toBeVisible({ timeout: 90000 });
  const launch = page.getByRole("button", { name: "Négocier les clauses" });
  await expect(launch).toBeEnabled({ timeout: 30000 });
  await launch.click();
  const dialog = page.getByRole("dialog", { name: "Négocier les clauses" });
  await expect(dialog.getByText(/Hors règle/)).toBeVisible();
  await dialog
    .getByRole("button", { name: "Préparer une réponse" })
    .first()
    .click();
  await expect(dialog.getByLabel("Réponse proposée")).toHaveValue(
    "Le préavis est de 30 jours.",
  );
  await dialog.getByRole("button", { name: "Repli · 60 jours" }).click();
  await dialog.getByLabel("Motif et marge").fill("Motif interne fictif");
  await expect(dialog.getByText("Brouillon enregistré")).toBeVisible();
  await dialog
    .getByRole("button", { name: "Enregistrer et proposer dans Word" })
    .click();
  await expect(dialog.getByText(/Révision proposée dans Word/)).toBeVisible({
    timeout: 15000,
  });
  await page.keyboard.press("Escape");
  const points = await (
    await http.get("/api/drafts/" + draftId + "/negotiations", { headers })
  ).json();
  expect(points[0]).toMatchObject({
    request: "Le préavis est de 90 jours.",
    response: "Le préavis est de 60 jours.",
  });
  expect(points[0].mandate).toContain("Motif interne fictif");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter en Word" }).click();
  const doc = await JSZip.loadAsync(
    await readFile(await (await pending).path()),
  );
  const xml = await doc.file("word/document.xml")!.async("string");
  expect(xml).toContain("<w:ins ");
  expect(xml).toContain("<w:del ");
  expect(xml).toContain("60 jours");
  expect(xml).not.toContain("Motif interne fictif");
});

test("Signature locale sur téléphone, contrôle de la preuve et comparaison de l’avenant", async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  const { mid, http } = await seed(page);
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Contrat à étudier/ }).click();
  await openMatterSection(page, "client");
  await page
    .getByRole("button", { name: "Espace client", exact: true })
    .click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("button", { name: "Créer un accès client" }).click();
  await dlg.getByRole("checkbox", { name: /Maintenance annuelle/ }).check();
  await dlg.getByLabel(/Statut de Maintenance/).selectOption("final");
  await dlg.getByRole("checkbox", { name: /J’ai contrôlé/ }).check();
  await dlg.getByRole("button", { name: "Publier la sélection" }).click();
  const url = await dlg.getByLabel("Lien de l’espace client").inputValue(),
    code = await dlg.getByLabel("Code de l’espace client").inputValue();
  await dlg.getByRole("button", { name: /J’ai conservé/ }).click();
  await dlg.getByText(/Demander une signature ·/).click();
  const preview = page.waitForEvent("download");
  await dlg
    .getByRole("button", { name: "Télécharger le PDF à vérifier" })
    .click();
  const previewBytes = await readFile(await (await preview).path());
  let proofBytes: Buffer;
  await dlg.getByLabel(/J’ai vérifié le PDF/).check();
  await dlg
    .getByRole("button", { name: "Publier la demande de signature" })
    .click();
  await expect(dlg.getByText(/Signature en attente ·/)).toBeVisible();
  const client = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 375, height: 812 },
  });
  try {
    const p = await client.newPage();
    await p.goto(url);
    await p.getByLabel("Code d’accès").fill(code);
    await p.getByRole("button", { name: "Ouvrir mon espace" }).click();
    const pdf = p.waitForEvent("download");
    await p
      .getByRole("button", { name: "Télécharger le PDF à signer" })
      .click();
    const signedPdf = await (await pdf).path();
    expect((await readFile(signedPdf)).equals(previewBytes)).toBe(true);
    await p.getByLabel("Vos prénom et nom").fill("Éva Exemple");
    await expect(p.getByText(/Nom chiffré dans cet onglet/)).toBeVisible();
    expect(
      await p.evaluate(() => JSON.stringify(sessionStorage)),
    ).not.toContain("Éva Exemple");
    await p.getByLabel(/J’ai lu le PDF/).check();
    await p.reload();
    await p.getByLabel("Code d’accès").fill(code);
    await p.getByRole("button", { name: "Ouvrir mon espace" }).click();
    await p
      .getByRole("button", { name: "Télécharger le PDF à signer" })
      .click();
    await expect(p.getByLabel("Vos prénom et nom")).toHaveValue("Éva Exemple");
    await expect(p.getByLabel(/J’ai lu le PDF/)).not.toBeChecked();
    await p.getByLabel(/J’ai lu le PDF/).check();
    p.once("dialog", (d) => d.accept());
    await p.getByRole("button", { name: "Signer ce PDF" }).click();
    await expect(p.getByText(/Signature reçue le/)).toBeVisible();
    expect(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    const proof = p.waitForEvent("download");
    await p.getByRole("button", { name: "Télécharger la preuve" }).click();
    const signedProof = await (await proof).path();
    proofBytes = await readFile(signedProof);
    await dlg.getByRole("button", { name: "Actualiser les échanges" }).click();
    await expect(dlg.getByText(/Signé · Maintenance/)).toBeVisible();
    await dlg.getByText(/Vérifier un PDF et sa preuve/).click();
    await dlg.getByLabel("PDF d’origine").setInputFiles(signedPdf);
    await dlg.getByLabel("Preuve JSON").setInputFiles(signedProof);
    await dlg
      .getByRole("button", { name: "Vérifier les deux fichiers" })
      .click();
    await expect(dlg.getByText(/PDF et signature concordants/)).toBeVisible();
    await dlg
      .getByRole("button", { name: "Ajouter aux contrats signés" })
      .click();
    await expect(dlg.getByText(/Suivi ajouté/)).toBeVisible({ timeout: 20000 });
  } finally {
    await client.close();
  }
  await page.keyboard.press("Escape");
  const path = "/api/matters/" + mid + "/signed-contracts";
  const [contract] = await (await http.get(path, { headers })).json();
  const pdf = await PDFDocument.create();
  pdf
    .addPage()
    .drawText("Le préavis est de 45 jours.", { x: 22, y: 700, size: 12 });
  const amendment = await http.post(
    path + "/" + contract.id + "/tracking/amendments",
    {
      headers,
      multipart: {
        meta: JSON.stringify({ id: randomUUID(), date: "2025-02-20" }),
        file: {
          name: "avenant.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from(await pdf.save()),
        },
      },
    },
  );
  expect(amendment.ok(), await amendment.text()).toBe(true);
  await openMatterSection(page, "contrats-signes");
  await page
    .getByRole("button", { name: "Comparer les contrats et avenants" })
    .click();
  await dlg.getByRole("button", { name: "Analyser les actes" }).click();
  await dlg
    .getByRole("button", { name: /Valeurs divergentes/ })
    .click({ timeout: 30000 });
  await expect(dlg.getByText("Le préavis est de 45 jours.")).toBeVisible();
  await dlg.getByRole("button", { name: "Retenir ce passage" }).last().click();
  await expect(
    dlg.getByText("Passage retenu pour cette analyse."),
  ).toBeVisible();
  await dlg.getByRole("button", { name: "Retour au tableau" }).click();
  await expect(dlg.getByRole("button", { name: /45 jours/ })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 720 });
  expect(await dlg.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  );
  await dlg.getByLabel("Thème du tableau").selectOption({ label: "Préavis" });
  await expect(dlg.getByRole("columnheader")).toHaveCount(2);
  await expect(dlg.getByRole("button", { name: /45 jours/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await openMatterSection(page, "gestion");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Clôturer le dossier").click();
  await button("Confirmer la clôture").click();
  await expect(button("Rouvrir le dossier")).toBeVisible();
  await openMatterSection(page, "client");
  await button("Espace client").click();
  await expect(dlg.getByText(/Signé · Maintenance/)).toBeVisible();
  await expect(button("Créer un accès client")).toHaveCount(0);
  for (const [label, expected] of [
    ["Télécharger le PDF", previewBytes],
    ["Preuve de signature", proofBytes],
  ] as const) {
    const pending = page.waitForEvent("download");
    await dlg.getByRole("button", { name: label, exact: true }).click();
    expect(
      (await readFile(await (await pending).path())).equals(expected),
    ).toBe(true);
  }
});
