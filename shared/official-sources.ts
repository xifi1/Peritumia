import { z } from "zod";

export const officialCollections = {
  bofip: {
    title: "BOFiP",
    label: "Identifiant du bulletin",
    example: "BOI-TVA-DECLA-20-30-50-20",
    hint: "Doctrine fiscale publiée. Saisissez l’identifiant sans la date de version.",
    portal: "https://bofip.impots.gouv.fr/",
  },
  eurlex: {
    title: "EUR-Lex",
    label: "Numéro CELEX",
    example: "32016R0679",
    hint: "Texte en français par numéro CELEX, via l’Office des publications de l’UE.",
    portal: "https://eur-lex.europa.eu/homepage.html?locale=fr",
  },
  cnil: {
    title: "CNIL",
    label: "Mots-clés publics",
    example: "Cookies et traceurs",
    hint: "Publications sur les données personnelles. Le moteur de la CNIL fournit les premiers résultats.",
    portal: "https://www.cnil.fr/fr/recherche",
  },
  amf: {
    title: "AMF",
    label: "Mots-clés publics",
    example: "Placements collectifs",
    hint: "Publications et doctrine de l’Autorité des marchés financiers. Le moteur du site ne couvre pas toutes les décisions.",
    portal: "https://www.amf-france.org/fr/recherche",
  },
} as const;
export type OfficialCollection = keyof typeof officialCollections;
export type OfficialRecord = {
  url: string;
  title: string;
  date: string;
  snippet: string;
  text?: string;
  truncated?: boolean;
};
export type OfficialResults = {
  collection: OfficialCollection;
  query: string;
  checkedAt: string;
  records: OfficialRecord[];
};

export const officialQuery = z
  .strictObject({
    collection: z.enum(["bofip", "eurlex", "cnil", "amf"]),
    query: z
      .string()
      .trim()
      .min(2)
      .max(128)
      .refine((q) => !/\p{Cc}/u.test(q)),
    reviewed: z.literal(true),
  })
  .transform(({ collection, query }) => ({
    collection,
    query:
      collection === "eurlex" || collection === "bofip"
        ? query.toUpperCase()
        : query,
  }))
  .refine(({ collection, query }) => {
    if (collection === "bofip")
      return (
        /^BOI(?:-[A-Z0-9]{1,12}){1,12}$/.test(query) && !/-\d{8}$/.test(query)
      );
    if (collection === "eurlex")
      return /^[0-9]\d{4}[A-Z]{1,3}\d{4,5}(?:\(\d{2}\))?(?:-\d{8})?$/.test(
        query,
      );
    return true;
  });

export function officialLink(collection: OfficialCollection, link: string) {
  try {
    const base = new URL(officialCollections[collection].portal);
    const url = new URL(link, base);
    if (url.origin !== base.origin || url.username || url.password) return;
    if (
      collection === "eurlex" &&
      !url.pathname.startsWith("/legal-content/FR/TXT/")
    )
      return;
    if (
      collection === "bofip" &&
      !/^\/bofip\/\d+-PGP\.html\/identifiant(?:=|%3D)BOI-[A-Z0-9-]+$/i.test(
        url.pathname,
      )
    )
      return;
    if (
      (collection === "amf" || collection === "cnil") &&
      !/^\/(?:fr|sites)\//.test(url.pathname)
    )
      return;
    return url.href;
  } catch {
    return;
  }
}

export function officialCitation(
  results: OfficialResults,
  source: OfficialRecord,
  quote: string,
) {
  if (
    !results.records.includes(source) ||
    !officialLink(results.collection, source.url) ||
    (quote && (!source.text?.includes(quote) || quote.length > 1500))
  )
    return;
  // createDraft interprets Markdown. Keep source content inert.
  const plain = (s: string) =>
    s.replace(/\s+/g, " ").replace(/[\\`*_{}\[\]()#+.!|<>~-]/g, "\\$&");
  const collection = officialCollections[results.collection].title;
  return [
    plain(collection + " — " + source.title),
    plain(
      (results.collection === "bofip" || results.collection === "eurlex"
        ? results.query + " · "
        : "") +
        (source.date ? source.date + " · " : "") +
        "Consulté le " +
        new Date(results.checkedAt).toLocaleString("fr-FR", {
          timeZone: "Europe/Paris",
        }) +
        " (Paris)",
    ),
    quote && "« " + plain(quote) + " »",
    "<" + source.url + ">",
  ]
    .filter(Boolean)
    .join("\n\n");
}
