import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect } from "./fixtures";
import type { Clause, NegotiationPosition } from "../../shared/clauses";
import { findWorkflow } from "../../shared/workflows";

test("Le cabinet prépare ses règles, compare les positions et assemble un ensemble épinglé", async ({
  page,
  context,
}) => {
  const headers = { "x-peritumia-client": "local" };
  const api = context.request;
  async function publish(
    title: string,
    family: string,
    party: string,
    position: NegotiationPosition,
    previous?: Clause,
  ) {
    const saved = await api.post("/api/clauses/drafts", {
      headers,
      data: {
        id: previous?.id ?? randomUUID(),
        expected: previous?.stamp ?? null,
        content: {
          title,
          family,
          party,
          position,
          contract: "Prestation de services",
          guidance: "Relire les jalons avec le cabinet.",
          body: previous
            ? "Nouvelle rédaction de la clause."
            : "Formulation initiale · " + title,
        },
      },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
    const draft: Clause = await saved.json();
    const result = await api.post("/api/clauses/publish", {
      headers,
      data: { id: draft.id, expected: draft.stamp },
    });
    expect(result.ok(), await result.text()).toBe(true);
    return (await result.json()) as Clause;
  }
  const client = await publish(
    "Paiement sur validation",
    "Prix",
    "Client",
    "client",
  );
  const receipt = await publish(
    "Recette contradictoire",
    "Livraison et recette",
    "Les deux parties",
    "balanced",
  );
  const advance = await publish(
    "Avance immédiate",
    "Prix",
    "Prestataire",
    "provider",
  );
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page
    .getByRole("button", { name: /Contrat de prestation de services/ })
    .click();
  await page
    .getByRole("button", { name: "Assembler avec le clausier" })
    .click();
  const form = page.getByRole("dialog", { name: "Assembler le contrat Word" });
  const guidance = page.getByRole("dialog", {
    name: "Guide du clausier",
    exact: true,
  });
  await form.getByLabel("Facturation", { exact: true }).selectOption(client.id);
  await form.getByLabel("Recette", { exact: true }).selectOption(receipt.id);
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 740 });
  const previewLink = form.getByRole("button", { name: /^Aperçu des clauses/ });
  await previewLink.focus();
  await page.keyboard.press("Enter");
  await expect(
    form.getByRole("heading", { name: "Aperçu des clauses" }),
  ).toBeFocused();
  await form
    .getByRole("button", { name: "Revenir à la sélection" })
    .press("Enter");
  await expect(previewLink).toBeFocused();
  await form
    .getByRole("button", { name: "Gérer le guide du clausier" })
    .click();
  await expect(
    guidance.getByRole("button", { name: "Obligations", exact: true }),
  ).toBeFocused();
  await guidance
    .getByRole("button", { name: "Ajouter une obligation" })
    .click();
  await expect(guidance.getByLabel("Rubrique obligatoire 1")).toBeFocused();
  await guidance
    .getByLabel("Rubrique obligatoire 1")
    .selectOption("facturation");
  await guidance.getByLabel("Clause obligatoire 1").selectOption(client.id);
  await guidance
    .getByRole("button", { name: "Incompatibilités", exact: true })
    .press("Enter");
  await expect(
    guidance.locator("legend").filter({ hasText: "Clauses incompatibles" }),
  ).toBeFocused();
  await guidance
    .getByRole("button", { name: "Ajouter une incompatibilité" })
    .click();
  await guidance
    .getByLabel("Première clause · paire 1")
    .selectOption(client.id);
  await guidance
    .getByLabel("Seconde clause · paire 1")
    .selectOption(advance.id);
  await guidance
    .getByRole("button", { name: "Créer un ensemble avec la sélection" })
    .click();
  await guidance
    .getByLabel("Nom de l’ensemble 1")
    .fill("Négociation du client");
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    expect(
      await guidance.evaluate(
        (dialog) => dialog.scrollWidth - dialog.clientWidth,
      ),
    ).toBeLessThanOrEqual(1);
    await expect(guidance.getByLabel("Nom de l’ensemble 1")).toBeInViewport();
  }
  await guidance
    .getByRole("button", { name: "Revenir à l’assemblage" })
    .click();
  await expect(
    form.getByRole("button", { name: "Gérer le guide du clausier" }),
  ).toBeFocused();
  await page.setViewportSize(desktop);
  await form
    .getByRole("button", { name: "Gérer le guide du clausier" })
    .click();
  await expect(guidance.getByLabel("Nom de l’ensemble 1")).toHaveValue(
    "Négociation du client",
  );
  await guidance.getByRole("button", { name: "Enregistrer le guide" }).click();

  await form.getByText("Suggestions de clauses", { exact: true }).click();
  await form
    .getByLabel("Rubrique pour les suggestions")
    .selectOption("facturation");
  await form
    .getByLabel("Partie représentée pour les suggestions")
    .fill("client");
  const suggestion = form.getByRole("article");
  for (const [position, title] of [
    ["client", client.title],
    ["balanced", receipt.title],
    ["provider", advance.title],
  ]) {
    await form.getByLabel("Position recherchée").selectOption(position);
    await expect(suggestion).toHaveCount(1);
    await expect(suggestion).toContainText(title);
  }
  await suggestion.getByRole("button", { name: /Remplacer/ }).click();
  await expect(
    suggestion.getByRole("heading", { name: advance.title }),
  ).toBeFocused();
  await expect(form.getByText(/doit inclure/)).toBeVisible();
  await form.getByLabel("Facturation", { exact: true }).selectOption(client.id);
  await form.getByLabel("Recette", { exact: true }).selectOption(advance.id);
  await expect(
    form.getByText(/sont incompatibles dans ce modèle/),
  ).toBeVisible();
  await expect(
    form.getByRole("button", { name: "Créer le contrat Word" }),
  ).toBeDisabled();
  await publish(client.title, client.family, client.party, "client", client);
  await form
    .getByRole("button", { name: "Actualiser les règles et les publications" })
    .click();
  await form
    .getByLabel("Ensemble à reprendre")
    .selectOption({ label: "Négociation du client" });
  await expect(
    form.getByText(/Choix remplacés dans cet assemblage/),
  ).toContainText(advance.title);
  await form.getByRole("button", { name: "Appliquer l’ensemble" }).click();
  await expect(form.getByText(/sont incompatibles dans ce modèle/)).toHaveCount(
    0,
  );
  const template = findWorkflow("contrat-prestation")!;
  for (const f of template.fields.filter((field) => field.required))
    await form.getByLabel(f.label).fill("Valeur du dossier");
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/drafts/assemble") &&
      response.request().method() === "POST",
  );
  await form.getByRole("button", { name: "Créer le contrat Word" }).click();
  const response = await saved;
  expect(response.ok(), await response.text()).toBe(true);
  const result = await response.json();
  expect(result.html).toContain("pt-clause:" + client.id + ":1");
  expect(result.html).toContain("pt-clause:" + receipt.id + ":1");
  expect(result.html).not.toContain("Nouvelle rédaction");
});
