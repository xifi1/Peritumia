// Run from the repository root with node scripts/capture-landing.mjs.
// Only a loopback frontend is needed. The browser has no access to the API.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { responses, searchExample, today } from "./landing-fixtures.mjs";

const server = await createServer({
  envDir: false,
  server: {
    host: "127.0.0.1",
    port: 5294,
    strictPort: true,
    hmr: false,
    watch: null,
    open: false,
  },
  plugins: [
    {
      name: "capture-offline",
      configResolved(config) {
        config.server.proxy = undefined;
      },
    },
  ],
});
let browser;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  assert.equal(origin, "http://127.0.0.1:5294/");
  browser = await chromium.launch({
    executablePath:
      process.env.PLAYWRIGHT_CHROME ||
      (process.platform === "darwin"
        ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        : undefined),
  });
  const errors = new Set();
  async function open(width) {
    const page = await browser.newPage({
      viewport: { width, height: (width * 2) / 3 },
      deviceScaleFactor: 1440 / width,
      locale: "fr-FR",
      timezoneId: "Europe/Paris",
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(30000);
    await page.clock.setFixedTime(today);

    page.on("pageerror", (error) => {
      errors.add(error.message);
      console.error(error.message);
    });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(origin).origin) {
        errors.add("Requête externe bloquée");
        return route.abort();
      }
      if (!url.pathname.startsWith("/api/")) return route.continue();
      const path = url.pathname.slice(4);
      if (!responses.has(path)) {
        errors.add(path);
        console.error("Missing", path);
        return route.abort();
      }
      return route.fulfill({ json: responses.get(path) });
    });
    return page;
  }
  let page = await open(1632);
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function home() {
    if (page.url() === origin + "app") {
      await page
        .locator(".sidebar")
        .getByRole("button", { name: "Vue d’ensemble", exact: true })
        .click();
    } else {
      await page.goto(origin + "app");
    }
    await page.locator(".recent-section .recent-row").first().waitFor();
    await page
      .getByRole("button", { name: /Préparer la réponse à Solance/ })
      .waitFor();
    await page
      .getByText("Préfacturation et règlements", { exact: true })
      .waitFor();
  }
  async function matter(title, section) {
    await home();
    await page
      .locator(".recent-section .recent-row")
      .filter({ hasText: title })
      .click();
    const selector = 'button[data-section="' + section + '"]:visible';
    const bar = page.getByRole("navigation", { name: "Dans ce dossier" });
    await bar.waitFor();
    if (await bar.locator(selector).count())
      await bar.locator(selector).click();
    else {
      await button("Toutes les rubriques du dossier").click();
      await page
        .getByRole("dialog", { name: "Rubriques du dossier" })
        .locator(selector)
        .click();
    }
    await page.locator('[data-current-section="' + section + '"]').waitFor();
  }
  const captures = new Map();
  async function capture(name) {
    await page.mouse.move(700, 20);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
    });
    const overflow = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll("dialog[open]"),
      ].some((el) => el.scrollWidth > el.clientWidth + 1),
    );
    assert(!overflow, "Débordement sur " + name);
    console.log("Capture", name);
    assert.deepEqual(
      await page.locator('[role="alert"]').allTextContents(),
      [],
    );
    assert.deepEqual([...errors], []);
    captures.set(
      name,
      await page.screenshot({
        type: "jpeg",
        quality: 95,
        animations: "disabled",
        caret: "hide",
      }),
    );
  }
  await home();
  await button("Recherche dans tout l’espace").click();
  await page.getByLabel("Recherche sémantique locale").check();
  await page
    .getByRole("dialog")
    .getByRole("combobox", { name: /^Dossier/ })
    .selectOption(searchExample.id);
  await page.getByLabel("Texte à retrouver").fill(searchExample.query);
  await page.getByText(responses.get("/search").total + " résultats").waitFor();
  await page.getByLabel("Texte à retrouver").blur();
  await capture("research");
  await page.close();
  page = await open(1308);
  await home();
  await capture("workspace");
  await button("Modèles juridiques").click();
  await button("Contrats").click();
  const search = page.getByLabel("Rechercher un modèle");
  await search.fill("accord");
  await search.blur();
  await page.getByText("Accord de confidentialité", { exact: true }).waitFor();
  await page.mouse.move(700, 20);
  await page.waitForFunction(
    () =>
      document.querySelector(".sidebar")?.getBoundingClientRect().width < 100,
  );
  await capture("templates");
  await page.clock.setFixedTime(new Date("2027-06-15T10:00:00+02:00"));
  await matter("Projet Rivage", "contrats-signes");
  await button("Comparer les contrats et avenants").click();
  await button("Analyser les actes").click();
  await page
    .getByRole("button", { name: /Valeurs divergentes/ })
    .first()
    .click();
  const comparison = page.getByRole("dialog");
  await comparison.getByText("Le préavis est de 45 jours.").waitFor();
  await comparison.getByText("Le préavis est de 30 jours.").waitFor();
  await comparison
    .getByText(/Notifications à compter du 1er juillet 2027/)
    .waitFor();
  await comparison.getByText("Page 4", { exact: true }).waitFor();
  await capture("analysis");
  await page.keyboard.press("Escape");
  await page.clock.setFixedTime(today);
  await matter("Atelier des Brumes", "gestion");
  await button("Automatisations").click();
  await button("Lancer la procédure").waitFor();
  await capture("agents");
  await page.keyboard.press("Escape");
  await matter("Atelier des Brumes", "honoraires");
  await button("Préparer la préfacturation").click();
  await page
    .getByRole("dialog")
    .getByText(/Net à payer.*260,00/)
    .waitFor();
  await capture("prebilling");
  await page.close();
  page = await open(1407);
  await page.goto(origin + "depot#espace/" + "a".repeat(31));
  await page.getByLabel("Code d’accès").fill("b".repeat(12));
  await button("Ouvrir mon espace").click();
  await page
    .getByLabel("Quel est le nom de l’autre partie ?")
    .fill("Mobilier Solance");
  await page.getByLabel(/référence de la commande/).fill("MS-417");
  await page
    .getByLabel(/motif de la contestation/)
    .selectOption("Non-conformité");
  await page
    .getByLabel("Disposez-vous du bon de réception ?")
    .selectOption("Oui");
  await page
    .getByLabel(/Quelles réserves/)
    .fill(
      "Deux plateaux présentent un éclat sur le chant, emballages déchirés.",
    );
  await page.getByText(/Brouillon chiffré enregistré/).waitFor();
  await page.getByLabel(/Quelles réserves/).blur();
  await page.evaluate(() => window.scrollTo(0, 0));
  await capture("questionnaire");
  assert.deepEqual([...errors], []);
  await mkdir("public/landing", { recursive: true });
  for (const [name, bytes] of captures)
    await writeFile("public/landing/" + name + ".jpg", bytes);
} finally {
  await browser?.close();
  await server.close();
}
await import("./optimize-landing.mjs");
