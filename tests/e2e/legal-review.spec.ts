import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";

test("D’une pièce tardive au jugement et à sa réutilisation par le cabinet, sans IA", async ({
  page,
  context,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const request = context.request;
  async function post(url: string, data: unknown) {
    const response = await request.post(url, { headers, data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  }
  const title = "Litige de livraison fictif";
  const { id } = await post("/api/matters", {
    title,
    client: "Orme",
    area: "Civil",
    visibility: "team",
  });
  async function add(name: string, text: string) {
    const response = await request.post("/api/import", {
      headers,
      multipart: {
        matterId: id,
        file: { name, mimeType: "text/markdown", buffer: Buffer.from(text) },
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  }
  const quote = "Demande de 6 000 euros pour livraison tardive.";
  const demand = await add("Conclusions.md", quote);
  const judgment = await add(
    "Décision.md",
    "Par ces motifs, condamne au paiement de\n4 000 euros pour livraison tardive.",
  );
  const newFile = await add(
    "Justificatif.md",
    "Livraison tardive le 12 juin 2026.",
  );
  const setId = randomUUID();
  const path = "/api/matters/" + id;
  await post(path + "/litigation", {
    action: "start",
    id: setId,
    pieceId: demand.id,
    title: "Demandes",
    date: "2026-06-30",
    previousId: null,
    expected: 0,
  });
  await post(path + "/litigation", {
    action: "point",
    id: setId,
    expected: 1,
    point: {
      id: randomUUID(),
      title: "Livraison tardive",
      source: { kind: "piece", pieceId: demand.id, page: 1, offset: 0, quote },
      reply: "",
      evidenceId: null,
      status: "À traiter",
    },
  });
  await post(path + "/notes", {
    id: randomUUID(),
    expected: 0,
    content: {
      kind: "fact",
      text: "Livraison tardive",
      status: "Contesté",
      date: "2026-06-01",
      source: null,
    },
  });
  await post("/api/drafts", {
    matterId: id,
    title: "Projet de réponse",
    html: "<p>Livraison tardive le 1 juin 2026 (pièce n° 101).</p>",
  });
  let external = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/chat")) external++;
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "analyse");
  const board = page.getByRole("region", { name: "Analyse du dossier" });
  const click = (name: string) =>
    board.getByRole("button", { name, exact: true }).click();
  await click("Impact d’une pièce");
  await board.getByLabel("Pièce reçue").selectOption(newFile.id);
  await click("Analyser l’impact");
  await board.getByText("Périmètre du contrôle").click();
  await expect(board).toContainText("Projet de réponse · version 1");
  await expect(board).toContainText("Dates différentes");
  await expect(board).toContainText("Projet de réponse");
  const fact = board
    .getByRole("article")
    .filter({ hasText: "Contesté" })
    .first();
  await fact.getByText("Consigner ma relecture").click();
  await fact.getByLabel("Suite retenue").selectOption("À corriger");
  await fact.getByLabel("Créer aussi une réserve").check();
  await fact
    .getByLabel("Justification ou correction")
    .fill("Demander le bon daté.");
  await fact.getByRole("button", { name: "Enregistrer la relecture" }).click();
  await expect(fact).toContainText("Demander le bon daté.");
  await expect(fact).toContainText("Retrouver la réserve");
  await click("Contrôle contradictoire");
  await click("Contrôler le projet");
  await expect(board).toContainText("Moyen sans réponse");
  await expect(board).toContainText("Pièce introuvable");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await board.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await openMatterSection(page, "execution");
  const panel = page.getByRole("region", { name: "Exécution des décisions" });
  await panel
    .getByText("Analyser un jugement", { exact: false })
    .first()
    .click();
  await panel.getByRole("button", { name: "Ajouter une demande" }).click();
  await panel.getByLabel("Reprendre un point").selectOption({ index: 1 });
  await panel.getByLabel("Jugement à examiner").selectOption(judgment.id);
  await panel.getByRole("button", { name: /condamne au paiement/ }).click();
  await panel
    .getByLabel("Sort de la demande")
    .selectOption("Partiellement accueillie");
  await expect(panel.getByLabel("Montant accordé en euros")).toHaveValue(
    "4000",
  );
  await panel
    .getByLabel("Partie à l’origine de la demande")
    .selectOption("Client");
  await expect(panel.getByLabel("Sort de la demande")).toHaveValue(
    "À vérifier",
  );
  await expect(panel.getByLabel("Montant accordé en euros")).toHaveCount(0);
  await panel.getByLabel("Reprendre un point").selectOption({ index: 1 });
  await panel.getByRole("button", { name: /condamne au paiement/ }).click();
  await panel
    .getByLabel("Sort de la demande")
    .selectOption("Partiellement accueillie");
  await panel.getByLabel("J’ai vérifié la prétention").check();
  await panel
    .getByRole("button", { name: "Enregistrer le rapprochement" })
    .click();
  await expect(panel).toContainText(/Écart · 2\s000,00/);
  await panel.getByText("Suivre en exécution").click();
  await panel.getByLabel("Débiteur de la décision").fill("Orme");
  await panel.getByLabel("Bénéficiaire de la décision").fill("Partie adverse");
  await panel.getByLabel("J’ai contrôlé les parties").check();
  await panel
    .getByRole("button", { name: "Confirmer le suivi d’exécution" })
    .click();
  await expect(panel).toContainText(/Reste à verser · 4\s000,00/);
  await panel.getByText("Préparer le courrier au client").click();
  await panel.getByRole("checkbox", { name: /Livraison tardive/ }).check();
  await panel
    .getByRole("button", { name: "Prévisualiser le courrier" })
    .click();
  await expect(panel).toContainText("La demande de la partie adverse");
  await expect(panel).toContainText(/montant accordé est de 4\s000,00/);
  await expect(panel).not.toContainText("page 1 de la décision");
  expect(
    await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await openMatterSection(page, "analyse");
  await click("Jurisprudence du cabinet");
  await board.getByText("Préparer une fiche à partir de ce dossier").click();
  await board.getByLabel("Résultat confirmé").selectOption({ index: 1 });
  await board
    .getByLabel("Juridiction", { exact: true })
    .fill("Tribunal fictif");
  await board.getByLabel("Date de la décision").fill("2026-07-14");
  await board.getByLabel("Thème du litige").fill("Retard de livraison");
  await board.getByLabel("Argument invoqué").fill("Orme conteste le montant");
  await board.getByLabel("Motifs retenus").fill("Bon de livraison partiel");
  await board
    .getByLabel("Enseignement et limites")
    .fill("Vérifier la date de remise.");
  await click("Prévisualiser la fiche");
  await expect(board).toContainText("[client] conteste le montant");
  await expect(
    board.getByRole("button", { name: "Valider et publier cette fiche" }),
  ).toBeDisabled();
  await board
    .getByLabel("Finalité de la réutilisation")
    .fill("Retour d’expérience fictif");
  await board
    .getByLabel("Compatibilité avec la collecte initiale")
    .fill("Données de démonstration");
  await board
    .getByLabel("Base juridique retenue")
    .fill("Exercice fictif sans personne réelle");
  await board.getByLabel("Données sensibles ou pénales").fill("Absence");
  await board.getByLabel("Fin de réutilisation de la fiche").fill("2099-12-31");
  await board.getByLabel("J’ai vérifié le risque").check();
  await click("Valider et publier cette fiche");
  await expect(board.getByRole("article")).toContainText(
    "Vérifier la date de remise.",
  );
  await board.getByLabel("Rechercher dans les fiches").fill("retard");
  await click("Rechercher");
  await expect(board.getByRole("article")).toContainText("Retard de livraison");
  await click("Impact d’une pièce");
  await board.getByLabel("Pièce reçue").selectOption(newFile.id);
  await click("Analyser l’impact");
  const saved = page.waitForResponse(
    (r) => r.url().endsWith("/api/drafts") && r.request().method() === "POST",
  );
  await click("Créer la note interne Word des relectures affichées");
  const result = await saved;
  expect(result.ok()).toBe(true);
  expect((await result.json()).internalOnly).toBe(true);
  expect(external).toBe(0);
});
