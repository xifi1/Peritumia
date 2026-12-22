import { createServer } from "node:http";
import { test, expect } from "./fixtures";
const headers = { "x-peritumia-client": "local" };
test.skip(
  process.env.PERITUMIA_TEST_LEGI !== "1",
  "Lancer avec PERITUMIA_TEST_LEGI=1 pour créer l’index de test isolé.",
);

test("LEGI : parcourir, filtrer, lire les versions, citer et créer un document", async ({
  page,
  request,
}) => {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Sources juridiques", exact: true })
    .click();
  await expect(page.getByLabel("Bibliothèque LEGI locale")).toContainText(
    "2 articles",
  );
  await page
    .getByRole("combobox", { name: "Type de texte", exact: true })
    .selectOption("TNC");
  await page
    .getByRole("button", { name: "Rechercher dans LEGI", exact: true })
    .click();
  await expect(page.locator(".legi-results")).toContainText("Aucun article");
  await page
    .locator(".legi-catalog > button")
    .filter({ hasText: "Code exemple" })
    .click();
  await expect(page.locator(".legi-result")).toHaveCount(2);
  await page.getByLabel("Recherche LEGI", { exact: true }).fill("L. 123-1");
  await page.getByLabel("Version applicable au").fill("2020-01-01");
  await page
    .getByRole("button", { name: "Rechercher dans LEGI", exact: true })
    .click();
  await expect(page.locator(".legi-result")).toHaveCount(1);
  await expect(page.locator(".legi-result")).toContainText(
    "LEGIARTI000000000002",
  );
  await page
    .getByRole("button", { name: "Lire et citer", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".legi-body").first()).toContainText(
    "Deuxième paragraphe conservé.",
  );
  await expect(dialog).toContainText("Note fictive");
  await dialog
    .getByRole("button", { name: /Article L123-1 · 2000-01-01/ })
    .click();
  await expect(dialog.locator(".legi-body").first()).toContainText(
    "Ancienne rédaction",
  );
  await dialog
    .getByRole("button", { name: /Article L123-1 · 2020-01-01/ })
    .click();
  await expect(dialog.locator(".legi-body").first()).toContainText(
    "Responsabilité contractuelle",
  );
  await dialog
    .getByRole("button", { name: "Utiliser avec l’assistant", exact: true })
    .click();
  await expect(
    dialog.getByRole("button", { name: "Ajouté à l’assistant", exact: true }),
  ).toBeDisabled();
  await dialog.getByText("Citation complète à copier", { exact: true }).click();
  await expect(dialog.getByLabel("Citation LEGI", { exact: true })).toHaveValue(
    /LEGIARTI000000000002/,
  );
  await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(
      page.getByLabel("Recherche LEGI", { exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page
      .getByRole("button", { name: "Lire et citer", exact: true })
      .click();
    await expect(dialog.locator(".legi-body").first()).toBeVisible();
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
  }
  await page.screenshot({
    path: "test-results/legi-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "Lire et citer", exact: true })
    .click();
  const saved = page.waitForResponse(
    (r) => r.url().endsWith("/api/drafts") && r.request().method() === "POST",
  );
  await dialog
    .getByRole("button", {
      name: "Créer un document avec cette citation",
      exact: true,
    })
    .click();
  const draft = await (await saved).json();
  expect(draft.html).toContain("LEGIARTI000000000002");
  expect(draft.html).toContain("Deuxième paragraphe conservé.");
  expect(draft.html).toContain("Note fictive : vérifier la date des faits.");
  expect(draft.html).toContain(
    "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000000000002",
  );
  expect(draft.html).toContain("export du 13 juillet 2025");
  const bad = await request.post("/api/legi/search", {
    headers,
    data: { at: "2020-02-31" },
  });
  expect(bad.status()).toBe(400);
  const missing = await request.get("/api/legi/articles/LEGIARTI000000000099", {
    headers,
  });
  expect(missing.status()).toBe(404);
});

test("LEGI : outils IA locaux sans Openlegi, sources retenues et contexte sélectionné", async ({
  request,
}) => {
  const bodies: any[] = [];
  const mock = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const body = JSON.parse(raw);
    bodies.push(body);
    const results = body.messages.filter((m: any) => m.role === "tool");
    const name =
      results.length === 0
        ? "rechercher_legi_local"
        : "lire_article_legi_local";
    const message =
      results.length < 2
        ? {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: `call-${results.length}`,
                type: "function",
                function: {
                  name,
                  arguments: JSON.stringify(
                    results.length === 0
                      ? { query: "responsabilité" }
                      : { id: "LEGIARTI000000000002" },
                  ),
                },
              },
            ],
          }
        : {
            role: "assistant",
            content:
              "Projet de test fondé sur [l’article local](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000000000002).",
          };
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        choices: [
          {
            message,
            finish_reason: results.length < 2 ? "tool_calls" : "stop",
          },
        ],
      }),
    );
  });
  await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r));
  try {
    const baseUrl = `http://127.0.0.1:${(mock.address() as { port: number }).port}/v1`;
    expect(
      (
        await request.post("/api/keys", {
          headers,
          data: { provider: "ollama", baseUrl },
        })
      ).ok(),
    ).toBe(true);
    const payload = {
      provider: "ollama",
      model: "legi-test",
      messages: [
        {
          role: "user",
          content: "Rédiger une note avec la source sélectionnée.",
        },
      ],
      task: "Recherche juridique",
      guided: false,
      temporary: false,
      matterId: "",
      pieceIds: [],
      legiIds: ["LEGIARTI000000000002"],
    };
    const preview = await request.post("/api/chat/preview", {
      headers,
      data: payload,
    });
    expect(preview.ok()).toBe(true);
    const { digest } = await preview.json();
    const response = await request.post("/api/chat", {
      headers,
      data: {
        ...payload,
        review: { digest, aliases: [], edits: {}, research: true },
      },
    });
    expect(response.ok()).toBe(true);
    const events = (await response.text())
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s));
    const done = events.find((e) => e.type === "done");
    expect(done, JSON.stringify(events)).toBeTruthy();
    expect(done.message.sources[0].origin).toBe("legi");
    expect(done.message.sources[0].title).toContain("2020-01-01");
    expect(done.message.tools).toEqual([
      "rechercher_legi_local",
      "lire_article_legi_local",
    ]);
    const warning = "export du 13 juillet 2025";
    expect(done.message.notices).toContain(warning);
    expect(done.message.content).not.toContain(warning);
    const messages = bodies[0].messages as { role: string; content: string }[];
    const article = "Deuxième paragraphe conservé.";
    expect(messages.find((m) => m.role === "system")?.content).not.toContain(
      article,
    );
    expect(
      messages.some((m) => m.role === "user" && m.content.includes(article)),
    ).toBe(true);
    expect(bodies[0].tools.map((t: any) => t.function.name)).toContain(
      "lire_article_legi_local",
    );
    const state = await (await request.get("/api/state", { headers })).json();
    const saved = state.conversations.find(
      (c: any) => c.id === done.conversationId,
    );
    expect(saved.legiIds).toEqual(["LEGIARTI000000000002"]);
    expect(saved.messages.at(-1).notices).toContain(warning);
    expect(saved.messages.at(-1).content).toBe(done.message.content);
  } finally {
    await new Promise<void>((r) => mock.close(() => r()));
  }
});

