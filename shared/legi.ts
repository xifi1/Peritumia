export type LegiSummary = {
  id: string;
  textId: string;
  title: string;
  num: string;
  nature: string;
  state: string;
  start: string;
  end: string;
  url: string;
  excerpt: string;
  exportDate?: string;
};
export type LegiArticle = LegiSummary & {
  content: string;
  nota: string;
  path: string[];
  versions: {
    id: string;
    start: string;
    end: string;
    state: string;
    num: string;
  }[];
  links: { id: string; title: string; type: string }[];
};
export type LegiStatus = {
  ready: boolean;
  articles?: number;
  texts?: number;
  indexedAt?: string;
  exportDate: string;
  progress?: { phase: string; articles: number; texts: number; errors: number };
};
export const legiExportDate = "2025-07-13";
const exportLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(
  "fr-FR",
  { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" },
);
export const legiWarning = (date = legiExportDate) =>
  `Corpus LEGI local : export du ${exportLabel(date)}, sans synchronisation automatique. L’état et les dates décrivent les versions de l’export ; vérifier l’actualité du droit sur Légifrance ou via Openlegi.`;
export function legiReference(a: LegiSummary) {
  return `${a.title}, article ${a.num || a.id} — version du ${a.start || "date inconnue"}${a.end && a.end < "2999-01-01" ? ` au ${a.end} (fin exclusive)` : " (sans fin renseignée)"} · ${a.state} · ${a.id} · corpus LEGI local, export du ${exportLabel(a.exportDate ?? legiExportDate)}`;
}
export function legiCitation(a: LegiArticle) {
  const quote = a.content
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  return `${quote}${a.nota ? `\n\nNote associée : ${a.nota}` : ""}\n\n[${legiReference(a).replaceAll("[", "(").replaceAll("]", ")")}](${a.url})\n\n${legiWarning(a.exportDate)}`;
}
