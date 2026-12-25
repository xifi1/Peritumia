import { expectDialogInset } from "./dialog-inset";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Document, Footer, Header, Packer, Paragraph } from "docx";
import mammoth from "mammoth";
import JSZip from "jszip";
import { cabinetTest, test, expect, type Page } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
const headers = { "x-peritumia-client": "local" };

async function openFollowup(page: Page, labels: string[] = []) {
  const matter = await page.request.post("/api/matters", {
    headers,
    data: {
      title: "Collecte Iris",
      client: "Client fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(matter.ok()).toBe(true);
  const { id } = await matter.json();
  const path = `/api/matters/${id}/client`;
  const requests = labels.map((label) => ({
    id: randomUUID(),
    label,
    provider: "Société A",
    received: false,
    pieceId: null,
    expected: 0,
  }));
  for (const data of requests) {
    const response = await page.request.post(path + "/requests", {
      headers,
      data,
    });
    expect(response.ok()).toBe(true);
  }
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Collecte Iris/ }).click();
  await openMatterSection(page, "client");
  const section = page.getByRole("region", { name: "Suivi client" });
  const modal = page.getByRole("dialog");
  const action = (name: string) =>
    section.getByRole("button", { name, exact: true });
  const command = (name: string) =>
    modal.getByRole("button", { name, exact: true });
  await expect(action("Ajouter un justificatif")).toBeEnabled();
  return { path, requests, modal, action, command };
}

cabinetTest(
  "Suivi client · le clavier suit le justificatif, la relance et le retrait de la dernière ligne",
  async ({ page }) => {
    const { modal, action, command } = await openFollowup(page);
    await page.setViewportSize({ width: 320, height: 844 });
    const add = action("Ajouter un justificatif");
    const label = modal.getByLabel("Justificatif demandé");
    const save = command("Enregistrer le justificatif");
    await add.press("Enter");
    await label.fill("Facture");
    await expect(save).toBeEnabled();
    await save.press("Enter");
    await expect(action("Modifier Facture")).toBeFocused();
    await page.keyboard.press("Enter");
    await label.fill("Facture signée");
    await expect(save).toBeEnabled();
    await save.press("Enter");
    const edit = action("Modifier Facture signée");
    await expect(edit).toBeFocused();
    const receive = action("Marquer reçu Facture signée");
    await receive.press("Enter");
    await expect(action("Remettre en attente Facture signée")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(receive).toBeFocused();
    await expect(receive).toBeInViewport();

    const reminder = action("Préparer une relance");
    const preview = command("Relire le courrier");
    await reminder.press("Enter");
    await expect(preview).toBeEnabled();
    await preview.press("Enter");
    const text = modal.getByLabel("Courrier à relire");
    await expect(text).toBeFocused();
    await expect(text).toHaveValue(/Facture signée/);
    await expect(text).toBeInViewport();
    await command("Revenir aux éléments sélectionnés").press("Enter");
    await expect(preview).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(reminder).toBeFocused();

    await edit.press("Enter");
    const remove = command("Retirer de la liste");
    await expect(remove).toBeEnabled();
    page.once("dialog", (dialog) => dialog.accept());
    await remove.press("Enter");
    await expect(edit).toHaveCount(0);
    await expect(add).toBeFocused();
    await expect(add).toBeInViewport();
  },
);

cabinetTest(
  "Suivi client · une relance reprise exclut une demande réaffectée et respecte les cases décochées",
  async ({ page }) => {
    const { path, requests, modal, action, command } = await openFollowup(
      page,
      ["Facture confidentielle", "Bon de commande"],
    );
    await action("Préparer une relance").press("Enter");
    const invoice = modal.getByRole("checkbox", { name: requests[0].label });
    const order = modal.getByRole("checkbox", { name: requests[1].label });
    await expect(invoice).toBeChecked();
    await expect(order).toBeChecked();
    await order.uncheck();
    await expect(modal.getByText("Brouillon enregistré")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();

    const reassigned = await page.request.post(path + "/requests", {
      headers,
      data: { ...requests[0], expected: 1, provider: "Société B" },
    });
    expect(reassigned.ok()).toBe(true);
    await page.reload();
    await page
      .getByRole("button", {
        name: /^Reprendre · Relance du client · Collecte Iris/,
      })
      .press("Enter");
    await expect(modal.getByText(/Vérifiez les justificatifs/)).toBeVisible();
    await expect(modal.getByLabel("Destinataire du courrier")).toHaveValue(
      "Société A",
    );
    await expect(invoice).toHaveCount(0);
    await expect(order).not.toBeChecked();
    const preview = command("Relire le courrier");
    await expect(preview).toBeDisabled();
    await order.check();
    await expect(preview).toBeEnabled();
    const posted = page.waitForRequest(
      (r) =>
        r.method() === "POST" && new URL(r.url()).pathname === path + "/letter",
    );
    await preview.press("Enter");
    expect((await posted).postDataJSON().requests).toEqual([
      { id: requests[1].id, revision: 1 },
    ]);
    const text = modal.getByLabel("Courrier à relire");
    await expect(text).toHaveValue(/Société A[\s\S]*Bon de commande/);
    await expect(text).not.toHaveValue(/Facture confidentielle|Société B/);
  },
);

cabinetTest(
  "Suivi client · la relecture périmée reste lisible et le changement de destinataire ne transfère pas la consigne",
  async ({ page }) => {
    const { path, requests, modal, action, command } = await openFollowup(
      page,
      ["Justificatif privé"],
    );
    await action("Préparer une relance").press("Enter");
    const instruction = modal.getByLabel("Action attendue du destinataire");
    await instruction.fill("Consigne réservée à A");
    await command("Relire le courrier").press("Enter");
    const text = modal.getByLabel("Courrier à relire");
    await expect(text).toHaveValue(/Consigne réservée/);
    await expect(modal.getByText("Brouillon enregistré")).toBeVisible();
    await page.keyboard.press("Escape");
    const moved = await page.request.post(path + "/requests", {
      headers,
      data: { ...requests[0], expected: 1, provider: "Société B" },
    });
    expect(moved.ok()).toBe(true);
    await page.reload();
    await page
      .getByRole("button", {
        name: /^Reprendre · Relance du client · Collecte Iris/,
      })
      .press("Enter");
    await expect(modal.getByRole("alert")).toContainText("ancienne sélection");
    await expect(text).toHaveValue(/Consigne réservée/);
    await expect(text).not.toBeEditable();
    for (const name of [
      "Joindre un lien de dépôt",
      "Copier le courriel",
      "Télécharger le courrier Word",
    ])
      await expect(command(name)).toBeDisabled();
    await command("Revenir aux éléments sélectionnés").press("Enter");
    const group = modal.getByLabel("Pièces attendues de");
    await expect(group).toBeFocused();
    await expect(group).toHaveValue("Société A");
    await expect(command("Relire le courrier")).toBeDisabled();
    page.once("dialog", (dialog) => dialog.dismiss());
    await group.selectOption("Société B");
    await expect(group).toHaveValue("Société A");
    await expect(instruction).toHaveValue("Consigne réservée à A");
    page.once("dialog", (dialog) => dialog.accept());
    await group.selectOption("Société B");
    await expect(instruction).toHaveValue("");
    const box = modal.getByRole("checkbox", { name: requests[0].label });
    await expect(box).not.toBeChecked();
    await box.check();
    await command("Relire le courrier").press("Enter");
    await expect(text).toHaveValue(/Société B[\s\S]*Justificatif privé/);
    await expect(text).not.toHaveValue(/Société A|Consigne réservée/);
    await expect(command("Copier le courriel")).toBeEnabled();
  },
);

cabinetTest(
  "Suivi client · le conflit de réception ramène le clavier au message et l’ancienne modification reste récupérable",
  async ({ page }) => {
    const { path, requests, modal, action, command } = await openFollowup(
      page,
      ["Facture"],
    );
    await action("Modifier Facture").press("Enter");
    await modal.getByLabel("Justificatif demandé").fill("Facture à vérifier");
    await expect(modal.getByText("Brouillon enregistré")).toBeVisible();
    await page.keyboard.press("Escape");
    await action("Préparer une relance").press("Enter");
    // Open the draft before another session marks the request as received.
    const preview = command("Relire le courrier");
    await expect(preview).toBeEnabled();
    const received = await page.request.post(path + "/requests", {
      headers,
      data: { ...requests[0], expected: 1, received: true },
    });
    expect(received.ok()).toBe(true);
    const conflict = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname === path + "/letter",
    );
    await preview.press("Enter");
    expect((await conflict).status()).toBe(409);
    await expect(modal.getByRole("alert")).toBeFocused();
    await expect(command("Recharger le dossier")).toBeVisible();
    await command("Recharger le dossier").press("Enter");
    await expect(action("Remettre en attente Facture")).toBeEnabled();
    await page.reload();
    await page
      .getByRole("button", {
        name: /^Reprendre · Demande au client · Collecte Iris/,
      })
      .press("Enter");
    await expect(
      page.getByRole("dialog", { name: "Ancienne demande de justificatif" }),
    ).toBeVisible();
    await expect(
      modal.getByText("Facture à vérifier", { exact: true }),
    ).toBeVisible();
    await expect(command("Enregistrer le justificatif")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(action("Remettre en attente Facture")).toBeVisible();
  },
);

test("Un avocat indépendant utilise sa liste de justificatifs et conserve son modèle dans son espace personnel", async ({
  account,
  context,
  page,
}) => {
  const personal = account.identity.workspace;
  expect(personal.kind).toBe("individual");
  const matter = await context.request.post("/api/matters", {
    headers,
    data: {
      title: "Dossier de succession",
      client: "Client fictif",
      area: "Civil",
      visibility: "private",
    },
  });
  expect(matter.ok()).toBe(true);

  await page.goto("/app");
  const library = page.getByRole("button", {
    name: "Modèles juridiques",
    exact: true,
  });
  await library.click();
  await page
    .getByRole("button", { name: "Créer un modèle", exact: true })
    .click();
  const modal = page.getByRole("dialog");
  const title = "Collecte pour une succession";
  await modal.getByLabel("Nom du modèle").fill(title);
  await modal
    .getByLabel("Description", { exact: true })
    .fill("Préparer la succession.");
  await modal.getByLabel("Livrable attendu").fill("Courrier au client");
  await modal.getByLabel("Libellé", { exact: true }).fill("Destinataire");
  await modal.getByLabel("Titre de rubrique").fill("Justificatifs à fournir");
  await modal
    .getByLabel("Consigne", { exact: true })
    .fill("Préciser les pièces attendues.");
  await modal
    .getByLabel("Pièces attendues du modèle")
    .fill("Acte de décès\nLivret de famille");
  await modal.getByRole("button", { name: "Publier la version 1" }).click();
  const published = page.getByRole("button", { name: new RegExp(title) });
  await expect(published).toBeVisible();

  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Dossier de succession/ }).click();
  await openMatterSection(page, "client");
  const followup = page.getByRole("region", { name: "Suivi client" });
  await followup
    .getByRole("button", { name: "Reprendre la liste d’un modèle" })
    .click();
  await modal
    .getByLabel("Modèle de collecte")
    .selectOption({ label: title + " · v1" });
  await modal
    .getByRole("button", { name: "Ajouter les pièces au suivi" })
    .click();
  await expect(followup.getByText("0 sur 2 reçues")).toBeVisible();
  await expect(
    followup.getByText("Acte de décès", { exact: true }),
  ).toBeVisible();
  await expect(
    followup.getByText("Livret de famille", { exact: true }),
  ).toBeVisible();

  const profile = page.getByRole("button", { name: "Mon compte", exact: true });
  await profile.click();
  await page
    .getByLabel("Nom du nouveau cabinet")
    .fill("Cabinet des successions");
  await page.getByRole("button", { name: "Créer le cabinet" }).click();
  await page.getByRole("button", { name: "Reprendre plus tard" }).click();
  const home = page.getByRole("heading", { name: "Votre espace de travail" });
  await expect(home).toBeVisible();
  await library.click();
  await page.getByLabel("Rechercher un modèle").fill(title);
  await expect(
    page.getByText("Aucun modèle trouvé", { exact: true }),
  ).toBeVisible();
  await expect(published).toHaveCount(0);

  await profile.click();
  await page.getByLabel("Espace actif").selectOption(personal.id);
  await expect(home).toBeVisible();
  await library.click();
  await expect(published).toBeVisible();
  await page.getByRole("button", { name: "Gérer mes modèles" }).click();
  await modal
    .getByRole("combobox", { name: "Trame à adapter" })
    .selectOption({ label: title + " · v1" });
  await modal
    .getByLabel("Pièces attendues du modèle")
    .fill("Acte de décès\nLivret de famille\nTestament");
  await modal.getByRole("button", { name: "Publier la version 2" }).click();
  await expect(published).toContainText("Personnel · v2");
});

test("Un point d’étape sur papier à en-tête réclame seulement les deux justificatifs manquants et préserve la passation interne", async ({
  page,
  context,
}, testInfo) => {
  const request = context.request;
  await request.post("/api/account/teams", {
    headers,
    data: { name: "Cabinet des Aulnes" },
  });
  await request.post("/api/account/onboarding", {
    headers,
    data: { step: 0, status: "deferred" },
  });
  const matter = await (
    await request.post("/api/matters", {
      headers,
      data: {
        title: "Dossier de collecte",
        client: "Client fictif",
        area: "Civil",
        visibility: "team",
      },
    })
  ).json();
  const file = await Packer.toBuffer(
    new Document({
      sections: [
        {
          headers: {
            default: new Header({
              children: [new Paragraph("CABINET DES AULNES")],
            }),
          },
          footers: {
            default: new Footer({
              children: [new Paragraph("12 rue de l'Étude")],
            }),
          },
          children: [new Paragraph("Instructions privées du modèle")],
        },
      ],
    }),
  );
  const names = [
    "Contrat signé",
    "Facture",
    "Courrier",
    "Relevé de compte",
    "Preuve de livraison",
  ];
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Créer un modèle", exact: true })
    .click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Importer un fichier Word").setInputFiles({
    name: "Correspondance.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: file,
  });
  await expect(modal.getByLabel("Nom du modèle")).toHaveValue("Correspondance");
  await modal.getByLabel("Pièces attendues du modèle").fill(names.join("\n"));
  await modal.getByRole("button", { name: "Publier la version 1" }).click();
  await expect(modal).toHaveCount(0);
  for (const [kind, text] of [
    ["fact", "Audience tenue"],
    ["fact", "Fait à garder en interne"],
    ["check", "Stratégie confidentielle"],
  ]) {
    const content =
      kind === "fact"
        ? { kind, text, status: "Établi", date: "2026-03-05", source: null }
        : {
            kind,
            text,
            category: "Question ouverte",
            resolved: false,
            source: null,
          };
    const posted = await request.post(`/api/matters/${matter.id}/notes`, {
      headers,
      data: { id: randomUUID(), expected: 0, content },
    });
    expect(posted.ok()).toBe(true);
  }
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: /Dossier de collecte/ }).click();
  await openMatterSection(page, "client");
  const section = page.getByRole("region", { name: "Suivi client" });
  await section
    .getByRole("button", { name: "Reprendre la liste d’un modèle" })
    .click();
  await modal
    .getByRole("button", { name: "Ajouter les pièces au suivi" })
    .click();
  await expect(section.getByText("0 sur 5 reçues")).toBeVisible();
  for (const [i, n] of names.slice(0, 3).entries()) {
    await section
      .getByRole("button", { name: "Marquer reçu " + n, exact: true })
      .click();
    await expect(section.getByText(`${i + 1} sur 5 reçues`)).toBeVisible();
  }
  await section
    .getByRole("button", { name: "Préparer un point d’étape client" })
    .click();
  await modal.getByRole("checkbox", { name: /Audience tenue/ }).check();
  await expect(modal.getByText("Stratégie confidentielle")).toHaveCount(0);
  await modal
    .getByLabel("Prochaine étape confirmée")
    .fill("Échange prévu jeudi");
  await modal.getByRole("button", { name: "Relire le courrier" }).click();
  const preview = modal.getByLabel("Courrier à relire");
  await expect(preview).toHaveValue(
    /Audience tenue[\s\S]*Échange prévu jeudi[\s\S]*Relevé de compte[\s\S]*Preuve de livraison/,
  );
  const reviewed = await preview.inputValue();
  expect(reviewed).not.toMatch(
    /Stratégie|garder en interne|Contrat signé|Facture|• Courrier/,
  );
  await preview.fill(reviewed + "\nMe Aulnes");
  await modal
    .getByLabel("Papier à en-tête pour Word")
    .selectOption({ label: "Correspondance · v1" });
  const download = page.waitForEvent("download");
  await modal
    .getByRole("button", { name: "Télécharger le courrier Word" })
    .click();
  const path = testInfo.outputPath("point-etape.docx");
  await (await download).saveAs(path);
  const buffer = await readFile(path);
  const archive = await JSZip.loadAsync(buffer);
  expect(
    await archive.file(/client-header.*\.xml$/)[0].async("string"),
  ).toContain("CABINET DES AULNES");
  const text = (await mammoth.extractRawText({ buffer })).value;
  expect(text).toContain("Me Aulnes");
  expect(text).toContain("Relevé de compte");
  expect(text).not.toMatch(
    /Stratégie|garder en interne|Instructions privées|Contrat signé/,
  );
  await modal.getByRole("button", { name: "Fermer", exact: true }).click();
  await section.getByRole("button", { name: "Préparer une relance" }).click();
  await page.setViewportSize({ width: 320, height: 720 });
  await modal.getByLabel("Destinataire du courrier").fill("Madame Martin");
  await expectDialogInset(modal.locator(".input-draft"));
  await modal.getByRole("button", { name: "Relire le courrier" }).click();
  await expect(modal.getByLabel("Courrier à relire")).toHaveValue(
    /Madame Martin[\s\S]*Relevé de compte[\s\S]*Preuve de livraison/,
  );
  await expectDialogInset(modal.locator(".input-draft"));
  await expectDialogInset(modal.getByLabel("Courrier à relire"));
});
