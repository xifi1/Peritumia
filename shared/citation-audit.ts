import { plain } from "./litigation-analysis";

export type LegalRef = {
  label: string;
  kind: "code" | "judicial" | "administrative" | "excerpt";
  query: string;
  code?: string;
  page: number;
  offset: number;
  quote: string;
};
export type CheckResult = {
  status:
    "Concordance textuelle" | "Divergence" | "À examiner" | "Non vérifiable";
  detail: string;
  zone?: string;
  excerpt?: string;
  offset?: number;
  end?: number;
};
export const codes = [
  "Code civil",
  "Code de procédure civile",
  "Code pénal",
  "Code de procédure pénale",
  "Code du travail",
  "Code de commerce",
  "Code de la consommation",
  "Code de justice administrative",
  "Code général des impôts",
  "Code de la sécurité sociale",
  "Code des assurances",
  "Code de la santé publique",
  "Code monétaire et financier",
  "Code de la propriété intellectuelle",
  "Code de l’urbanisme",
  "Code de l’environnement",
  "Code de la construction et de l’habitation",
  "Code des procédures civiles d’exécution",
  "Code de l’entrée et du séjour des étrangers et du droit d’asile",
] as const;
const aliases: Record<string, string> = {
  cpc: "Code de procédure civile",
  "c. civ.": "Code civil",
  "c. trav.": "Code du travail",
  cpp: "Code de procédure pénale",
  cja: "Code de justice administrative",
  cgi: "Code général des impôts",
};
const abbreviations = Object.keys(aliases);
const codeNames = [...codes, ...abbreviations]
  .map((x) =>
    x.replaceAll(".", "\\.").replaceAll("’", "[’']").replaceAll(" ", "\\s+"),
  )
  .join("|");
const article = new RegExp(
  "\\b(?:article|art\\.?)\\s+((?:[LRD]\\.?\\s*)?\\d{1,8}(?:-\\d{1,8}){0,5})(?![\\d-])(?:\\s+(?:(?:du|de la)\\s+)?(" +
    codeNames +
    ")(?![a-z]))?",
  "gi",
);
const ids = /\b(LEGIARTI|JURITEXT|CETATEXT)\d{12}\b/gi;
const pourvoi = /\b\d{2}[-‑–]\d{2}\.?\d{3}\b/g;
const administrative =
  /\b(?:Conseil d[’']État|Conseil d[’']Etat|CE|CAA|Tribunal administratif|Cour administrative d[’']appel)\b[^;\r\n«»]{0,86}?\bn[°ºo]\s*(\d{2}[a-z]{2}\d{4,5}|\d{5,7})\b/gi;
const ecli = /\bECLI:FR:[A-Z0-9]{2,12}:\d{4}:[A-Z0-9.]{3,48}(?<!\.)\b/gi;
export function auditReferences(pages: { number: number; text: string }[]) {
  const refs: LegalRef[] = [];
  for (const page of pages) {
    const hits: LegalRef[] = [];
    const add = (
      m: RegExpMatchArray,
      kind: LegalRef["kind"],
      query: string,
      code?: string,
    ) => {
      if (hits.length < 250)
        hits.push({
          kind,
          query,
          code,
          label: m[0],
          offset: m.index!,
          page: page.number,
          quote: "",
        });
    };
    for (const m of page.text.matchAll(article)) {
      const name = plain(m[2] || "");
      const code = codes.find((x) => plain(x) === name) || aliases[name];
      add(m, "code", m[1].replace(/[.\s]/g, "").toUpperCase(), code);
    }
    for (const m of page.text.matchAll(ids)) {
      const prefix = m[1].toUpperCase();
      add(
        m,
        prefix === "LEGIARTI"
          ? "code"
          : prefix === "JURITEXT"
            ? "judicial"
            : "administrative",
        m[0].toUpperCase(),
      );
    }
    for (const m of page.text.matchAll(pourvoi))
      add(
        m,
        "judicial",
        m[0].replace(/[‑–]/, "-").replace(/(\d{2}-\d{2})(\d{3})/, "$1.$2"),
      );
    for (const m of page.text.matchAll(administrative))
      add(m, "administrative", m[1].toUpperCase());
    for (const m of page.text.matchAll(ecli))
      add(
        m,
        /ECLI:FR:CE/i.test(m[0]) ? "administrative" : "judicial",
        m[0].toUpperCase(),
      );
    // Link at most one adjacent quotation. Quoted passages without a reference remain local.
    for (const m of page.text.matchAll(
      /«([^«»]{4,3000})»|“([^“”]{4,3000})”|"([^"\n]{4,3000})"/g,
    )) {
      const [a, b] = [m.index!, m.index! + m[0].length];
      let nearest: LegalRef | undefined;
      let distance = 121;
      for (const hit of hits) {
        if (hit.quote || hit.kind === "excerpt") continue;
        const end = hit.offset + hit.label.length;
        const gap = a >= end ? a - end : hit.offset >= b ? hit.offset - b : -1;
        if (gap >= 0 && gap < distance) {
          nearest = hit;
          distance = gap;
        }
      }
      const quote = (m[1] || m[2] || m[3]).trim();
      if (nearest) nearest.quote = quote;
      else if (hits.length < 250)
        hits.push({
          kind: "excerpt",
          query: "",
          label: m[0],
          offset: a,
          page: page.number,
          quote,
        });
      if (hits.length >= 250) break;
    }
    refs.push(...hits.sort((a, b) => a.offset - b.offset));
    if (refs.length >= 250) break;
  }
  return refs.slice(0, 250);
}

