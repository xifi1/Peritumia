import type { ActFinding } from "./act-consistency";
import { fold } from "./document-review";

export type AnnexText = {
  name: string;
  pages: { number: number; text: string }[];
};

const units =
  "zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize".split(
    " ",
  );
function underHundred(n: number): string {
  if (n < 17) return units[n];
  if (n < 20) return "dix " + units[n - 10];
  const base = n >= 80 ? 80 : n >= 60 ? 60 : Math.floor(n / 10) * 10;
  const tens: Record<number, string> = {
    20: "vingt",
    30: "trente",
    40: "quarante",
    50: "cinquante",
    60: "soixante",
    80: "quatre vingt",
  };
  if (n === base) return tens[base];
  return (
    tens[base] +
    ([1, 11].includes(n - base) && base !== 80 ? " et " : " ") +
    underHundred(n - base)
  );
}
const small = new Map(
  Array.from({ length: 100 }, (_, i) => [fold(underHundred(i)), i]),
);
function triad(words: string) {
  const parts = words.split(/\bcent\b/);
  if (parts.length === 1) return small.get(words);
  if (parts.length !== 2) return;
  const hundreds = parts[0] ? small.get(parts[0].trim()) : 1;
  const rest = parts[1] ? small.get(parts[1].trim()) : 0;
  if (hundreds && hundreds <= 9 && rest !== undefined)
    return hundreds * 100 + rest;
}
function writtenEuros(text: string) {
  let rest = fold(text.replace(/[-‑]/gu, " ")).replace(
    /\b(cents|vingts|millions)\b/g,
    (w) => w.slice(0, -1),
  );
  let total = 0;
  for (const [unit, value] of [
    ["million", 1_000_000],
    ["mille", 1_000],
  ] as const) {
    const parts = rest.split(new RegExp("\\b" + unit + "\\b"));
    if (parts.length === 1) continue;
    if (parts.length !== 2) return;
    const amount = parts[0] ? triad(parts[0].trim()) : 1;
    if (!amount) return;
    total += amount * value;
    rest = parts[1].trim();
  }
  const end = rest ? triad(rest) : 0;
  if (end !== undefined) return total + end;
}
// Only compare whole euro amounts in recognisable paired notations. Skip
// malformed number words rather than guessing the intended value.
const digits = String.raw`(\d{1,3}(?:[ .\u00a0\u202f]\d{3}){1,2}|\d{1,9})(?:[,.]00)?`;
const words = "([\\p{L}][\\p{L} ‑-]{0,119}?)";
const currency = "\\s*(?:€|euros?\\b)";
const digitsFirst = new RegExp(
  "(?<![\\d,.])" +
    digits +
    currency +
    "\\s*\\(\\s*" +
    words +
    "(?:" +
    currency +
    ")?\\s*\\)",
  "giu",
);
const wordsFirst = new RegExp(
  "\\b" + words + currency + "\\s*\\(\\s*" + digits + currency + "\\s*\\)",
  "giu",
);
const months =
  "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre".split(
    " ",
  );
