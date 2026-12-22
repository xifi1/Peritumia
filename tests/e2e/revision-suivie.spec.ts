// Ne confirme aucune génération. L'aperçu seul doit distinguer les états Word.
import { cabinetTest as test, expect, seedModel } from "./fixtures";
test.skip(
  process.env.CLAUSE_OFFICE_TEST !== "1",
  "Euro-Office de test requis.",
);

for (const mode of ["direct", "assistant", "Word"]) {
  const suivi = mode !== "direct";
  const natif = mode === "Word";
  test(
    natif
      ? "Refuser la modification dans Word lorsque son suivi est déjà actif"
      : "Texte de rédaction " +
          (suivi ? "avec révision suivie" : "après remplacement direct"),
    async ({ page }) => {
      test.setTimeout(150000);
      const titre = "Test des montants " + (suivi ? "suivis" : "directs");
      const ancien = "Montant initial 730 euros.";
      const nouveau = `Montant retenu 940 euros pour l'atelier "du Sud".`;
      await seedModel(page, "openai", "modele-fictif");
      await page.route("**/api/status", async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        data.keys.openai.team = true;
        await route.fulfill({ response, json: data });
      });
      let apercus = 0;
      page.on("request", (r) => {
        if (r.url().endsWith("/api/chat/preview")) apercus++;
      });
      let appels = 0;
      await page.route("**/api/chat", async (route) => {
        appels++;
        await route.abort();
      });
      const result = await page.context().request.post("/api/drafts", {
        headers: { "x-peritumia-client": "local" },
        data: {
          title: titre,
          matterId: "",
          html: "<p>Fiche de test.</p><p>" + ancien + "</p><p>Fin du test.</p>",
        },
      });
      expect(result.ok()).toBe(true);
      await page.goto("/app");
      const bouton = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await bouton("Mes documents").click();
      await bouton("Ouvrir " + titre).click();
      const reviser = bouton("Réviser des passages");
      await expect(reviser).toBeEnabled({ timeout: 90000 });
      const bridge = page
        .frames()
        .find((f) => f.url().includes("/office-bridge/"))!;
      const word = (command: string) =>
        bridge.evaluate(
          (source) =>
            new Promise((resolve) =>
              (window as any).Asc.plugin.callCommand(
                new Function(source),
                false,
                true,
                resolve,
              ),
            ),
          command,
        );
      if (natif) await word("Api.GetDocument().SetTrackRevisions(true)");
      await reviser.click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel(/Montant initial/).check();
      await bouton("Réviser manuellement").click();
      await dialog.getByRole("textbox").fill(nouveau);
      await dialog
        .getByLabel(/suivi des modifications/)
        .setChecked(mode === "assistant");
      await bouton("Accepter").click();
      await expect(
        dialog.getByText("Remplacement transmis à Word.", { exact: true }),
      ).toBeVisible({ timeout: 15000 });
      await bouton("Enregistrer la version").click();
      await expect(
        page.getByText("Document enregistré", { exact: true }),
      ).toBeVisible({ timeout: 20000 });
      const assistant = page.locator("#writing-assistant");
      const instruction = assistant.getByLabel("Instruction de rédaction");
      const envoyer = assistant.getByRole("button", {
        name: "Envoyer",
        exact: true,
      });
      const alerte = page
        .getByRole("alert")
        .filter({ hasText: /modifications suivies/ });
      expect(await word("return Api.GetDocument().IsTrackRevisions();")).toBe(
        natif,
      );
      if (suivi) {
        // Aucune génération ni même d'aperçu si la plage brute mélange deux versions.
        await instruction.fill("Vérifier le montant.");
        await word("Api.GetDocument().MoveCursorToEnd()");
        await envoyer.click();
        await expect(alerte).toBeVisible();
        await word(
          "Api.GetDocument().GetAllParagraphs()[1].GetRange().Select()",
        );
        await envoyer.click();
        await expect(alerte).toBeVisible();
        expect(apercus).toBe(0);
        // Une autre sélection saine reste utilisable dans le même document.
        await word(
          "Api.GetDocument().GetAllParagraphs()[0].GetRange(0,5).Select()",
        );
        const extrait = page.waitForRequest("**/api/chat/preview", {
          timeout: 12000,
        });
        await envoyer.click();
        expect((await extrait).postDataJSON().editorText).toBe("Fiche");
        await bouton("Revenir sans envoyer").click();
      }
      await reviser.click();
      const passage = dialog.getByRole("checkbox", { name: /Montant retenu/ });
      await expect(passage).toHaveCount(1);
      await expect(passage).not.toHaveAccessibleName(/730 euros/);
      if (suivi)
        await expect(passage).toHaveAccessibleName(/Modifications en attente/);
      await passage.check();
      await dialog
        .getByLabel(/Consigne pour les passages/)
        .fill("Rendre la phrase plus concise.");
      const pending = page.waitForRequest("**/api/chat/preview", {
        timeout: 12000,
      });
      await bouton("Demander une proposition").click();
      const req = (await pending).postDataJSON();
      const texte = JSON.parse(req.editorText);
      expect(texte).toEqual([{ id: 2, text: nouveau }]);
      await bouton("Revenir sans envoyer").click();
      if (suivi) {
        // La lecture ne doit ni accepter ni refuser silencieusement les révisions.
        const total = await word(
          "return Object.values(Api.GetDocument().GetReviewReport()).filter(Array.isArray).flat().length",
        );
        expect(total).toBe(2);
        await word(
          natif
            ? "const doc=Api.GetDocument();doc.RejectAllRevisionChanges();doc.MoveCursorToEnd();"
            : "const doc=Api.GetDocument();doc.AcceptAllRevisionChanges();doc.MoveCursorToEnd();",
        );
      }
      await instruction.fill("Vérifier le document entier.");
      const full = page.waitForRequest("**/api/chat/preview", {
        timeout: 12000,
      });
      await envoyer.click();
      const body = (await full).postDataJSON().editorText;
      expect(body).toContain("Fiche de test.");
      expect(body).toContain(natif ? ancien : nouveau);
      expect(body).not.toContain(natif ? nouveau : ancien);
      expect(apercus).toBe(suivi ? 3 : 2);
      expect(appels).toBe(0);
    },
  );
}
