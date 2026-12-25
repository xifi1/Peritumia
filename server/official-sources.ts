import { Router } from "express";
import { DomUtils, parseDocument } from "htmlparser2";
import { currentAccess } from "./access";
import { PublicError } from "./public-error";
import { limitedResponse } from "./response-limits";
import {
  officialCollections,
  officialQuery,
  officialLink,
  type OfficialCollection,
  type OfficialRecord,
  type OfficialResults,
} from "../shared/official-sources";

const bofip = "https://bofip.impots.gouv.fr";
const cellar = "https://publications.europa.eu";
function endpoint(source: OfficialCollection, query: string) {
  switch (source) {
    case "bofip":
      return bofip + "/doctrine/" + query;
    case "eurlex":
      return cellar + "/resource/celex/" + query;
    case "cnil":
      return (
        "https://www.cnil.fr/fr/recherche?" +
        new URLSearchParams({ search: query })
      );
    case "amf":
      return (
        "https://www.amf-france.org/fr/recherche/resultat?" +
        new URLSearchParams({ form: "global", key: query })
      );
  }
}

function redirect(source: OfficialCollection, url: string, location: string) {
  const next = new URL(location, url);
  if (next.username || next.password || next.port || next.search || next.hash)
    return;
  if (
    source === "bofip" &&
    next.origin === bofip &&
    /^\/(?:bofip\/\d+-PGP\.html(?:\/identifiant(?:=|%3D)BOI-[A-Z0-9-]+)?|doctrine\/pgp\/\d+-PGP)$/.test(
      next.pathname,
    )
  )
    return next.href;
  // CELLAR can supply an http URI as a resource identifier. Always request HTTPS.
  if (
    source === "eurlex" &&
    /^https?:$/.test(next.protocol) &&
    next.hostname === "publications.europa.eu" &&
    /^\/resource\/cellar\/[\da-f-]{36}(?:\.\d+){1,3}\/DOC_\d+$/i.test(
      next.pathname,
    )
  )
    return cellar + next.pathname;
}
const unavailable = () =>
  new PublicError(
    "Publication indisponible ou format inattendu. Vérifiez la référence sur le portail officiel.",
    502,
  );
class PortalUnavailable extends PublicError {}
async function readPage(
  collection: OfficialCollection,
  query: string,
  get: typeof fetch,
) {
  let url = endpoint(collection, query);
  const signal = AbortSignal.timeout(14000);
  const headers =
    collection === "eurlex"
      ? { Accept: "application/xhtml+xml", "Accept-Language": "fra" }
      : { Accept: "text/html", "Accept-Language": "fr" };
  for (let turn = 0; turn < 4; turn++) {
    const res = await get(url, {
      signal,
      headers,
      redirect: "manual",
      credentials: "omit",
    });
    if (
      res.status === 200 &&
      /^(?:text\/html|application\/xhtml\+xml)\b/i.test(
        res.headers.get("content-type") || "",
      )
    )
      return await limitedResponse(res, 4 * 1024 * 1024).text();
    await res.body?.cancel();
    if (res.status === 429 || res.status >= 500) {
      const portal = officialCollections[collection].title;
      throw new PortalUnavailable(
        res.status === 429
          ? `Le portail ${portal} limite le nombre de recherches. Réessayez plus tard.`
          : `Le portail ${portal} est temporairement indisponible. Réessayez plus tard ou consultez le portail officiel.`,
        res.status === 429 ? 429 : 503,
      );
    }
    if (![301, 302, 303, 307, 308].includes(res.status)) throw unavailable();
    const next = redirect(collection, url, res.headers.get("location") || "");
    if (!next) throw unavailable();
    url = next;
  }
  throw unavailable();
}

