import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import mammoth from "mammoth";
import { extractDocument } from "../../server/document-processing";

const headers = { "x-peritumia-client": "local" };
async function sample(text: string) {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText(text);
  return Buffer.from(await pdf.save());
}

test("Deux courriels et une seule pièce imprimée avec les écritures retenues", async ({
  page,
  context,
}) => {
  const api = context.request,
    title = "Audience – dossier fictif";
  const created = await api.post("/api/matters", {
    headers,
    data: { title, client: "Mme A", area: "Civil" },
  });
  expect(created.ok()).toBe(true);
  const mid = (await created.json()).id;
  const draft = {
    matterId: mid,
    title: "Conclusions",
    html: "<p>Version pour l’audience.</p>",
  };
  const first = await api.post("/api/drafts", { headers, data: draft });
  const did = (await first.json()).id;
  expect(
    (
      await api.post("/api/drafts", {
        headers,
        data: { ...draft, id: did, html: "<p>Note de travail ultérieure.</p>" },
      })
    ).ok(),
  ).toBe(true);
  // Six earlier registrations put the invoice at its real docket number, seven.
  for (let i = 1; i <= 6; i++) {
    const file = {
      name: "Note " + i + ".txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Note interne " + i),
    };
    expect(
      (
        await api.post("/api/import", {
          headers,
          multipart: { matterId: mid, file },
        })
      ).ok(),
    ).toBe(true);
  }
  const bytes = await sample(
    "Facture fictive du cabinet pour un montant de 473 euros",
  );
  for (const sender of ["client", "confrere"]) {
    const mail = Buffer.from(
      [
        "From: " + sender + "@example.test",
        "Subject: Facture " + sender,
        "MIME-Version: 1.0",
        'Content-Type: multipart/mixed; boundary="m"',
        "",
        "--m",
        "Content-Type: text/plain",
        "",
        "Facture jointe",
        "--m",
        'Content-Disposition: attachment; filename="Facture.pdf"',
        "Content-Type: application/pdf",
        "Content-Transfer-Encoding: base64",
        "",
        bytes.toString("base64"),
        "--m--",
        "",
      ].join("\r\n"),
    );
    const file = {
      name: sender + ".eml",
      mimeType: "message/rfc822",
      buffer: mail,
    };
    const base = "/api/matters/" + mid + "/barreau";
    const preview = await (
      await api.post(base + "/preview", { headers, multipart: { file } })
    ).json();
    const item = preview.files.find(
      (f: { name: string }) => f.name === "Facture.pdf",
    );
    const result = await api.post(base + "/import", {
      headers,
      multipart: {
        file,
        selection: JSON.stringify(item.pieceId ? [] : [item.path]),
      },
    });
    expect(result.ok(), await result.text()).toBe(true);
  }
  const incoming = await (
    await api.get("/api/matters/" + mid + "/barreau", { headers })
  ).json();
  expect(incoming).toHaveLength(2);
  for (const msg of incoming)
    expect(
      msg.files.find((f: { name: string }) => f.name === "Facture.pdf").number,
    ).toBe(7);
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "audience");
  await page.getByRole("button", { name: "Préparer l’audience" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Préparer le dossier de plaidoirie",
  });
  await dialog.getByLabel("Juridiction et chambre").fill("TJ fictif – référés");
  await dialog.getByLabel("Numéro de RG").fill("26/001");
  await dialog.getByLabel("Toque, si requise").fill("T14");
  await dialog
    .getByLabel("Version des écritures")
    .selectOption({ label: "Conclusions · v1" });
  await dialog.getByLabel("Je confirme cette version").check();
  await expect(
    dialog.getByRole("button", {
      name: "Télécharger le dossier de plaidoirie",
    }),
  ).toBeDisabled();
  await expect(
    dialog.getByRole("checkbox", { name: /Pièce n° 1 · Note/ }),
  ).not.toBeChecked();
  await dialog.getByRole("checkbox", { name: /Pièce n° 7 · Facture/ }).check();
  const done = page.waitForEvent("download");
  await dialog
    .getByRole("button", { name: "Télécharger le dossier de plaidoirie" })
    .click();
  const zip = await JSZip.loadAsync(
    await readFile((await (await done).path())!),
  );
  const names = Object.keys(zip.files);
  const word = await zip
    .file(names.find((n) => n.endsWith(".docx"))!)!
    .async("nodebuffer");
  const actual = (await mammoth.extractRawText({ buffer: word })).value;
  expect(actual).toContain("Version pour l’audience");
  expect(actual).not.toContain("ultérieure");
  const merged = await zip
    .file("03 - Bordereau et pièces.pdf")!
    .async("nodebuffer");
  const pages = await extractDocument(merged, "Cahier.pdf");
  expect(pages).toHaveLength(2);
  expect(pages[0].text).toMatch(/Pièce n° 7.*Pièce 7/);
  expect(pages[0].text).not.toContain("Facture.pdf");
  expect(pages[1].text).toContain("473 euros");
});

test("Contrat signé, préavis cabinet et preuve de notification conservée", async ({
  page,
  context,
}) => {
  const title = "Dossier du bail fictif",
    api = context.request;
  expect(
    (
      await api.post("/api/matters", {
        headers,
        data: { title, client: "SAS Exemple", area: "Conseil" },
      })
    ).ok(),
  ).toBe(true);
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "contrats-signes");
  await page.getByRole("button", { name: "Suivre un contrat signé" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Intitulé du contrat").fill("Bail de la rue Haute");
  const signed = await sample("Clause 8 - reconduction");
  await dialog
    .getByLabel("Contrat signé (PDF)", { exact: true })
    .setInputFiles({
      name: "Bail.pdf",
      mimeType: "application/pdf",
      buffer: signed,
    });
  await dialog
    .getByLabel("Clause de reconduction ou de préavis")
    .fill("Clause 8 – préavis écrit.");
  await dialog.getByLabel("Date limite de préavis").fill("2024-01-15");
  await dialog.getByLabel("Date de reconduction").fill("2024-04-15");
  await dialog.getByLabel("Responsable du suivi").fill("Me Durand");
  await dialog.getByRole("button", { name: "Enregistrer le suivi" }).click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("button", { name: "Tous les dossiers", exact: false })
    .click();
  await page
    .getByRole("button", { name: "Contrats signés", exact: true })
    .click();
  const portfolio = page.getByRole("region", { name: "Contrats signés" });
  await expect(portfolio).toContainText("Bail de la rue Haute");
  await expect(portfolio).toContainText("15/01/2024");
  await portfolio.getByRole("button", { name: title }).click();
  await page.getByRole("button", { name: "Modifier le suivi" }).click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Décision", exact: true })
    .selectOption("terminate");
  await dialog
    .getByLabel("Date de notification, si envoyée")
    .fill("2024-01-12");
  const evidence = await sample("Accuse de reception");
  await dialog.getByLabel("Justificatif de notification (PDF)").setInputFiles({
    name: "Accuse.pdf",
    mimeType: "application/pdf",
    buffer: evidence,
  });
  await dialog.getByRole("button", { name: "Enregistrer le suivi" }).click();
  await expect(dialog).not.toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Télécharger le justificatif" })
    .click();
  expect(await readFile((await (await downloaded).path())!)).toEqual(evidence);
  await page
    .getByRole("button", { name: "Tous les dossiers", exact: false })
    .click();
  await page
    .getByRole("button", { name: "Contrats signés", exact: true })
    .click();
  await expect(portfolio).toContainText("Aucune décision");
  await portfolio.getByLabel("Afficher les contrats").selectOption("all");
  await expect(portfolio).toContainText("Notification du 12/01/2024");
});
