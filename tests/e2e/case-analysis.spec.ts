import { test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import { randomUUID } from "node:crypto";

test("Analyse du dossier · source, écart, contre-argument relu et projet Word sans notes internes", async ({
  page,
  context,
}) => {
  const client = context.request;
  const headers = { "x-peritumia-client": "local" };
  const title = "Écart de livraison";
  async function post(url: string, data: unknown) {
    const r = await client.post(url, { headers, data });
    expect(r.ok(), await r.text()).toBe(true);
    return r.json();
  }
  const { id } = await post("/api/matters", {
    title,
    client: "Orme",
    visibility: "private",
    area: "Civil",
  });
  const add = async (name: string, text: string) => {
    const r = await client.post("/api/import", {
      headers,
      multipart: {
        matterId: id,
        file: { name, mimeType: "text/markdown", buffer: Buffer.from(text) },
      },
    });
    expect(r.ok(), await r.text()).toBe(true);
    return r.json();
  };
  const quote = "La partie demande le paiement du solde.";
  const source = await add("Conclusions.md", quote);
  await add("Bon de commande.md", "Livraison le 10 avril 2026.");
  const evidence = await add(
    "Transmission.md",
    "Orme confirme la livraison le 12 avril 2026.",
  );
  const set = randomUUID();
  const url = "/api/matters/" + id + "/litigation";
  await post(url, {
    action: "start",
    id: set,
    title: "Écritures adverses",
    date: "2026-07-12",
    pieceId: source.id,
    previousId: null,
    expected: 0,
  });
  await post(url, {
    action: "point",
    id: set,
    expected: 1,
    point: {
      id: randomUUID(),
      title: "Solde",
      source: { kind: "piece", pieceId: source.id, page: 1, offset: 0, quote },
      reply: "",
      evidenceId: null,
      status: "À traiter",
    },
  });
  let sends = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/chat")) sends++;
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "analyse");
  const pane = page.getByRole("region", { name: "Analyse du dossier" });
  const click = (name: string) =>
    pane.getByRole("button", { name, exact: true }).click();
  await click("Mémoriser cette lecture");
  await expect(pane).toContainText("Point de lecture enregistré");
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Graphe des faits");
  await pane
    .getByLabel("Explorer à partir de")
    .selectOption("doc-" + evidence.id);
  await expect(pane).toContainText("Mention à vérifier");
  expect(
    await pane.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await click("Contradictions");
  await expect(pane).toContainText("Dates différentes");
  await pane.getByLabel("Décision sur l’écart").selectOption("Écart expliqué");
  await pane.getByLabel("Explication").fill("Report documenté");
  await click("Enregistrer la décision");
  await expect(pane).toContainText("Décision enregistrée");
  await click("Contre-arguments");
  await pane.getByText("Relier un passage", { exact: true }).click();
  await pane.getByLabel("Pièce à parcourir").selectOption(evidence.id);
  await click("Ajouter en appui");
  await pane.getByLabel("Réponse au moyen").fill("Le solde est contesté.");
  await click("Avocat adverse");
  await expect(pane).toContainText("Quel extrait établit");
  await pane
    .getByLabel("Objection à anticiper", { exact: false })
    .fill("Texte interne uniquement");
  await click("Valider cette réponse");
  await expect(pane).toContainText("Réponse validée et reprise");
  await click("Contre-arguments");
  expect(
    await pane.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  const response = page.waitForResponse(
    (r) => r.url().endsWith("/api/drafts") && r.request().method() === "POST",
  );
  await click("Créer le projet Word des réponses validées");
  const draft = await (await response).json();
  expect(draft.matterId).toBe(id);
  expect(draft.html).toContain("Le solde est contesté");
  expect(draft.html).toContain("Transmission.md");
  expect(draft.html).not.toContain("Texte interne");
  expect(sends).toBe(0);
});