type Element = ReturnType<typeof DomUtils.findAll>[number];
function hasClass(name: string) {
  return (node: Element) =>
    (node.attribs.class || "").split(/\s+/).includes(name);
}
function text(element?: Element | null) {
  return element ? DomUtils.innerText(element).replace(/\s+/g, " ").trim() : "";
}
function paragraphs(root: Element) {
  return DomUtils.findAll(
    (el) => el.name === "p" || /^h[2-4]$/.test(el.name),
    root.children,
  )
    .map(text)
    .filter(Boolean)
    .join("\n\n");
}
function direct(
  url: string,
  title: string,
  date: string,
  body: string,
): OfficialRecord[] {
  if (!title || !body) throw unavailable();
  return [
    {
      url,
      title: title.slice(0, 600),
      date,
      snippet: body.slice(0, 380),
      text: body.slice(0, 300000),
      truncated: body.length > 300000,
    },
  ];
}
function extract(
  collection: OfficialCollection,
  query: string,
  html: string,
): OfficialRecord[] {
  const doc = parseDocument(html).children;
  if (collection === "bofip") {
    const article = DomUtils.findOne(
      (el) => el.name === "article" && el.attribs["data-legalid"] === query,
      doc,
    );
    const link = DomUtils.findOne(
      (el) => el.attribs.id === "zonePermalien",
      doc,
    )?.attribs.value;
    const url = link && officialLink(collection, link);
    if (
      !article ||
      !url ||
      !decodeURIComponent(url).includes("identifiant=" + query + "-")
    )
      throw unavailable();
    const body = DomUtils.findOne(
      hasClass("field--name-body"),
      article.children,
    );
    if (!body) throw unavailable();
    return direct(
      url,
      text(DomUtils.findOne((el) => el.name === "h1", article.children)),
      text(DomUtils.findOne((el) => el.attribs.id === "dateDebutPub", doc)),
      paragraphs(body),
    );
  }
  if (collection === "eurlex") {
    const content =
      DomUtils.findOne(hasClass("eli-container"), doc) ||
      DomUtils.findOne((el) => el.name === "body", doc);
    if (!content) throw unavailable();
    const title = DomUtils.findOne(hasClass("eli-main-title"), doc);
    const name = title
      ? paragraphs(title)
      : text(
          DomUtils.findOne(
            (el) =>
              hasClass("oj-doc-ti")(el) ||
              hasClass("doc-ti")(el) ||
              el.name === "h1",
            doc,
          ),
        );
    return direct(
      "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:" + query,
      name.replace(/\s+/g, " "),
      text(DomUtils.findOne(hasClass("oj-hd-date"), doc)),
      paragraphs(content),
    );
  }
  const cnil = collection === "cnil";
  const rows = DomUtils.findAll(
    cnil
      ? hasClass("views-row")
      : (el) => el.name === "tr" && el.attribs.role === "listitem",
    doc,
  );
  const records = new Map<string, OfficialRecord>();
  for (const row of rows) {
    const container = cnil
      ? DomUtils.findOne((el) => el.name === "h3", row.children)
      : row;
    if (!container) continue;
    const link = DomUtils.findOne(
      (el) =>
        el.name === "a" &&
        (cnil || hasClass("event-click-search-result-atinternet")(el)),
      container.children,
    );
    const url =
      link?.attribs.href && officialLink(collection, link.attribs.href);
    if (!url || !link || !text(link)) continue;
    const snippet = cnil
      ? text(DomUtils.findOne(hasClass("introduction"), row.children))
      : link.attribs.title || "";
    const title = cnil
      ? text(link)
      : text(DomUtils.findOne((el) => el.name === "strong", link.children)) ||
        text(link);
    records.set(url, {
      url,
      title: title.slice(0, 600),
      date: text(DomUtils.findOne(hasClass("date"), row.children)).slice(0, 60),
      snippet: snippet.slice(0, 600),
    });
    if (records.size === 10) break;
  }
  if (
    !records.size &&
    !DomUtils.findOne(
      cnil
        ? (el) =>
            el.attribs.id === "views-record-count-text" && /^0\b/.test(text(el))
        : (el) => hasClass("count")(el) && text(el) === "0",
      doc,
    )
  )
    throw unavailable();
  return [...records.values()];
}
export async function searchOfficial(
  raw: unknown,
  get: typeof fetch = fetch,
): Promise<OfficialResults> {
  const { collection, query } = officialQuery.parse(raw);
  try {
    const records = extract(
      collection,
      query,
      await readPage(collection, query, get),
    );
    return { collection, query, records, checkedAt: new Date().toISOString() };
  } catch (error) {
    if (error instanceof PortalUnavailable) throw error;
    throw unavailable();
  }
}

export const officialSourcesApi = Router();
officialSourcesApi.post("/search", async (req, res) => {
  currentAccess();
  const result = await searchOfficial(req.body);
  currentAccess();
  res.json(result);
});
