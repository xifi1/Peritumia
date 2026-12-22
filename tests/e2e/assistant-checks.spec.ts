import { cabinetTest as test, expect, seedModel } from "./fixtures";
import { mockCustomAI } from "../helpers/mock-custom-ai";

test("Solde de facture · relire, masquer le fichier et contrôler le suivi de consommation", async ({
  page,
  context,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const before = await (
    await context.request.get("/api/security/ai-usage", { headers })
  ).json();
  const previous = before.totals.find(
    (t: { provider: string }) => t.provider === "ollama",
  );
  const file = "Facture-Alcyon-617.md";
  const citation = "Total facturé 120 € TTC.";
  const question = `Quel est le solde de ${file} au 12 juin 2026 ?`;
  const mock = await mockCustomAI(
    JSON.stringify({
      manque: false,
      lignes: [{ cle: "facture", valeur: "120.00", extrait: 1, citation }],
    }),
  );
  try {
    const request = context.request;
    const key = await request.post("/api/keys", {
      headers,
      data: { provider: "ollama", baseUrl: mock.url },
    });
    expect(key.ok()).toBeTruthy();
    await seedModel(page, "ollama", "local-test-model");
    const title = "Suivi de facturation fictif";
    const matter = await request.post("/api/matters", {
      headers,
      data: { title, client: "Fictif", area: "Civil" },
    });
    expect(matter.ok()).toBeTruthy();
    const { id } = await matter.json();
    const imported = await request.post("/api/import", {
      headers,
      multipart: {
        matterId: id,
        file: {
          name: file,
          mimeType: "text/markdown",
          buffer: Buffer.from(
            `Copie de ${file}\n${citation}\nAucun paiement ni avoir au 12 juin 2026.`,
          ),
        },
      },
    });
    expect(imported.ok()).toBeTruthy();
    await page.goto("/app");
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await button("Mes dossiers").click();
    await page
      .getByRole("button", { name: new RegExp(title) })
      .first()
      .click();
    await page.getByLabel("Préparer une demande sur ce dossier").fill(question);
    await button("Ouvrir l’assistant").click();
    await page
      .getByLabel("Mission juridique")
      .selectOption({ label: "Synthèse de dossier" });
    const check = page.getByLabel("Contrôle sur pièces");
    await check.selectOption({ label: "Solde de facture" });
    await expect(page.getByText(/Peritumia effectue le calcul/)).toBeVisible();
    const dialog = page.getByRole("dialog", {
      name: "Relire avant l’envoi à l’IA",
    });
    const confirm = dialog.getByRole("button", { name: "Confirmer l’envoi" });
    const excerpt = dialog.locator("details").filter({
      has: page
        .locator("summary")
        .filter({ hasText: /^Extrait 1 · Pièce n° 1/ }),
    });
    await button("Envoyer la demande").click();
    await expect(dialog).toContainText("Solde de facture");
    await expect(excerpt.locator("summary")).toContainText(file);
    await expect(
      dialog.getByRole("checkbox", { name: /Autoriser les recherches/ }),
    ).toHaveCount(0);
    await excerpt.locator("summary").click();
    await excerpt.getByRole("button", { name: "Retirer de l’envoi" }).click();
    await expect(confirm).toBeDisabled();
    await excerpt
      .getByRole("button", { name: "Rétablir le passage initial" })
      .click();
    await expect(confirm).toBeEnabled();
    await dialog.getByRole("button", { name: "Revenir sans envoyer" }).click();
    await expect(dialog).toBeHidden();
    await expect(check).toHaveValue("invoice");
    await expect(page.getByLabel("Votre demande juridique")).toHaveValue(
      question,
    );
    expect(mock.requests).toHaveLength(0);

    await button("Envoyer la demande").click();
    await dialog.getByRole("button", { name: "Masquer ce nom" }).click();
    const alias = "⟦Document 1⟧";
    await expect(excerpt.locator("summary")).toContainText(alias);
    const payload = dialog.locator("details").filter({
      has: page.locator("summary", {
        hasText: "Voir le contenu complet du premier envoi",
      }),
    });
    await payload.locator("summary").click();
    await expect(payload).toContainText(alias);
    await expect(payload).not.toContainText("Alcyon");
    await expect(payload).toContainText(citation);
    const reviewed = await payload.locator("pre").allTextContents();
    expect(mock.requests).toHaveLength(0);
    await confirm.click();

    const answer = page.locator(".message.assistant .markdown");
    await expect(answer).toContainText(
      /Solde sur ces éléments\s*:\s*120,00\s*€/,
    );
    await expect(answer).toContainText(citation);
    await expect(answer).toContainText("Calcul local");
    await expect(answer).not.toContainText("Alcyon");
    await expect(check).toHaveValue("");
    expect(mock.requests).toHaveLength(1);
    const [sent] = mock.requests;
    expect(sent.path).toBe("/v1/chat/completions");
    expect(sent.body.tools).toBeUndefined();
    expect(
      sent.body.messages.map((message: { content: string }) => message.content),
    ).toEqual(reviewed);
    const body = JSON.stringify(sent.body);
    expect(body).toContain(alias);
    expect(body).toContain(citation);
    expect(body).not.toContain("Alcyon");

    await button("Paramètres").click();
    await button("Connexions IA").click();
    const report = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/security/ai-usage" &&
        response.ok(),
    );
    await page.getByText("Consommation et plafond IA", { exact: true }).click();
    const usage = await (await report).json();
    expect(usage.requests[0]).toMatchObject({
      provider: "ollama",
      calls: [{ state: "answer" }],
    });
    expect(
      usage.totals.find((t: { provider: string }) => t.provider === "ollama"),
    ).toMatchObject({
      requests: (previous?.requests ?? 0) + 1,
      attempts: (previous?.attempts ?? 0) + 1,
      failed: previous?.failed ?? 0,
    });
    for (const privateValue of [
      "Alcyon",
      id,
      alias,
      citation,
      "local-test-model",
    ])
      expect(JSON.stringify(usage)).not.toContain(privateValue);
    const total = page.locator(".ai-usage-total").filter({ hasText: "Ollama" });
    await expect(total).toContainText(
      /\d+ demandes? · \d+ appels? · \d+ échecs?/,
    );
    await expect(total).toContainText("Coût indisponible");
    expect(mock.requests).toHaveLength(1);
  } finally {
    await mock.close();
  }
});
