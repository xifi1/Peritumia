import { test, expect, seedModel } from "./fixtures";
import { mockCustomAI } from "../helpers/mock-custom-ai";
import type { ChatPreview } from "../../shared/chat-review";
import type { JudilibreDecision } from "../../shared/judilibre";

const headers = { "x-peritumia-client": "local" };
test("Judilibre et assistant · lecture, extrait authentifié, masquage, source et révocation", async ({
  page,
  context,
  request,
}) => {
  const mock = await mockCustomAI();
  const client = context.request;
  const settings = {
    mode: "key",
    environment: "sandbox",
    keyId: "judilibre-e2e-fictif",
  };
  const configure = async () =>
    expect(
      (
        await client.post("/api/judilibre/settings", {
          headers,
          data: settings,
        })
      ).ok(),
    ).toBe(true);
  try {
    await configure();
    expect(
      (
        await client.post("/api/keys", {
          headers,
          data: { provider: "ollama", baseUrl: mock.url },
        })
      ).ok(),
    ).toBe(true);
    await seedModel(page, "ollama", "local-test-model");
    await page.goto("/app");
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await button("Sources juridiques").click();
    await button("Judilibre").click();
    await page
      .getByLabel("Recherche Judilibre", { exact: true })
      .fill("Expression de recherche privée");
    await page
      .getByRole("search", { name: "Décisions Judilibre" })
      .getByRole("button", { name: "Rechercher" })
      .click();
    const response = page.waitForResponse((r) =>
      r.url().includes("/api/judilibre/decisions/"),
    );
    await button("Lire la décision").click();
    const { id, url, sourceToken, text }: JudilibreDecision = await (
      await response
    ).json();
    expect(sourceToken).toBeTruthy();
    const body = page.getByRole("dialog").locator("textarea").first();
    const excerpt = "Le motif concerne EntrepriseExemple.";
    await body.evaluate((field: HTMLTextAreaElement, value: string) => {
      field.focus();
      const start = field.value.indexOf(value);
      field.setSelectionRange(start, start + value.length - 1);
    }, excerpt);
    await body.press("Shift+ArrowRight");
    await expect(page.getByRole("dialog").getByRole("status")).toContainText(
      excerpt.length + " caractères",
    );
    await button("Utiliser l’extrait comme source IA").click();
    await page
      .getByRole("button", { name: /Continuer avec l’assistant/ })
      .click();
    const chips = page.getByRole("group", {
      name: "Décisions Judilibre sélectionnées",
    });
    await expect(chips).toContainText("24-19.876");
    const previewResponse = page.waitForResponse((r) =>
      r.url().endsWith("/api/chat/preview"),
    );
    const prompt = page.getByLabel("Votre demande juridique");
    await prompt.fill("Examiner cette décision.");
    await prompt.press("Enter");
    const r = await previewResponse;
    const payload = r.request().postDataJSON();
    expect(payload.judilibre).toEqual([{ id, sourceToken, text: excerpt }]);
    const preview: ChatPreview = await r.json();
    const block = preview.blocks.find((b) => b.id === "judilibre-" + id)!;
    expect(block.label).toMatch(/Judilibre.*bac à sable.*extrait/);
    expect(block.text).toContain(excerpt);
    expect(block.text).not.toContain("hors sélection");
    expect(JSON.stringify(preview)).not.toContain(sourceToken!);
    expect(
      (
        await request.post("/api/chat/preview", { headers, data: payload })
      ).status(),
    ).toBe(409); // same user in a different session
    const altered = {
      ...payload,
      judilibre: [{ id, sourceToken, text: "Décision inventée" }],
    };
    expect(
      (
        await client.post("/api/chat/preview", { headers, data: altered })
      ).status(),
    ).toBe(409);
    expect(mock.requests).toHaveLength(0);
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Texte à masquer").fill("EntrepriseExemple");
    await dialog.getByLabel("Pseudonyme", { exact: true }).fill("Partie A");
    await button("Appliquer partout").click();
    await button("Confirmer l’envoi").click();
    // The mock answer does not cite the attached decision.
    await page
      .getByText("Autres résultats et sources jointes (1)", { exact: true })
      .click();
    const link = page.getByRole("link", { name: /Judilibre.*24-19.876/ });
    await expect(link).toHaveAttribute("href", url);
    await expect(chips).toHaveCount(0);
    const transmitted = JSON.stringify(mock.requests[0].body);
    expect(transmitted).toContain("Le motif concerne ⟦Partie A⟧.");
    expect(transmitted).not.toMatch(
      /Expression de recherche privée|EntrepriseExemple|hors sélection|judilibre-e2e-fictif/,
    );
    expect(transmitted).not.toContain(sourceToken!);
    const state = await (await client.get("/api/state", { headers })).text();
    expect(state).toContain(url);
    expect(state).not.toContain(sourceToken!);
    expect(state).not.toContain("Le motif concerne");
    const review = {
      digest: preview.digest,
      edits: { [block.id]: "" },
      aliases: [],
      research: false,
    };
    const send = (data: unknown) => client.post("/api/chat", { headers, data });
    expect(
      (
        await send({
          ...payload,
          judilibre: [{ id, sourceToken, text }],
          review,
        })
      ).status(),
    ).toBe(409);
    const removed = await send({ ...payload, review });
    expect(removed.ok()).toBe(true);
    expect(await removed.text()).not.toContain(url);
    expect(JSON.stringify(mock.requests.at(-1)?.body)).not.toContain(
      "Le motif concerne",
    );
    await configure();
    expect((await send({ ...payload, review })).status()).toBe(409);
    expect(mock.requests).toHaveLength(2);
  } finally {
    await mock.close();
  }
});
