// Capture real product screens without reading or publishing the local user's data.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
const browser = await chromium.launch({
  executablePath:
    process.env.PLAYWRIGHT_CHROME ||
    (process.platform === "darwin"
      ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
      : undefined),
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/account/onboarding")
      return route.fulfill({ json: { step: 0, status: "deferred" } });
    if (path === "/api/auth/me") return route.fulfill({json:{user:{id:"demo",name:"Camille",email:"demo@example.test"},workspace:{id:"demo",kind:"individual",role:"admin",name:"Espace personnel"},workspaces:[{id:"demo",kind:"individual",role:"admin",name:"Espace personnel"}]}});
    if (path === "/api/state")
      return route.fulfill({
        json: { matters: [], pieces: [], drafts: [], conversations: [] },
      });
    if (path === "/api/status")
      return route.fulfill({
        json: {
          localOnly: true,
          openlegi: { configured: false, connected: false, tools: 0 },
          keys: { openai: {}, anthropic: {}, mistral: {} },
        },
      });
    return route.abort();
  });
  await page.goto(
    `${process.env.LANDING_CAPTURE_URL || "http://127.0.0.1:5173"}/app`,
  );
  await page
    .getByRole("heading", { name: "Votre espace de travail" })
    .waitFor();
  await page.evaluate(() => document.fonts.ready);
  await mkdir("public/landing", { recursive: true });
  await page.screenshot({
    path: "public/landing/workspace.jpg",
    type: "jpeg",
    quality: 90,
  });
  await page
    .getByRole("button", { name: "Assistant juridique", exact: true })
    .click();
  await page.mouse.move(1400, 50);
  await page.screenshot({
    path: "public/landing/research.jpg",
    type: "jpeg",
    quality: 90,
  });
  await page
    .getByRole("button", { name: "Modèles juridiques", exact: true })
    .click();
  await page.mouse.move(1400, 50);
  await page.screenshot({
    path: "public/landing/templates.jpg",
    type: "jpeg",
    quality: 90,
  });
  await page.getByRole("button", { name: "Contrats", exact: true }).click();
  await page.screenshot({
    path: "public/landing/analysis.jpg",
    type: "jpeg",
    quality: 90,
  });
} finally {
  await browser.close();
}

await import("./optimize-landing.mjs");
