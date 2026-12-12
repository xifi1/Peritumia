import type { Matter, Piece } from "../src/types";

export function fold(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/œ/g, "oe")
    .toLocaleLowerCase("fr");
}
const months =
  "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre".split(
    " ",
  );
export type DateClue = {
  date: string;
  excerpt: string;
  page: number;
  label: string;
  action: boolean;
};
export function datesFrom(pages: Piece["pages"]) {
  const items: DateClue[] = [];
  for (const { text, number } of pages) {
    for (const match of text.matchAll(
      /\b(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})(?:er)?(?:[./-](\d{1,2})[./-]|[ \u00a0]+([a-zéû]{3,10})[ \u00a0]+)(\d{4}))\b/giu,
    )) {
      const [, y, m, d, day, month, word, year] = match;
      const mo = m || month || String(months.indexOf(fold(word)) + 1);
      const date =
        (y || year) +
        "-" +
        mo.padStart(2, "0") +
        "-" +
        (d || day).padStart(2, "0");
      const value = new Date(date + "T00:00:00Z");
      if (
        !Number.isFinite(+value) ||
        value.toISOString().slice(0, 10) !== date ||
        date < "1000"
      )
        continue;
      const at = match.index!;
      const start = Math.max(at - 92, text.lastIndexOf("\n", at) + 1);
      const end = text.indexOf("\n", at);
      const excerpt = text
        .slice(
          start,
          Math.min(at + match[0].length + 85, end < 0 ? text.length : end),
        )
        .trim();
      if (
        items.some(
          (c) => c.date === date && c.page === number && c.excerpt === excerpt,
        )
      )
        continue;
      const context = fold(excerpt);
      const action =
        /audience|comparaitre|convocation|avant le|au plus tard|echeance|repondre|conclure|delai|sous peine|communiquer|transmettre|reunion|rendez-vous|date limite/.test(
          context,
        );
      const label = /audience|comparaitre|convocation/.test(context)
        ? "Audience"
        : /conclure|conclusions/.test(context)
          ? "Conclusions"
          : /communiquer|transmettre/.test(context)
            ? "Communication de pièces"
            : "Échéance à préciser";
      items.push({ date, excerpt, page: number, label, action });
      if (items.length >= 40) return items;
    }
  }
  return items.sort((a, b) => Number(b.action) - Number(a.action));
}
export function identifyDocument(doc: Piece) {
  const text = doc.pages
    .map((p) => p.text)
    .join("\n")
    .slice(0, 160000)
    .replace(/[\u00A0\t]+/g, " ");
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const pick = (pattern: RegExp) =>
    lines
      .map((l) => l.match(pattern)?.[1]?.trim())
      .find(Boolean)
      ?.slice(0, 200) || "";
  const name = pick(
    /^(?:client(?:e)?|demande(?:ur|resse)|appelant(?:e)?|requ[ée]rant(?:e)?|d[ée]nomination(?: (?:sociale|ou raison sociale))?|raison sociale|pour|[àa] la requ[êe]te de|entre)\s*[:–-]\s*(.+)$/iu,
  );
  const adverse = pick(
    /^(?:d[ée]fende(?:ur|resse)|intim[ée]e?|partie adverse|adversaire|contre)\s*[:–-]\s*(.+)$/iu,
  );
  const court = pick(
    /^(?:juridiction\s*[:–-]\s*)?((?:tribunal (?:judiciaire|de commerce|administratif|des activit[ée]s [ée]conomiques)|cour (?:d['’]appel|administrative d['’]appel|de cassation)|conseil de prud['’]hommes)\b.*)$/iu,
  );
  const docket =
    text
      .match(
        /\b(?:R\.?\s*G\.?|r[ôo]le g[ée]n[ée]ral)\s*(?:n[°ºo]?)?\s*[:.-]?\s*([0-9]{2,4}\s*[/.-]\s*[\dA-Z-]{2,14})\b/iu,
      )?.[1]
      ?.replace(/\s/g, "") || "";
  const identifiers = lines.flatMap((line) =>
    Array.from(
      line.matchAll(
        /(?:\b(?:siren|siret|r\.?c\.?s\.?|immatriculation)[^\d\n]{0,40})(\b\d{3}[ .-]?\d{3}[ .-]?\d{3}(?:[ .-]?\d{5})?\b)(?![ .-]?\d)/gi,
      ),
      (m) => m[1].replace(/\D/g, ""),
    ),
  );
  const exhibits = new Map<string, string>();
  for (const line of lines) {
    if (!/^(?:pi[èe]ce|annexe)\s*(?:n[°ºo]?\s*)?\d+/i.test(line)) continue;
    const label = line.replace(/\s+/g, " ").slice(0, 180).trim();
    exhibits.set(label.normalize("NFC").toLocaleLowerCase("fr"), label);
    if (exhibits.size === 30) break;
  }
  const contacts = lines
    .filter((l) =>
      /[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:siège social|adresse|tél[ée]phone)\s*[:–-]|^\+33\s*\d/i.test(
        l,
      ),
    )
    .slice(0, 5)
    .map((x) => x.slice(0, 175));
  const area = [
    ["Droit social", /prud.hommes|contrat de travail|licenciement/],
    ["Droit pénal", /correctionnel|penal/],
    ["Droit administratif", /administrati[fv]/],
    ["Droit de la famille", /divorce|affaires familiales/],
    ["Droit immobilier", /copropriete|bail d.habitation/],
    [
      "Droit commercial",
      /tribunal de commerce|societe|kbis|immatriculation|contrat commercial/,
    ],
  ] as const;
  const source = fold(text);
  const title =
    [name, adverse].filter(Boolean).join(" / ") ||
    doc.name.replace(/\.[^.]+$/, "");
  return {
    name,
    adverse,
    court,
    docket,
    title: title.slice(0, 200),
    contacts,
    identifiers: [...new Set(identifiers)].slice(0, 10),
    area: area.find(([, re]) => re.test(source))?.[0] || "Droit civil",
    dates: datesFrom(doc.pages),
    exhibits: [...exhibits.values()],
  };
}
export function rankDestinations(matters: Matter[], text: string) {
  const key = (s: string) =>
    " " +
    fold(s)
      .replace(/[^\p{L}\d]+/gu, " ")
      .trim() +
    " ";
  const haystack = key(text);
  return matters
    .filter((m) => !m.closedAt)
    .flatMap((m) => {
      const reasons = [
        [m.reference, 10, "référence"],
        [m.docket, 8, "numéro RG"],
        [m.client, 5, "client"],
        [m.title, 3, "intitulé"],
      ] as const;
      const found = reasons.filter(
        ([v]) => v && v.trim().length >= 3 && haystack.includes(key(v)),
      );
      return found.length
        ? [
            {
              id: m.id,
              score: found.reduce((s, [, weight]) => s + weight, 0),
              why: found.map(([, , label]) => label).join(", "),
            },
          ]
        : [];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
}
export function mailTasks(text: string) {
  return text
    .split(/[\n]+|(?<=[.!?])\s+/)
    .filter((l) =>
      /merci de|pri[eè]re de|je vous (?:prie|invite|demande)|veuillez|[àa] (?:communiquer|transmettre|compléter|signer)|pouvez-vous|rappel|[ée]ch[ée]ance|dans un d[ée]lai|convoqu[ée]/i.test(
        l,
      ),
    )
    .slice(0, 8)
    .map((l) => l.trim().slice(0, 320));
}
