import { expect, test, type Page } from "@playwright/test";
import {
  journeys,
  journeyHref,
  type JourneySlug,
} from "../../src/demo/journeys";

const steps: Record<JourneySlug, (string | RegExp)[]> = {
  negociation: ["Repli", "Proposer dans Word", "Accepter la révision"],
  questionnaire: [
    "Mettre en pause",
    "Reprendre le questionnaire",
    "Transmettre mes réponses",
    /Réserves/,
    "Créer le projet",
  ],
  "jurisprudence-word": [
    /J’ai relu la requête publique/,
    "Rechercher sur Judilibre",
    "Retenir cet extrait",
    "Insérer en fin de document",
  ],
  declencheurs: [
    "Activer l’agent",
    "Recevoir les factures",
    "Lancer la procédure",
  ],
  prefacturation: [
    "Valider la préfacturation",
    "Rattacher la facture",
    "Enregistrer le règlement",
  ],
  comparaison: ["Retenir ce passage", "Préparer une obligation"],
  "recherche-locale": [
    /Recherche sémantique locale/,
    /Recherche sémantique locale/,
  ],
  connecteurs: [
    "Examiner ce message",
    "Classer le message",
    "Comparer avec l’agenda Outlook",
    "Confirmer la date",
  ],
  "signature-simple": [
    /J’ai vérifié le PDF fictif/,
    "Publier la demande",
    /Consentement de la signataire fictive/,
    "Simuler la signature",
    "Vérifier la preuve",
  ],
  publications: [
    /J’ai relu la requête publique/,
    "Rechercher",
    /J’ai vérifié la référence et sa version/,
    "Créer le document de citation",
  ],
  agents: ["Activer l’agent", "Analyser maintenant", "Créer un projet de note"],
};

async function fits(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return [
      root,
      ...document.querySelectorAll(".visit-lab, .lab-pane, .lp-tour-panel"),
    ]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.className || el.tagName);
  });
  expect(overflow).toEqual([]);
}

for (const width of [320, 1440]) {
  test(
    "Cabinet · les onze simulations, sans transmission ni persistance à " +
      width +
      " px",
    async ({ page, baseURL }) => {
      test.setTimeout(80000);
      await page.setViewportSize({ width, height: width === 320 ? 740 : 960 });
      const unexpected: string[] = [];
      page.on("pageerror", (err) => unexpected.push(err.message));
      page.on("websocket", () => unexpected.push("websocket"));
      page.on("request", (r) => {
        const url = new URL(r.url());
        if (
          r.method() !== "GET" ||
          url.origin !== new URL(baseURL!).origin ||
          !/^\/(demo|assets\/[^/]+|favicon\.svg)$/.test(url.pathname) ||
          ["xhr", "fetch", "ping"].includes(r.resourceType())
        )
          unexpected.push(r.url());
      });
      await page.goto("/demo");
      const storage = () =>
        page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
      const before = await storage();
      await page.getByRole("link", { name: "Essayer les 11 parcours" }).click();
      const links = page.locator(".visit-index-groups a");
      await expect(links).toHaveCount(journeys.length);
      const lab = page.locator(".visit-lab");
      const heading = page.getByRole("heading", { level: 1 });
      await fits(page);
      await links.first().click();
      for (const [index, item] of journeys.entries()) {
        await test.step(item.title, async () => {
          await expect(page).toHaveURL(
            new URL(journeyHref(item.slug), baseURL).href,
          );
          await expect(heading).toHaveText(item.title);
          await expect(page.locator(".visit-run-context span")).toBeVisible();
          await expect(page.locator(".visit-run-context span")).toContainText(
            "données fictives",
          );
          await expect(lab).toBeVisible();
          await expect(
            page.getByRole("link", { name: "Exemple du catalogue" }),
          ).toHaveAttribute("href", "/fonctionnalites#exemple/" + item.slug);
          await fits(page);
          for (const action of steps[item.slug]) {
            if (typeof action === "string")
              await lab
                .getByRole("button", { name: action, exact: true })
                .click();
            else await lab.getByRole("checkbox", { name: action }).click();
            await fits(page);
          }
          await expect(lab.getByRole("status")).toBeVisible();
          if (item.slug === "recherche-locale") {
            await lab.getByRole("button", { name: /Version A/ }).click();
            await expect(page.getByRole("dialog")).toContainText(
              "Prix annuel forfaitaire",
            );
            await page.keyboard.press("Escape");
            const search = lab.getByRole("searchbox");
            await search.fill("texte-fictif-zzzzz");
            await expect(lab.getByRole("status")).toContainText(
              "Aucun passage",
            );
            expect(page.url()).not.toContain("zzzzz");
          }
          if (item.slug === "signature-simple") {
            await lab.getByRole("button", { name: "Copie modifiée" }).click();
            await lab
              .getByRole("button", { name: "Vérifier la preuve" })
              .click();
            await expect(lab.getByRole("status")).toContainText("Échec simulé");
          }
          if (item.slug === "comparaison")
            await expect(lab.getByRole("status")).toContainText("45 jours");
          await page.getByRole("button", { name: "Recommencer" }).click();
          if (item.slug === "recherche-locale")
            await expect(lab.getByRole("searchbox")).not.toHaveValue(
              "texte-fictif-zzzzz",
            );
          else await expect(lab.getByRole("status")).toHaveCount(0);
          await page
            .getByRole("link", {
              name:
                index === journeys.length - 1
                  ? "Revoir les parcours"
                  : /^Suite ·/,
            })
            .click();
        });
      }
      await expect(links).toHaveCount(journeys.length);
      expect(await storage()).toEqual(before);
      expect(unexpected).toEqual([]);
    },
  );
}

