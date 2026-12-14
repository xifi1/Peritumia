import { fold } from "./office-intake";
export const groups = {
  matter: "Dossiers",
  piece: "Pièces",
  email: "Messages",
  draft: "Documents Word",
  conversation: "Conversations",
  decision: "Jurisprudence",
  clause: "Clausier",
  memory: "Mémoire du cabinet",
} as const;
export type SearchGroup = keyof typeof groups;
export type WorkspaceHit = {
  kind: SearchGroup;
  id: string;
  title: string;
  excerpt: string;
  mid?: string;
  matter?: string;
  page?: number;
  version?: string;
  detail?: string;
  signals?: string[];
  url?: string;
};
export type WorkspaceResults = {
  hits: WorkspaceHit[];
  total: number;
  partial: boolean;
  coverage: { items: number; pages: number; unreadable: number };
};
const ignored = new Set(
  "retrouve retrouver trouve trouver chercher recherche moi dossier dossiers les leur le la des cet cette ces aux au une un est ont ou et pour de dans en que du par nous je quelles quels qui avec dont sur pour pourrions avons tous toutes traite lesquels chaque nos sans".split(
    " ",
  ),
);
const thesaurus = [
  ["rupture", "resiliation", "denonciation", "resilier"],
  ["facture", "facturation", "factures"],
  ["preavis", "notification", "prévenance"],
  ["paiement", "reglement", "versement"],
  ["impaye", "impayes", "creance", "creances"],
  ["responsabilite", "responsable"],
  ["indemnite", "indemnites", "indemnisation"],
  ["bail", "location", "loyer"],
  ["travail", "salarie", "employeur"],
  ["contrat", "convention", "accord"],
  ["prestation", "service"],
  ["assemblee", "ag"],
  ["retrait", "retractation"],
];
export function searchTerms(q: string, related: boolean) {
  const words = fold(q).match(/[a-z0-9]+/g) ?? [];
  const useful = words.filter(
    (w) => !ignored.has(w) && (w.length > 1 || /^\d$/.test(w)),
  );
  return [...new Set(useful.length ? useful : words)].slice(0, 20).map((w) => {
    if (!related) return [w];
    const alts = thesaurus.find((l) => l.includes(w)) ?? [];
    return [
      w,
      ...alts.filter((s) => s !== w),
      ...(w.length > 5 && w.endsWith("s") ? [w.slice(0, -1)] : []),
    ];
  });
}
export function rankText(parts: string[][], input: string, related: boolean) {
  if (!parts.length) return;
  const text = fold(input);
  let score = 0,
    hits = 0,
    pos = -1;
  for (const options of parts) {
    for (const [i, word] of options.entries()) {
      const at = text.indexOf(word);
      if (at === -1) continue;
      if (pos < 0) pos = at;
      score += i === 0 ? 4 : 2;
      hits++;
      break;
    }
  }
  if (!hits || hits < (related ? Math.ceil(parts.length * 0.6) : parts.length))
    return;
  return {
    score,
    excerpt:
      (pos > 64 ? "…" : "") +
      input
        .slice(Math.max(0, pos - 64), pos + 175)
        .replace(/\s+/g, " ")
        .trim() +
      (input.length > pos + 175 ? "…" : ""),
  };
}
