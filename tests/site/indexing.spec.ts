import { expect, test } from "@playwright/test";
import {
  canonicalOrigin,
  checkPublicHtml,
  checkRobots,
  checkSitemap,
  publicPages,
} from "../helpers/site-indexing";

test("Indexation : contenu et métadonnées des six pages dans la réponse HTML", async ({
  request,
}) => {
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const page of publicPages) {
    const response = await request.get(page.path, { maxRedirects: 0 });
    expect(response.status(), page.path).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/text\/html/i);
    if (new URL(response.url()).origin === canonicalOrigin) {
      expect(response.headers()["x-robots-tag"] ?? "").not.toMatch(
        /\b(noindex|none)\b/i,
      );
    }
    const metadata = checkPublicHtml(await response.text(), page);
    titles.add(metadata.title);
    descriptions.add(metadata.description);
  }
  expect(titles.size).toBe(publicPages.length);
  expect(descriptions.size).toBe(publicPages.length);
});

test("Indexation : robots.txt annonce le sitemap des seules pages publiques", async ({
  request,
}) => {
  const robots = await request.get("/robots.txt", { maxRedirects: 0 });
  expect(robots.status()).toBe(200);
  expect(robots.headers()["content-type"]).toMatch(/text\/plain/i);
  checkRobots(await robots.text());
  const sitemap = await request.get("/sitemap.xml", { maxRedirects: 0 });
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()["content-type"]).toMatch(
    /(?:application|text)\/xml/i,
  );
  checkSitemap(await sitemap.text());
});
