import { PDFDocument } from "pdf-lib";
import type { Locator } from "@playwright/test";
import { cabinetTest as test, expect, seedModel } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

test.use({ hasTouch: true });

async function checkLayout(dialog: Locator) {
  const page = dialog.page();
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await dialog.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const fields = [
        ...node.querySelectorAll(
          "input, select, textarea, img, button:not(.icon-button)",
        ),
      ].filter((element) => element.getClientRects().length);
      return {
        overflow: node.scrollWidth - node.clientWidth,
        outside: fields
          .filter((field) => {
            const r = field.getBoundingClientRect();
            return r.left < box.left + 12 || r.right > box.right - 12;
          })
          .map((field) => field.tagName),
        checks: [...node.querySelectorAll('input[type="checkbox"]')].map(
          (el) => {
            const { width, height } = el.getBoundingClientRect();
            const label = el.closest("label");
            return (
              width >= 18 &&
              width === height &&
              !!label &&
              label.getBoundingClientRect().height >= 36
            );
          },
        ),
      };
    });
    expect(layout.overflow, String(width)).toBe(0);
    expect(layout.outside, String(width)).toEqual([]);
    expect(layout.checks.length).toBeGreaterThan(0);
    expect(layout.checks, String(width)).not.toContain(false);
  }
}

test("La relecture conserve les deux autorisations lisibles et activables avec une adresse longue", async ({
  page,
}) => {
  await seedModel(page, "openai", "test-simule");
  await page.route("**/api/status", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.keys.openai.team = true;
    await route.fulfill({ response, json });
  });
  const origin =
    "https://service-de-recherche-juridique-du-cabinet.example.test";
  let question = "";
  await page.route("**/api/chat/preview", (route) =>
    route.fulfill({
      json: {
        digest: "a".repeat(64),
        hasTools: true,
        researchOrigin: origin,
        blocks: [
          { id: "request", label: "Question", role: "user", text: question },
        ],
      },
    }),
  );
  await page.route("**/api/chat", (route) => route.abort());
  await page.goto("/app");
  const dialog = page.getByRole("dialog", {
    name: "Relire avant l’envoi à l’IA",
  });
  for (const [text, name] of [
    ["Écrire à contact@example.test.", /Je confirme que les coordonnées/],
    ["Préparer un courrier au client.", /Autoriser les recherches/],
  ] as const) {
    question = text;
    await page.getByLabel("Votre demande juridique").fill(question);
    await page.getByRole("button", { name: "Envoyer la demande" }).click();
    const box = dialog.getByRole("checkbox", { name });
    await expect(box).toBeVisible();
    await checkLayout(dialog);
    if (!text.includes("@")) {
      await expect(dialog.getByText(origin, { exact: true })).toBeVisible();
    }
    const label = dialog.locator("label").filter({ hasText: name });
    const confirm = dialog.getByRole("button", { name: "Confirmer l’envoi" });
    const requiresConsent = text.includes("@");
    await expect(box).not.toBeChecked();
    await expect(confirm).toBeEnabled({ enabled: !requiresConsent });
    // Chromium can drop the native click when Space overlaps the end of a
    // touch gesture. Exercise both directions with each input independently.
    for (const toggle of [() => box.press("Space"), () => label.tap()]) {
      await toggle();
      await expect(box).toBeChecked();
      await expect(confirm).toBeEnabled();
      await toggle();
      await expect(box).not.toBeChecked();
      await expect(confirm).toBeEnabled({ enabled: !requiresConsent });
    }
    await dialog.getByRole("button", { name: "Revenir sans envoyer" }).click();
  }
});

for (const indirect of [false, true]) {
  test(`Tampon PDF et audience ${indirect ? "après les références et les remises" : "en accès direct"}`, async ({
    page,
  }) => {
    const headers = { "x-peritumia-client": "local" };
    const title = "Dossier fictif de plaidoirie";
    const created = await page.request.post("/api/matters", {
      headers,
      data: { title, client: "Client fictif", area: "Civil" },
    });
    expect(created.ok()).toBe(true);
    const { id: matterId } = await created.json();
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText("Justificatif fictif de paiement et de livraison");
    const file = {
      name: "Justificatif-" + "A".repeat(65) + ".pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await pdf.save()),
    };
    const upload = await page.request.post("/api/import", {
      headers,
      multipart: { matterId, file },
    });
    expect(upload.ok()).toBe(true);
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Mes dossiers", exact: true })
      .click();
    await page.getByRole("button", { name: new RegExp(title) }).click();
    if (indirect) {
      await openMatterSection(page, "citations");
      await expect(
        page.getByRole("region", { name: "Références juridiques" }),
      ).toBeVisible();
      await openMatterSection(page, "remises");
      await expect(
        page.getByRole("region", { name: "Remises et dépôts" }),
      ).toBeVisible();
    }
    await openMatterSection(page, "pieces");
    await page
      .getByRole("button", { name: "Tamponner les pièces PDF" })
      .click();
    const stamp = page.getByRole("dialog", {
      name: "Tamponner les pièces PDF",
    });
    await expect(stamp.getByRole("checkbox")).toBeDisabled();
    await checkLayout(stamp);
    await stamp.getByLabel("Rattacher le PDF original").setInputFiles(file);
    await expect(stamp.getByRole("checkbox")).toBeChecked();
    await stamp.getByRole("button", { name: "Voir le tampon" }).click();
    const preview = stamp.getByAltText("Aperçu de la page 1 après tamponnage");
    await expect(preview).toBeVisible({ timeout: 20000 });
    await preview.evaluate((img: HTMLImageElement) => img.decode());
    await checkLayout(stamp);
    await stamp.getByRole("button", { name: "Fermer l’aperçu" }).click();
    await openMatterSection(page, "audience");
    await page.getByRole("button", { name: "Retour d’audience" }).click();
    const report = page.getByRole("dialog", { name: "Retour d’audience" });
    await report.getByLabel("Renvoi à une nouvelle audience").check();
    await expect(report.getByLabel("Je confirme la date")).toBeDisabled();
    await checkLayout(report);
    await report.getByRole("button", { name: "Fermer", exact: true }).click();
    await page.getByRole("button", { name: "Préparer l’audience" }).click();
    const bundle = page.getByRole("dialog", {
      name: "Préparer le dossier de plaidoirie",
    });
    await expect(
      bundle.getByRole("checkbox", { name: /Pièce n° 1/ }),
    ).toBeVisible();
    await checkLayout(bundle);
  });
}
