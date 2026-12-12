import type { JudilibreHit } from "./judilibre";
import type { LegalRef, CheckResult } from "./citation-audit";

export const presetColumns = [
  {
    id: "facts",
    title: "Faits déterminants",
    terms: "faits, litige, origine, circonstance",
  },
  {
    id: "asked",
    title: "Montant demandé (€)",
    terms: "demande, réclam, sollicite, prétend",
  },
  {
    id: "awarded",
    title: "Montant accordé (€)",
    terms: "condamne, alloue, octroie, fixe à",
  },
  {
    id: "ruling",
    title: "Motivation et dispositif",
    terms:
      "réponse de la cour, par ces motifs, décide, rejette, casse et annule",
  },
];
export type ResearchColumn = (typeof presetColumns)[number];
export type ResearchCell = {
  value: string;
  quote: string;
  offset: number;
  reviewer?: string;
  at?: string;
};
export type ResearchRow = {
  hit: JudilibreHit;
  at: string;
  cells: Record<string, ResearchCell>;
};
export type ResearchSheet = {
  revision: number;
  columns: ResearchColumn[];
  rows: ResearchRow[];
  writable: boolean;
  canExport: boolean;
};
export const currencyColumn = (id: string) =>
  id === "asked" || id === "awarded";
const euro =
  /\b(\d{1,3}(?:[.\s\u00a0\u202f]\d{3})+|\d{1,10})(?:,(\d{1,2}))?\s*(?:€|euros?\b|EUR\b)/i;
export function monetaryValue(value: string) {
  const m = /^(\d{1,10})(?:[,.](\d{1,2}))?$/.exec(value.trim());
  return m
    ? Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0"))
    : undefined;
}
export function findCell(text: string, column: ResearchColumn): ResearchCell {
  const terms = column.terms
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const lines = text.matchAll(/[^\n]{1,1200}/g);
  for (const line of lines) {
    const fragment = line[0].trim();
    const low = fragment.toLowerCase();
    const pos = terms.map((t) => low.indexOf(t)).find((i) => i >= 0);
    if (pos == null) continue;
    const start = Math.max(0, pos - 80);
    const quote = fragment.slice(start, start + 520);
    const offset = line.index! + line[0].indexOf(fragment) + start;
    if (currencyColumn(column.id)) {
      const amount = euro.exec(quote.slice(pos - start));
      if (!amount) continue;
      return {
        value:
          amount[1].replace(/\D/g, "") + (amount[2] ? "," + amount[2] : ""),
        quote,
        offset,
      };
    }
    return { value: quote, quote, offset };
  }
  return { value: "", quote: "", offset: 0 };
}
export function sampleStats(rows: ResearchRow[], column: string) {
  const values = rows
    .flatMap((row) => {
      const cell = row.cells[column];
      const cents = cell?.at ? monetaryValue(cell.value) : undefined;
      return cents == null ? [] : [cents];
    })
    .sort((a, b) => a - b);
  const n = values.length;
  if (!n) return "Aucun montant validé";
  const money = (v: number) =>
    new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: "EUR",
    }).format(v / 100);
  return (
    n +
    " sur " +
    rows.length +
    " · médiane " +
    money((values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2) +
    " · moyenne " +
    money(values.reduce((a, b) => a + b, 0) / n)
  );
}
export type AlertOption = {
  key: string;
  label: string;
  detail: string;
  fingerprint: string;
};
export type ResearchAlerts = {
  writable: boolean;
  options: AlertOption[];
  members: { id: string; name: string }[];
  schedules: {
    id: string;
    key: string;
    label: string;
    days: number;
    next: number;
    last: number | null;
    error: string;
    state: string;
  }[];
  alerts: {
    id: string;
    matterId: string;
    matter: string;
    at: number;
    label: string;
    message: string;
    assigned: string;
    assignee: string;
    read: boolean;
  }[];
};
export const reviewStates = [
  "À vérifier",
  "Appui confirmé",
  "Portée limitée",
  "Citation à corriger",
] as const;
export type CitationReview = {
  at: string;
  reviewer: string;
  state: (typeof reviewStates)[number];
  note: string;
  date: string;
  url: string;
  context: string;
  check?: CheckResult;
  decision?: JudilibreHit;
};
export type CitationReport = {
  matterId: string;
  version: number;
  count: number;
  entries: {
    id: string;
    ref: LegalRef;
    excerpt: string;
    history: CitationReview[];
    prior?: CitationReview;
    changed: boolean;
    related: JudilibreHit[];
  }[];
};
