import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { findWorkflow } from "../../shared/workflows";
import type { Draft } from "../../src/types";

const root = resolve("tests/fixtures/qualification");
const scenarios: {
  id: string;
  title: string;
  templateId: string;
  documents: string[];
  answers: Record<string, string>;
}[] = JSON.parse(readFileSync(join(root, "cases.json"), "utf8"));
const headers = { "x-peritumia-client": "local" };

for (const scenario of scenarios) {
  test(`Qualification sans IA : ${scenario.title}`, async ({
    page,
    request,
  }) => {
    let chatCalls = 0;
    await page.route("**/api/chat", async (route) => {
      chatCalls++;
      await route.abort();
    });
    const response = await request.post("/api/matters", {
      headers,
      data: {
        title: `FICTIF — ${scenario.title}`,
        client: "Qualification fictive",
        area: "Droit français",
      },
    });
    expect(response.status()).toBe(201);
    const matter = await response.json();
    try {
      await page.goto("/app");
      await page
        .getByRole("button", { name: "Modèles juridiques", exact: true })
        .click();
      const template = findWorkflow(scenario.templateId)!;
      await page
        .locator(".workflow-item")
        .filter({ hasText: template.title })
        .click();
      const modal = page.getByRole("dialog");
      await modal.getByLabel("Dossier de travail").selectOption(matter.id);
      for (const field of template.fields) {
        if (scenario.answers[field.id]) {
          await modal.getByLabel(field.label).fill(scenario.answers[field.id]);
        }
      }
      for (const name of scenario.documents) {
        const imported = page.waitForResponse(
          (res) =>
            res.url().endsWith("/api/import") &&
            res.request().method() === "POST",
        );
        await modal
          .getByLabel("Importer une pièce pour le modèle")
          .setInputFiles(join(root, scenario.id, name));
        expect((await imported).status()).toBe(200);
        await expect(
          modal.getByLabel("Importer une pièce pour le modèle"),
        ).toBeEnabled();
      }
      if (scenario.id === "03-comparaison") {
        await modal
          .getByLabel("Version A — référence")
          .selectOption({ label: "version-a.md" });
        await modal
          .getByLabel("Version B — à comparer")
          .selectOption({ label: "version-b.md" });
      } else {
        for (const name of scenario.documents) {
          await modal
            .getByRole("checkbox", {
              name: new RegExp(name.replaceAll(".", "\\.")),
            })
            .check();
        }
      }
      await page.screenshot({
        path: `test-results/qualification-${scenario.id}.png`,
        fullPage: true,
      });
      if (template.kind === "draft") {
        await modal
          .getByRole("button", { name: "Créer une trame Word" })
          .click();
        await expect(page.getByLabel("Titre du document")).toHaveValue(
          `${template.title} — trame`,
        );
      } else {
        // This button prepares the request locally; it does not call a provider.
        await modal.getByRole("button", { name: "Préparer avec l’IA" }).click();
        await expect(
          page.getByRole("heading", { name: template.title, exact: true }),
        ).toBeVisible();
        await expect(page.getByLabel("Votre demande juridique")).toHaveValue(
          new RegExp(template.title),
        );
        await expect(page.locator(".workflow-context")).toBeVisible();
      }
      const stateResponse = await request.get("/api/state", { headers });
      expect(stateResponse.ok()).toBeTruthy();
      const state = await stateResponse.json();
      expect(state.pieces).toHaveLength(scenario.documents.length);
      if (template.kind === "draft") {
        const draft: Draft = state.drafts.find(
          (d: Draft) => d.matterId === matter.id,
        );
        expect(draft.html).toContain(
          "aucune recherche juridique ni génération IA effectuée",
        );
        expect(draft.html).toContain("À COMPLÉTER");
      } else {
        expect(state.drafts).toHaveLength(0);
      }
      expect(state.conversations).toHaveLength(0);
      expect(chatCalls).toBe(0);
    } finally {
      if (!page.isClosed()) await page.goto("about:blank").catch(() => {});
      await request.delete(`/api/matters/${matter.id}`, { headers });
    }
  });
}