const zoneNames: Record<string, string> = {
  introduction: "Introduction",
  entete: "En-tête",
  expose: "Exposé du litige",
  moyens: "Moyens des parties",
  motivations: "Motivation",
  motivation: "Motivation",
  motifs: "Motifs",
  dispositif: "Dispositif",
  annexes: "Annexes",
  moyens_annexes: "Moyens annexés",
  reponse: "Réponse de la juridiction",
};

export function decisionText(raw: string) {
  const zones: { name: string; start: number; end: number }[] = [];
  let text = raw;
  try {
    const parsed = JSON.parse(raw);
    const record = parsed?.decision ?? parsed;
    if (typeof record?.text === "string") {
      text = record.text;
      for (const [key, ranges] of Object.entries(record.zones ?? {})) {
        if (!Array.isArray(ranges) || !Object.hasOwn(zoneNames, key)) continue;
        for (const z of ranges) {
          if (
            Number.isInteger(z?.start) &&
            Number.isInteger(z?.end) &&
            z.start >= 0 &&
            z.end <= text.length &&
            z.start < z.end
          )
            zones.push({ name: zoneNames[key], start: z.start, end: z.end });
        }
      }
    }
  } catch {
    /* Texte libre, fréquent dans les PDF et les réponses MCP. */
  }
  return { text, zones };
}

function zoneAt(
  text: string,
  zones: ReturnType<typeof decisionText>["zones"],
  offset: number,
  end: number,
) {
  const structured = zones.find((z) => offset >= z.start && end <= z.end);
  if (structured) return structured.name + " · zone fournie";
  if (zones.length) return;
  const headings =
    /^[ \t]*(?:#{1,4}[ \t]*)?(faits et procédure|exposé du litige|énoncé du moyen|moyens? (?:annexés?|des parties)|réponse de la cour|motifs?|motivation|par ces motifs|dispositif)(?!\p{L})/gimu;
  const last = [...text.slice(0, offset).matchAll(headings)].at(-1);
  if (last) return last[1] + " · titre repéré";
}

// Retain the original offsets despite whitespace differences and apostrophe variants.
function locate(text: string, target: string) {
  const quoted = target.trim().normalize("NFC");
  if (!quoted) return;
  const escaped = quoted
    .replace(/[.*+?^\x24{}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+")
    .replace(/[’‘']/g, "[’‘']");
  const match = new RegExp(escaped, "iu").exec(text);
  if (match) return { offset: match.index, end: match.index + match[0].length };
}
export function compareCitation(
  ref: LegalRef,
  raw: string,
  mode: "article" | "decision" | "piece" | "search",
): CheckResult {
  const { text, zones } = decisionText(raw);
  if (!text.trim())
    return { status: "Non vérifiable", detail: "Aucun texte disponible." };
  const normalize = (s: string) =>
    plain(s).replace(/[‑–]/g, "-").replace(/\./g, "");
  const key = normalize(ref.query);
  const identity =
    mode === "article" ||
    !key ||
    new RegExp(
      "(^|[^a-z0-9])" + key.replace(/[^a-z0-9:-]/g, "") + "(?=[^a-z0-9]|$)",
    ).test(normalize(raw));
  const located = locate(text, ref.quote);
  const context = located
    ? {
        offset: located.offset,
        end: located.end,
        zone: zoneAt(text, zones, located.offset, located.end),
        excerpt: text.slice(Math.max(0, located.offset - 80), located.end + 90),
      }
    : {};
  if (mode === "search")
    return {
      ...context,
      status: "À examiner",
      detail: identity
        ? "Référence repérée dans les résultats. Ouvrez la source intégrale pour la contrôler."
        : "Numéro non retrouvé dans ces résultats partiels.",
    };
  if (!identity)
    return {
      ...context,
      status: "À examiner",
      detail:
        "Le numéro demandé est absent du texte. Confirmez l’identité de la source.",
    };
  if (!ref.quote)
    return {
      status: "À examiner",
      detail: "Référence retrouvée, sans citation adjacente à confronter.",
    };
  if (!located)
    return {
      status: "Divergence",
      detail:
        "Citation introuvable à l’identique dans le texte consulté. Vérifiez la version, les coupures et la transcription.",
    };
  const isPlea = /moyen|annexe|exposé/i.test(context.zone ?? "");
  if (isPlea)
    return {
      ...context,
      status: "À examiner",
      detail:
        "Ce passage peut refléter la position d’une partie. Vérifiez les motifs et le dispositif.",
    };
  if (ref.quote.length < 15)
    return {
      ...context,
      status: "À examiner",
      detail: "Extrait trop court pour conclure à une concordance fiable.",
    };
  return {
    ...context,
    status: "Concordance textuelle",
    detail:
      "Extrait retrouvé. Vérifiez son attribution, son contexte et sa portée.",
  };
}
