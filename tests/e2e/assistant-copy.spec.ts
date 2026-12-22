import { randomUUID } from "node:crypto";
import type { ChatPreview } from "../../shared/chat-review";
import { cabinetTest as test, expect, seedModel } from "./fixtures";
import { mockCustomAI } from "../helpers/mock-custom-ai";

test("Courriel du cabinet · alerte conservée hors copie, historique envoyé et document Word", async ({
  page,
  context,
}) => {
  const prompt =
    "Facture de 2 400 €. Un relevé confirme un règlement de 400 €. Préparez un courriel.";
  const email =
    "Madame, Monsieur,\n\nNos relevés indiquent un solde restant dû de 2 000 €. Merci de nous transmettre le justificatif du virement annoncé de 600 €.\n\nSous réserve du rapprochement bancaire.";
  const notice = "Recherche complémentaire désactivée pour cet envoi.";
  const reminders = ["Vérifiez le nombre de relevés", "Vérifiez l’exigibilité"];
  const mock = await mockCustomAI(email);
  try {
    const headers = { "x-peritumia-client": "local" };
    const configured = await context.request.post("/api/keys", {
      headers,
      data: { provider: "ollama", baseUrl: mock.url },
    });
    expect(configured.ok()).toBeTruthy();
    const copies: string[] = [];
    await page.exposeFunction("recordCopy", (s: string) => copies.push(s));
    await seedModel(page, "ollama", "local-test-model");
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: (window as any).recordCopy },
      });
    });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const send = async (text: string) => {
      await page.getByLabel("Votre demande juridique").fill(text);
      await button("Envoyer la demande").click();
      await button("Confirmer l’envoi").click();
    };
    await page.goto("/app");
    await button("Assistant juridique").click();
    await page.getByLabel("Mission juridique").selectOption({
      label: "Recherche juridique",
    });
    await send(prompt);
    const answer = page.locator(".message.assistant").first();
    const note = answer.getByRole("note", { name: /Points à vérifier/ });
    await expect(note).toContainText(notice);
    for (const reminder of reminders)
      await expect(note).toContainText(reminder);
    const state = await (
      await context.request.get("/api/state", { headers })
    ).json();
    const stored = state.conversations[0].messages[1];
    expect(stored.content).toBe(email);
    expect(stored.notices).toContain(notice);

    await page.reload();
    await page
      .getByRole("navigation", { name: "Navigation principale" })
      .hover();
    await button(prompt).click();
    await expect(note).toContainText(notice);
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(note).toBeVisible();
      expect(
        await answer.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
      await answer.getByRole("button", { name: "Copier la réponse" }).click();
    }
    await expect.poll(() => copies).toEqual([email, email]);
    await send("Vérifiez le montant annoncé.");
    await expect(page.locator(".message.assistant")).toHaveCount(2);
    expect(mock.requests).toHaveLength(2);
    const sent = mock.requests[1].body.messages;
    expect(
      sent.find((m: { role: string }) => m.role === "assistant").content,
    ).toBe(email);
    expect(JSON.stringify(sent)).not.toContain(notice);
    for (const reminder of reminders) {
      await expect(note).toContainText(reminder);
      expect(JSON.stringify(sent)).not.toContain(reminder);
    }
    await expect(note).toContainText(notice);

    const saved = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        new URL(request.url()).pathname === "/api/drafts",
    );
    await answer.getByRole("button", { name: "Ouvrir dans l’éditeur" }).click();
    const html = (await saved).postDataJSON().html;
    expect(html).toContain("virement annoncé de 600 €");
    expect(html).toContain("Sous réserve du rapprochement bancaire.");
    expect(html).not.toContain(notice);
    for (const reminder of reminders) expect(html).not.toContain(reminder);
  } finally {
    await mock.close();
  }
});

const claim =
  "Le cabinet a communiqué le prérapport à Craie le 18 décembre 2026";
for (const { file, heading, answer } of [
  {
    file: "Expertise.pdf",
    heading: "Prérapport du 16 décembre 2026.",
    answer: claim + " [Expertise.pdf, p. 1].",
  },
  {
    file: "Bordereau.pdf",
    heading: "Bordereau de transmission. Aucune confirmation de réception.",
    answer:
      "Bordereau de transmission [Bordereau.pdf, p. 1] : non annexé. Il consigne la transmission du prérapport par le cabinet à Craie le 18 décembre 2026.",
  },
]) {
  test(`Envoi déclaré par le cabinet · seule la preuve conservée dans l’aperçu justifie le renvoi à ${file}`, async ({
    context,
  }) => {
    const proof = "Le 18/12/2026, le cabinet a transmis le prérapport à Craie.";
    const mock = await mockCustomAI(answer);
    try {
      const headers = { "x-peritumia-client": "local" };
      const configured = await context.request.post("/api/keys", {
        headers,
        data: { provider: "ollama", baseUrl: mock.url },
      });
      expect(configured.ok()).toBeTruthy();
      const payload = {
        provider: "ollama",
        model: "local-test-model",
        task: "Recherche juridique",
        guided: false,
        temporary: true,
        matterId: "",
        pieceIds: [],
        temporaryPieces: [
          {
            id: randomUUID(),
            name: file,
            pages: [{ number: 1, text: heading + "\n" + proof }],
          },
        ],
        messages: [
          { role: "user", content: claim + ". Résume cette communication." },
        ],
      };
      const preview = await context.request.post("/api/chat/preview", {
        headers,
        data: payload,
      });
      expect(preview.ok()).toBeTruthy();
      const { digest, blocks }: ChatPreview = await preview.json();
      const excerpt = blocks.find((b) => b.id === "piece-0")!;
      expect(excerpt.text).toContain(proof);
      for (const removed of [false, true]) {
        const edits = removed
          ? { [excerpt.id]: excerpt.text.replace(proof, "") }
          : {};
        const response = await context.request.post("/api/chat", {
          headers,
          data: {
            ...payload,
            review: { digest, aliases: [], edits, research: false },
          },
        });
        expect(response.ok()).toBeTruthy();
        const result = JSON.parse(
          (await response.text()).trim().split("\n").at(-1)!,
        );
        expect(result.type).toBe("done");
        expect(result.message.content).toBe(answer);
        expect(/preuve d’envoi/iu.test(result.message.notices ?? "")).toBe(
          removed,
        );
        const sent = JSON.stringify(mock.requests.at(-1)!.body);
        expect(sent).toContain(claim);
        expect(sent).toContain(heading);
        expect(sent.includes(proof)).toBe(!removed);
      }
      expect(mock.requests).toHaveLength(2);
    } finally {
      await mock.close();
    }
  });
}
