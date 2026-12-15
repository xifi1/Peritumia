import { test, expect } from "@playwright/test";
import {
  checkMobileConsent,
  discoverAnalytics,
  observeAnalytics,
  sdkEndpoints,
  testAnalytics,
} from "../helpers/site-analytics";

const key = "peritumia.analytics-consent.v1";
let endpoints = testAnalytics;

test.use({ serviceWorkers: "block" });
test.beforeAll(async ({ browser, baseURL }) => {
  if (!process.env.SITE_TEST_URL) return;
  const page = await browser.newPage({ serviceWorkers: "block" });
  try {
    endpoints = await discoverAnalytics(page, baseURL!);
  } finally {
    await page.close();
  }
});

test("Analytics : pages vues sur mobile avant accord, après refus, accord et retrait", async ({
  page,
  baseURL,
}) => {
  const calls = await observeAnalytics(page, baseURL!, endpoints);
  // A script unrelated to Analytics, served outside /assets/ like an
  // infrastructure script, must execute without being counted or replaced.
  const unrelated = new URL("/test-support/widget.js", baseURL).href;
  await page.route(unrelated, (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: 'document.documentElement.dataset.widgetLoaded = "yes";',
    }),
  );
  await page.addInitScript((src) => {
    document.addEventListener("DOMContentLoaded", () => {
      const script = document.createElement("script");
      script.src = src;
      document.head.appendChild(script);
    });
  }, unrelated);
  await checkMobileConsent(page, baseURL!, calls);
  await expect(page.locator("html")).toHaveAttribute(
    "data-widget-loaded",
    "yes",
  );
});

test("Catalogue et démo restent hors mesure même avec un accord valide", async ({
  page,
  baseURL,
}) => {
  const calls = await observeAnalytics(page, baseURL!, endpoints);
  const sample = "essai-fictif-78941";
  const leaked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(sample) || request.postData()?.includes(sample))
      leaked.push(request.url());
  });
  await page.goto("/fonctionnalites");
  await page.getByRole("button", { name: "Accepter", exact: true }).click();
  for (const [path, name] of [
    ["/fonctionnalites", "Rechercher une fonctionnalité"],
    ["/demo#sources", "Rechercher une référence citée"],
  ]) {
    await page.goto(path);
    const search = page.getByRole("searchbox", { name }).first();
    await expect(search).toHaveAttribute("spellcheck", "false");
    await search.fill(sample);
    await expect(search).toHaveValue(sample);
    expect(page.url()).not.toContain(sample);
    expect(
      await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
    ).not.toContain(sample);
  }
  await page.goto("/demo#parcours/signature-simple");
  await expect(page.locator(".visit-run-context")).toContainText(
    "Simulation locale",
  );
  expect(calls).toEqual({ scripts: 0, views: [], events: 0 });
  await page
    .getByRole("link", { name: "Confidentialité", exact: true })
    .click();
  await expect(page.locator("#demo h2")).toBeInViewport();
  await expect.poll(() => calls.views.length).toBe(1);
  expect(leaked).toEqual([]);
});

test("Mesure d’audience · accès au clavier et fermeture sans enregistrement", async ({
  page,
  baseURL,
}) => {
  const calls = await observeAnalytics(page, baseURL!, endpoints);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  const banner = page.getByRole("region", {
    name: "Choix de mesure d’audience",
  });
  await expect(banner).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Aller au contenu" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", {
      name: "Aller aux options de mesure d’audience",
    }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(banner.getByRole("heading")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(banner).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(banner).toBeHidden();
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
  const reopen = page.getByRole("button", {
    name: "Choix de mesure d’audience",
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await reopen.click();
  await expect(banner.getByRole("heading")).toBeFocused();
  const pageBackground = await page
    .locator(".lp")
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    pageBackground,
  );
  await page.keyboard.press("Escape");
  await expect(reopen).toBeFocused();
  expect(calls).toEqual({ scripts: 0, views: [], events: 0 });
});

test("Analytics : consentement expiré, mobile et stockage indisponible", async ({
  page,
  baseURL,
}) => {
  const calls = await observeAnalytics(page, baseURL!, endpoints);
  await page.addInitScript(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({ allowed: true, expires: Date.now() - 1000 }),
      ),
    key,
  );
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");
  const banner = page.getByRole("region", {
    name: "Choix de mesure d’audience",
  });
  await expect(banner).toBeVisible();
  expect(calls).toEqual({ scripts: 0, views: [], events: 0 });
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await page.screenshot({ path: "test-results/consent-mobile.png" });
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error("Storage blocked for test");
    };
  });
  await banner.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect(banner.getByRole("alert")).toContainText("reste désactivée");
  expect(calls).toEqual({ scripts: 0, views: [], events: 0 });
});

test("Analytics : le retrait bloque les envois même si le stockage devient indisponible", async ({
  page,
  baseURL,
}) => {
  const calls = await observeAnalytics(page, baseURL!, endpoints);
  await page.goto("/");
  await page.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect.poll(() => calls.views.length).toBe(1);
  // The host-provided script, view and event paths must reach the React SDK.
  const configured = await sdkEndpoints(page);
  for (const [field, path] of Object.entries(endpoints)) {
    expect(configured[field as keyof typeof endpoints]).toBe(
      new URL(path, baseURL).href,
    );
  }
  const rejected = await page.evaluate(() => {
    const before = window.vaq!.find(
      (entry) => entry[0] === "beforeSend",
    )![1] as (event: { type: string; url: string }) => unknown;
    return [
      before({ type: "pageview", url: location.origin + "/app" }),
      before({ type: "event", url: location.href }),
    ];
  });
  expect(rejected).toEqual([null, null]);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error("Storage blocked for test");
    };
  });
  await page
    .getByRole("button", { name: "Choix de mesure d’audience", exact: true })
    .click();
  await page.getByRole("button", { name: "Refuser", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Effacez les données");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const result = await page.evaluate(() => {
    const before = window.vaq?.find(
      (entry) => entry[0] === "beforeSend",
    )?.[1] as (event: { type: string; url: string }) => unknown;
    return before({ type: "pageview", url: location.href });
  });
  expect(result).toBeNull();
});