test("Cabinet · les transitions au clavier gardent l’étape visible sur mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await page.goto("/demo#parcours/questionnaire");
  const lab = page.locator(".visit-lab");
  await expect(
    lab.getByRole("button", { name: "Mettre en pause" }),
  ).toBeVisible();
  await lab.getByRole("button", { name: "Mettre en pause" }).press("Enter");
  await expect(lab.getByRole("heading", { level: 2 }).first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    lab.getByRole("button", { name: "Reprendre le questionnaire" }),
  ).toBeFocused();
  await page.goto("/demo#parcours/connecteurs");
  await lab.getByRole("button", { name: "Examiner ce message" }).press("Enter");
  const next = lab.getByRole("button", { name: "Classer le message" });
  await expect(next).toBeInViewport({ ratio: 0.99 });
  await expect(next).toBeFocused();
});

test("Accueil · sept captures agrandissables et onze accès directs au cabinet", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  const tabs = page.getByRole("tab");
  await expect(tabs).toHaveCount(6);
  const seen = new Set<string>();
  const paths: string[] = [];
  for (const width of [320, 1366]) {
    await page.setViewportSize({ width, height: 860 });
    for (let i = -1; i < 6; i++) {
      if (i >= 0) await tabs.nth(i).click();
      const scope = page.locator(
        i === -1 ? ".lp-workspace-preview" : ".lp-tour-panel",
      );
      const trigger = scope.getByRole("button", {
        name: /Agrandir la capture/,
      });
      if (i >= 0 && width === 320)
        paths.push(
          ...(await scope
            .locator('a[href^="/demo#parcours/"]')
            .evaluateAll((list) => list.map((a) => a.getAttribute("href")!))),
        );
      await fits(page);
      await trigger.click();
      const dialog = page.getByRole("dialog");
      const img = dialog.getByRole("img");
      await expect
        .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
        .toBe(1440);
      seen.add((await img.getAttribute("src"))!);
      await dialog.getByRole("button", { name: "Taille réelle" }).click();
      await expect(img).toHaveCSS("width", "1440px");
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
    }
  }
  expect(paths.sort()).toEqual(
    journeys.map((item) => journeyHref(item.slug)).sort(),
  );
  expect(seen.size).toBe(7);
  await tabs.last().focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(tabs.last()).toHaveAttribute("aria-selected", "true");
});

test("Cabinet · navigation depuis un dossier et recherche des parcours", async ({
  page,
}) => {
  await page.goto("/demo#brumes");
  await page
    .getByRole("navigation", { name: "Parcours du dossier" })
    .getByRole("link", { name: "Préparer les honoraires" })
    .click();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Préparer les honoraires",
  );
  await page.keyboard.press("Control+k");
  await page.getByLabel("Recherche locale").fill("IMAP Outlook");
  await page.getByLabel("Recherche locale").press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Classer un message et vérifier une date",
  );
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Préparer les honoraires",
  );
  await page.getByRole("link", { name: "Exemple du catalogue" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Préfacturation et règlements",
  );
});

test("Cabinet · du pilotage à la pièce attendue, des sources à la publication", async ({
  page,
}) => {
  await page.goto("/demo#pilotage");
  await expect(page.getByRole("main")).toContainText(
    "dates de travail internes",
  );
  await page
    .getByLabel("Filtrer le pilotage par dossier")
    .selectOption("verriere");
  await expect(
    page.getByRole("heading", { name: "Pièces attendues (2)" }),
  ).toBeVisible();
  await expect(page.locator("time")).toHaveCount(1);
  await page
    .getByRole("link", { name: /Factures de chauffage collectif/ })
    .click();
  await expect(page.locator('[data-selected="true"]')).toContainText(
    "Factures de chauffage collectif",
  );
  await page
    .getByRole("link", { name: "Sources juridiques", exact: true })
    .click();
  const search = page.getByRole("searchbox", {
    name: "Rechercher une référence citée",
  });
  await search.fill("RGPD");
  await expect(page.locator(".visit-list")).toContainText(
    "au choix du responsable du traitement",
  );
  await search.fill("24-14.982");
  await page.getByRole("button", { name: /24-14.982/ }).click();
  await expect(
    page.getByRole("link", { name: /Lire sur Légifrance/ }),
  ).toHaveAttribute("href", /JURITEXT000053430199/);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 320, height: 740 });
  await fits(page);
  await page
    .getByRole("link", { name: "BOFiP, EUR-Lex et régulateurs" })
    .click();
  const panel = page.locator(".visit-lab");
  for (const fund of ["BOFiP", "AMF", "CNIL", "EUR-Lex"]) {
    await panel.getByRole("button", { name: fund, exact: true }).click();
    await expect(
      panel.getByRole("button", { name: "Rechercher", exact: true }),
    ).toBeDisabled();
    await panel
      .getByRole("checkbox", { name: /J’ai relu la requête publique/ })
      .check();
    await panel
      .getByRole("button", { name: "Rechercher", exact: true })
      .click();
    await expect(panel.getByRole("link")).toHaveAttribute("rel", /noreferrer/);
    await fits(page);
  }
});
