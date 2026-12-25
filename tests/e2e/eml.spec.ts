import { expectDialogInset } from "./dialog-inset";
import { test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import { readFile } from "node:fs/promises";

test("classer deux courriels partageant une pièce et relire le message original", async ({
  page,
  request,
}) => {
  const title = "Dossier de courriels fictifs";
  const created = await request.post("/api/matters", {
    headers: { "x-peritumia-client": "local" },
    data: { title, client: "Client fictif", area: "Civil" },
  });
  expect(created.ok()).toBeTruthy();
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "pieces");
  const input = page.getByLabel("Fichier courriel .eml");
  const dialog = page.getByRole("dialog", { name: "Classer un courriel" });
  let first: Buffer | undefined;
  for (const [index, sender] of ["client", "confrere"].entries()) {
    const subject = "Envoi du " + sender;
    const raw = Buffer.from(
      [
        "From: " + sender + "@example.test",
        "Subject: " + subject,
        'Content-Type: multipart/mixed; boundary="frontiere"',
        "",
        "--frontiere",
        "Content-Type: text/plain",
        "",
        "Message pour le dossier.",
        "--frontiere",
        "Content-Type: text/plain",
        'Content-Disposition: attachment; filename="facture.txt"',
        "Content-Transfer-Encoding: base64",
        "",
        Buffer.from("Facture fictive").toString("base64"),
        "--frontiere--",
        "",
      ].join("\r\n"),
    );
    if (!first) first = raw;
    await input.setInputFiles({
      name: sender + ".eml",
      mimeType: "message/rfc822",
      buffer: raw,
    });
    await expect(dialog).toContainText(subject);
    await expect(dialog).toContainText("Message pour le dossier.");
    await expectDialogInset(dialog.locator(".email-preview"));
    const selection = dialog.getByRole("checkbox", { name: /facture\.txt/ });
    if (index === 0) await expect(selection).toBeChecked();
    else await expect(selection).toBeDisabled();
    await dialog
      .getByRole("button", { name: "Classer le message", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
  }
  await page.reload();
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "pieces");
  await page
    .getByRole("button", { name: "Message d’origine", exact: true })
    .click();
  const details = page.locator("details.barreau-message[open]");
  await expect(details).toHaveCount(2);
  const original = details.filter({ hasText: "Envoi du client" });
  await expect(original).toContainText("Pièce du dossier n° 1");
  await expect(details.filter({ hasText: "Envoi du confrere" })).toContainText(
    "Pièce du dossier n° 1",
  );
  const downloaded = page.waitForEvent("download");
  await original
    .getByRole("button", { name: "client.eml", exact: true })
    .click();
  expect(await readFile((await (await downloaded).path())!)).toEqual(first);
});