test("LEGI et Euro-Office : insertion dans un document ouvert et export Word", async ({
  page,
  request,
}) => {
  test.skip(
    process.env.PERITUMIA_TEST_LEGI_OFFICE !== "1",
    "Nécessite l’éditeur Euro-Office local.",
  );
  test.setTimeout(150000);
  const draft = await (
    await request.post("/api/drafts", {
      headers,
      data: {
        title: "Citation LEGI dans Word",
        matterId: "",
        html: "<p>Début du document témoin.</p>",
      },
    })
  ).json();
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page
    .locator(".document-preview")
    .filter({ hasText: draft.title })
    .click();
  await expect(
    page.getByRole("button", { name: "Citer un article LEGI", exact: true }),
  ).toBeEnabled({ timeout: 90000 });
  await page
    .getByRole("button", { name: "Citer un article LEGI", exact: true })
    .click();
  const library = page.getByRole("dialog", {
    name: "Insérer une citation LEGI",
    exact: true,
  });
  await library
    .getByLabel("Recherche LEGI", { exact: true })
    .fill("responsabilité");
  await library
    .getByRole("combobox", { name: "État dans l’export", exact: true })
    .selectOption("VIGUEUR");
  await library
    .getByRole("button", { name: "Rechercher dans LEGI", exact: true })
    .click();
  await expect(library.locator(".legi-result")).toHaveCount(1);
  await library
    .getByRole("button", { name: "Lire et citer", exact: true })
    .click();
  const article = page.getByRole("dialog", {
    name: "Code exemple — test — Article L123-1",
    exact: true,
  });
  await article
    .getByRole("button", { name: "Insérer dans le document", exact: true })
    .click();
  await expect(article.getByRole("status")).toHaveText(
    "Citation insérée dans le document.",
  );
  await article.getByRole("button", { name: "Fermer", exact: true }).click();
  await library.getByRole("button", { name: "Fermer", exact: true }).click();
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(
    page.getByText("Document Euro-Office enregistré sur cette machine.", {
      exact: true,
    }),
  ).toBeVisible({ timeout: 30000 });
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Exporter en Word", exact: true })
    .click();
  const word = await download;
  const mammoth = await import("mammoth");
  const text = (await mammoth.extractRawText({ path: (await word.path())! }))
    .value;
  expect(text).toContain("Début du document témoin.");
  expect(text).toContain(
    "Responsabilité contractuelle : rédaction fictive & test.",
  );
  expect(text).toContain("LEGIARTI000000000002");
  expect(text).toContain("Note fictive : vérifier la date des faits.");
});
