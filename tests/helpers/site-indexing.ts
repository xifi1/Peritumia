import assert from "node:assert/strict";
import { DOMParser } from "@xmldom/xmldom";
import { DomUtils, parseDocument } from "htmlparser2";

export const canonicalOrigin = "https://peritumia.fr";
export const publicPages = [
  {
    path: "/",
    heading: "dans votre environnement.",
    content: "Installez votre espace de travail.",
  },
  {
    path: "/fonctionnalites",
    heading: "Les fonctionnalités de Peritumia",
    content: "clausier",
  },
  {
    path: "/demo",
    heading: "Votre espace de travail",
    content: "Atelier des Brumes c. Mobilier Solance",
  },
  {
    path: "/mentions-legales",
    heading: "Mentions légales",
    content: "Éditeur du site",
  },
  {
    path: "/confidentialite",
    heading: "Confidentialité",
    content: "Mesure d’audience",
  },
  {
    path: "/licence",
    heading: "Licence open source",
    content: "AGPL-3.0-only",
  },
];

export function checkPublicHtml(
  body: string,
  page: (typeof publicPages)[number],
) {
  const document = parseDocument(body);
  const { getElementsByTagName: tags, textContent } = DomUtils;
  const [head] = tags("head", document);
  const [main] = tags("main", document);
  assert.ok(head && main, `Missing head or main at ${page.path}`);
  const headings = tags("h1", main);
  assert.equal(headings.length, 1, page.path);
  assert.ok(textContent(headings[0]).includes(page.heading), page.path);
  assert.ok(
    textContent(main).toLowerCase().includes(page.content.toLowerCase()),
    page.path,
  );

  const canonical = tags("link", head).filter(
    (link) => link.attribs.rel === "canonical",
  );
  assert.deepEqual(
    canonical.map((link) => link.attribs.href),
    [canonicalOrigin + page.path],
    page.path,
  );
  const meta = tags("meta", head).map((tag) => tag.attribs);
  for (const tag of meta.filter((tag) =>
    /^(robots|googlebot|bingbot)$/i.test(tag.name),
  )) {
    assert.doesNotMatch(tag.content, /\b(noindex|none)\b/i, page.path);
  }
  const descriptions = meta.filter((tag) => tag.name === "description");
  assert.equal(descriptions.length, 1, page.path);
  const description = descriptions[0].content?.trim();
  const titles = tags("title", head);
  assert.equal(titles.length, 1, page.path);
  const title = textContent(titles[0]).trim();
  assert.ok(description && title.includes("Peritumia"), page.path);
  if (page.path === "/") {
    const links = tags("a", document).map((link) => link.attribs.href);
    for (const { path } of publicPages.slice(1))
      assert.ok(links.includes(path), `Missing link to ${path}`);
  }
  return { title, description };
}

export function checkSitemap(xml: string) {
  const fail = (message: string) => assert.fail(message);
  const doc = new DOMParser({
    onError: (_level, message) => fail(message),
  }).parseFromString(xml, "text/xml");
  const namespace = "http://www.sitemaps.org/schemas/sitemap/0.9";
  assert.ok(doc.documentElement);
  assert.equal(doc.documentElement.localName, "urlset");
  assert.equal(doc.documentElement.namespaceURI, namespace);
  const urls = Array.from(doc.getElementsByTagNameNS(namespace, "url"));
  const locations = urls.map((url) => {
    const loc = url.getElementsByTagNameNS(namespace, "loc");
    assert.equal(loc.length, 1);
    return loc[0].textContent;
  });
  assert.deepEqual(
    locations.sort(),
    publicPages.map(({ path }) => canonicalOrigin + path).sort(),
  );
}

export function checkRobots(body: string) {
  assert.match(body, /^User-agent:\s*\*\s*$/im);
  assert.deepEqual(
    [...body.matchAll(/^Sitemap:\s*(\S+)/gim)].map((match) => match[1]),
    [canonicalOrigin + "/sitemap.xml"],
  );
  const paths = [
    ...publicPages.map((page) => page.path),
    "/assets/",
    "/landing/",
    "/sitemap.xml",
  ];
  for (const [, blocked] of body.matchAll(/^Disallow:[ \t]*(\/[^\s#]*)/gim)) {
    assert.ok(
      !paths.some((path) => path.startsWith(blocked)),
      `Disallow blocks a public URL: ${blocked}`,
    );
  }
}
