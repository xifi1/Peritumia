import { test, expect, type Page } from "@playwright/test";
const key = "peritumia.analytics-consent.v1";

async function mockAnalyticsScript(page: Page) {
  let requests = 0;
  // Vite serves application modules under /assets/. The SDK fetches its own
  // script separately, at a path that can change between deployments.
  await page.route((url) => !url.pathname.startsWith("/assets/"), (route) => {
    if (route.request().resourceType() !== "script") return route.fallback();
    requests++;
    return route.fulfill({ contentType: "text/javascript", body: "/* simulated */" });
  });
  return () => requests;
}

test("Analytics : aucun chargement avant consentement, refus et retrait persistants", async ({
  page,
}) => {
  const scriptRequests = await mockAnalyticsScript(page);
  await page.goto("/?test=donnee-a-exclure#installation");
  const banner = page.getByRole("region", {
    name: "Choix de mesure d’audience",
  });
  await expect(banner).toBeVisible();
  expect(scriptRequests()).toBe(0);
  await banner.getByRole("button", { name: "Refuser", exact: true }).click();
  await page.reload();
  await expect(banner).toHaveCount(0);
  expect(scriptRequests()).toBe(0);
  await page
    .getByRole("button", { name: "Choix de mesure d’audience", exact: true })
    .click();
  await banner.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect.poll(scriptRequests).toBe(1);
  if (!process.env.SITE_TEST_URL) {
    const script = page.locator('script[data-sdkn="@vercel/analytics/react"]');
    await expect(script).toHaveAttribute("src", "/test-analytics/script.js");
    await expect(script).toHaveAttribute(
      "data-view-endpoint", "/test-analytics/view",
    );
    await expect(script).toHaveAttribute(
      "data-event-endpoint", "/test-analytics/event",
    );
  }
  const sanitized = await page.evaluate(() => {
    const before = window.vaq?.find(
      (entry) => entry[0] === "beforeSend",
    )?.[1] as (event: { type: string; url: string }) => unknown;
    return [
      before({
        type: "pageview",
        url: `${location.origin}/?secret=example#private`,
      }),
      before({ type: "pageview", url: `${location.origin}/app` }),
      before({ type: "event", url: location.href }),
    ];
  });
  expect(sanitized).toEqual([
    { type: "pageview", url: new URL("/", page.url()).toString() },
    null,
    null,
  ]);
  await page
    .getByRole("button", { name: "Choix de mesure d’audience", exact: true })
    .click();
  await banner.getByRole("button", { name: "Refuser", exact: true }).click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  expect(scriptRequests()).toBe(1);
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).allowed,
      key,
    ),
  ).toBe(false);
});

test("Analytics : consentement expiré, mobile et stockage indisponible", async ({
  page,
}) => {
  const scriptRequests = await mockAnalyticsScript(page);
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
  expect(scriptRequests()).toBe(0);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.evaluate(
    () => document.documentElement.scrollWidth <= innerWidth,
  )).toBe(true);
  await page.screenshot({ path: "test-results/consent-mobile.png" });
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error("Storage blocked for test");
    };
  });
  await banner.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect(banner.getByRole("alert")).toContainText("reste désactivée");
  expect(scriptRequests()).toBe(0);
});

test("Analytics : le retrait bloque les envois même si le stockage devient indisponible", async ({
  page,
}) => {
  await mockAnalyticsScript(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean(window.vaq?.some((entry) => entry[0] === "beforeSend")),
      ),
    )
    .toBe(true);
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
