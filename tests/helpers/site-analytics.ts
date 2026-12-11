import { expect, type Page } from "@playwright/test";

export const sdkSelector = 'script[data-sdkn="@vercel/analytics/react"]';
export const testAnalytics = {
  scriptSrc: "/test-analytics/script.js",
  viewEndpoint: "/test-analytics/view",
  eventEndpoint: "/test-analytics/event",
};

type Endpoints = typeof testAnalytics;

export async function sdkEndpoints(page: Page): Promise<Endpoints> {
  return page.locator(sdkSelector).evaluate((element) => {
    const script = element as HTMLScriptElement;
    const base = script.dataset.endpoint || "/_vercel/insights";
    return {
      scriptSrc: script.src,
      viewEndpoint: new URL(
        script.dataset.viewEndpoint || base + "/view",
        document.baseURI,
      ).href,
      eventEndpoint: new URL(
        script.dataset.eventEndpoint || base + "/event",
        document.baseURI,
      ).href,
    };
  });
}

// Deployed SDK paths vary. Read them from the tagged script on a separate
// visit, before starting the assertions in a fresh browser context.
export async function discoverAnalytics(page: Page, origin: string) {
  // The discovery page is read-only. This includes writes attempted directly
  // by a regressed app, before a marked SDK script or its endpoints exist.
  await page.route("**/*", (route) =>
    ["GET", "HEAD"].includes(route.request().method())
      ? route.fallback()
      : route.abort(),
  );
  await page.goto(new URL("/confidentialite", origin).href);
  const accept = page.getByRole("button", { name: "Accepter", exact: true });
  await expect(accept).toBeVisible();
  await expect(page.locator(sdkSelector)).toHaveCount(0);
  await accept.click();
  return sdkEndpoints(page);
}

// Emulate the separately hosted script in Playwright. The installed React SDK
// supplies the beforeSend hook and the view endpoint, just as on deployment.
const simulatedScript = `
  const beforeSend = window.vaq?.findLast(([name]) => name === "beforeSend")?.[1];
  const view = { type: "pageview", url: location.href };
  const filtered = beforeSend ? beforeSend(view) : view;
  if (filtered) {
    fetch(document.currentScript.dataset.viewEndpoint ||
      (document.currentScript.dataset.endpoint || "/_vercel/insights") + "/view", {
      method: "POST",
      body: JSON.stringify({ o: filtered.url })
    });
  }
`;

export async function observeAnalytics(
  page: Page,
  origin: string,
  endpoints: Endpoints,
) {
  const script = new URL(endpoints.scriptSrc, origin);
  const view = new URL(endpoints.viewEndpoint, origin);
  const event = new URL(endpoints.eventEndpoint, origin);
  const calls = { scripts: 0, views: [] as string[], events: 0 };
  const sameResource = (url: URL, endpoint: URL) =>
    url.origin === endpoint.origin && url.pathname === endpoint.pathname;
  // Requests to a collector are counted even if no SDK tag exists yet.
  await page.route(
    (url) =>
      [script, view, event].some((endpoint) => sameResource(url, endpoint)),
    (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (sameResource(url, script)) {
        calls.scripts++;
        return route.fulfill({
          contentType: "application/javascript",
          body: simulatedScript,
        });
      }
      if (sameResource(url, view)) {
        expect(req.method()).toBe("POST");
        calls.views.push(req.postData() || "");
      } else {
        calls.events++;
      }
      return route.fulfill({ status: 204 });
    },
  );
  return calls;
}

export async function checkMobileConsent(
  page: Page,
  origin: string,
  calls: Awaited<ReturnType<typeof observeAnalytics>>,
) {
  await page.setViewportSize({ width: 390, height: 844 });
  const banner = page.getByRole("region", {
    name: "Choix de mesure d’audience",
  });
  const choices = page.getByRole("button", {
    name: "Choix de mesure d’audience",
    exact: true,
  });
  const refuse = banner.getByRole("button", { name: "Refuser", exact: true });
  const url = new URL("/confidentialite?test=donnee-a-exclure#lecture", origin)
    .href;
  await page.goto(url);
  await expect(banner).toBeVisible();
  expect(calls).toEqual({ scripts: 0, views: [], events: 0 });
  await refuse.click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await expect(banner).toHaveCount(0);
  await choices.click();
  await expect(banner).toBeVisible();
  expect(calls).toEqual({ scripts: 0, views: [], events: 0 });

  await banner.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect.poll(() => calls.views.length).toBe(1);
  expect(calls.scripts).toBe(1);
  const [acceptedView] = calls.views;
  const payload = JSON.parse(acceptedView);
  expect(payload.o).toBe(new URL("/confidentialite", origin).href);

  await choices.click();
  await Promise.all([page.waitForEvent("load"), refuse.click()]);
  await page.goto(new URL("/mentions-legales", origin).href);
  await choices.click();
  await expect(banner).toBeVisible();
  await expect(page.locator(sdkSelector)).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("peritumia.analytics-consent.v1")!)
          .allowed,
    ),
  ).toBe(false);
  expect(calls).toEqual({ scripts: 1, views: [acceptedView], events: 0 });
}