const datePattern =
  /\b(?:(\d{1,2})[./-](\d{1,2})[./-](\d{4})|(\d{4})-(\d{2})-(\d{2})|(\d{1,2})(?:er)?\s+(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\s+(\d{4}))\b/giu;
function dateStamp(m: RegExpMatchArray) {
  const d = Number(m[1] || m[6] || m[7]);
  const mo = m[8] ? months.indexOf(fold(m[8])) + 1 : Number(m[2] || m[5]);
  const y = Number(m[3] || m[4] || m[9]);
  const value = new Date(Date.UTC(y, mo - 1, d));
  if (
    value.getUTCDate() === d &&
    value.getUTCMonth() === mo - 1 &&
    value.getUTCFullYear() === y
  )
    return value.getTime();
}
type Fact = {
  key: string;
  value: string;
  offset: number;
  reference: string;
  stamp?: number;
};
function facts(line: string) {
  const found: Fact[] = [];
  for (const m of line.matchAll(
    /\b(préavis|durée(?: initiale)?|délai de paiement|durée de confidentialité|délai de livraison)(?:\s+(?:fixé[e]?|est|de|du contrat|à)){0,4}\s*[:=–-]?\s*(\d{1,5}\s+(?:jours?(?: ouvrés| ouvrables| calendaires)?|mois|semaines?|ans?)\b)/giu,
  )) {
    const key = m[1].toLowerCase().replace(" initiale", "");
    found.push({ key, value: fold(m[2]), offset: m.index!, reference: m[0] });
  }
  for (const m of line.matchAll(
    /\b(prix(?: total)?|loyer(?: mensuel)?|montant(?: total)?|plafond de responsabilité)\s*(?:est\s+)?(?:fixé\s+)?(?:de|à|[:=–-])?\s*(\d[\d .\u00a0\u202f]{0,17}(?:,\d{1,2})?)\s*(?:€|euros?\b)/giu,
  )) {
    const key = m[1].toLowerCase().replace(" total", "");
    found.push({
      key,
      value: String(Number(m[2].replace(/[\s.]/gu, "").replace(",", "."))),
      offset: m.index!,
      reference: m[0],
    });
  }
  for (const m of line.matchAll(
    /\b(client|prestataire|fournisseur|bailleur|preneur|employeur|salarié|vendeur|acquéreur)\s*[:=]\s*([^,;.()\n]{2,90})/giu,
  ))
    found.push({
      key: m[1].toLowerCase(),
      value: fold(m[2]),
      offset: m.index!,
      reference: m[0],
    });
  for (const m of line.matchAll(datePattern)) {
    const stamp = dateStamp(m);
    const prefix = line.slice(Math.max(0, m.index! - 48), m.index);
    const key =
      /(?:date d[’']effet|prend effet|date de début|début|entrée en vigueur)\s*(?:le|au|[:=])?\s*$/iu.test(
        prefix,
      )
        ? "effet"
        : /(?:date de fin|expiration|expire|fin|terme)\s*(?:le|au|[:=])?\s*$/iu.test(
              prefix,
            )
          ? "fin"
          : "";
    found.push({
      key,
      value: stamp === undefined ? "" : String(stamp),
      offset: m.index!,
      reference: m[0],
      stamp,
    });
  }
  return found;
}

function occurrence(
  paragraph: string,
  paragraphIndex: number,
  offset: number,
  reference: string,
): ActFinding {
  return { kind: "quality", paragraph, paragraphIndex, offset, reference };
}
function at(point: ActFinding) {
  return "Paragraphe " + (point.paragraphIndex + 1) + " · " + point.reference;
}
export function checkQuality(
  text: string,
  annexes: AnnexText[] = [],
): ActFinding[] {
  const issues: ActFinding[] = [];
  const first = new Map<
    string,
    { value: string; point: ActFinding; stamp?: number }
  >();
  const definitions = new Map<string, ActFinding>();
  const terms = new Map<string, ActFinding>();
  const lines = text.split(/\r\n|[\r\n]/);
  for (const [index, line] of lines.entries()) {
    const point = (m: RegExpMatchArray) =>
      occurrence(line, index, m.index!, m[0]);
    for (const fact of facts(line)) {
      const here = occurrence(line, index, fact.offset, fact.reference);
      if (!fact.value) {
        issues.push({ ...here, reason: "Date calendaire impossible" });
        continue;
      }
      if (!fact.key) continue;
      const other = first.get(fact.key);
      if (!other)
        first.set(fact.key, {
          value: fact.value,
          point: here,
          stamp: fact.stamp,
        });
      else if (other.value !== fact.value)
        issues.push({
          ...here,
          reason: "Mentions divergentes (« " + fact.key + " »)",
          related: at(other.point),
        });
    }
    for (const m of line.matchAll(digitsFirst)) {
      const amount = writtenEuros(m[2]);
      if (
        amount !== undefined &&
        amount !== Number(m[1].replace(/[\s.]/gu, ""))
      )
        issues.push({
          ...point(m),
          reason: "Montants en chiffres et en lettres différents",
        });
    }
    for (const m of line.matchAll(wordsFirst)) {
      // Isolate the terminal number words from the surrounding sentence.
      const value = m[1].replace(
        /^.*?(?<!\p{L})(?=(?:un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente|quarante|cinquante|soixante|cent|mille)\b)/iu,
        "",
      );
      const amount = writtenEuros(value);
      if (
        amount !== undefined &&
        amount !== Number(m[2].replace(/[\s.]/gu, ""))
      ) {
        const skip = m[1].length - value.length;
        issues.push({
          ...occurrence(line, index, m.index! + skip, m[0].slice(skip)),
          reason: "Montants en chiffres et en lettres différents",
        });
      }
    }
    for (const m of line.matchAll(
      /[«“"]\s*([A-ZÀ-ÖØ-Þ][\p{L}\d’' -]{1,58})\s*[»”"]/gu,
    )) {
      const key = fold(m[1]);
      const left = line.slice(Math.max(0, m.index! - 64), m.index);
      const right = line.slice(m.index! + m[0].length);
      if (
        /(?:ci-après|dénommé[e]?s?|désigné[e]?s?)\s*(?:(?:les?|la)\s+|l[’'])?$/iu.test(
          left,
        ) ||
        /^\s*(?:désigne|signifie|s[’']entend|est défini|:)/iu.test(right)
      ) {
        const prior = definitions.get(key);
        if (prior)
          issues.push({
            ...point(m),
            reason: "Terme défini plusieurs fois",
            related: at(prior),
          });
        else if (definitions.size < 200) definitions.set(key, point(m));
      } else if (!terms.has(key) && terms.size < 200) terms.set(key, point(m));
    }
  }
  const start = first.get("effet"),
    end = first.get("fin");
  if (
    start?.stamp !== undefined &&
    end?.stamp !== undefined &&
    end.stamp < start.stamp
  )
    issues.push({
      ...end.point,
      reason: "Fin antérieure à la prise d’effet",
      related: at(start.point),
    });
  if (definitions.size) {
    const normalized = fold(text);
    for (const [key, def] of definitions) {
      const n = normalized.indexOf(key);
      if (n >= 0 && normalized.indexOf(key, n + key.length) < 0)
        issues.push({ ...def, reason: "Terme défini sans autre occurrence" });
    }
    for (const [key, use] of terms)
      if (!definitions.has(key))
        issues.push({
          ...use,
          reason: "Terme entre guillemets sans définition repérée",
        });
  }
  for (const annex of annexes)
    for (const page of annex.pages) {
      for (const line of page.text.split(/\r\n|[\r\n]/)) {
        for (const fact of facts(line)) {
          const reference = first.get(fact.key);
          if (reference && reference.value !== fact.value)
            issues.push({
              ...reference.point,
              reason: "Écart possible avec une annexe",
              related:
                annex.name + " · p. " + page.number + " · " + fact.reference,
            });
        }
      }
    }
  return issues;
}
