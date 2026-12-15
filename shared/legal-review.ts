import type { DraftVersion, Piece } from "../src/types";
import type { FileAnalysis } from "./case-analysis";
import type { PiecePassage } from "./matter-notes";
import type { Obligation } from "./litigation";
import { checkExhibits, type ExhibitNumber } from "./exhibits";
import { communicationLabel } from "./matter-delivery";
import {
  datesOf,
  differences,
  passages,
  plain,
  amounts,
  euroTokens,
} from "./litigation-analysis";

export const outcomes = [
  "À vérifier",
  "Non retrouvée",
  "Accueillie",
  "Partiellement accueillie",
  "Rejetée",
  "Irrecevable",
  "Réservée",
] as const;
export type Outcome = (typeof outcomes)[number];
export const natures = [
  "À déterminer",
  "Somme unique",
  "Somme périodique",
  "Non chiffrée",
  "Obligation de faire",
] as const;
export type Nature = (typeof natures)[number];
export function pendingOutcome(outcome: Outcome) {
  return outcome === "À vérifier" || outcome === "Non retrouvée";
}
export type DecisionLine = {
  id: string;
  revision: number;
  title: string;
  side: "Client" | "Adversaire";
  request: PiecePassage;
  ruling: PiecePassage | null;
  judgmentId: string;
  nature: Nature;
  verified: boolean;
  outcome: Outcome;
  asked: number | null;
  awarded: number | null;
  note: string;
  obligationId?: string;
  parties?: { debtor: string; beneficiary: string };
  at: string;
};
export type ConfirmedLine = DecisionLine & { ruling: PiecePassage };
export function confirmedLine(line: DecisionLine): line is ConfirmedLine {
  return (
    !!line.verified &&
    !pendingOutcome(line.outcome) &&
    !!line.ruling &&
    line.ruling.pieceId === line.judgmentId &&
    line.nature !== "À déterminer" &&
    line.nature !== "Somme périodique"
  );
}
export function canTrack(line: DecisionLine): line is ConfirmedLine {
  return (
    confirmedLine(line) &&
    enforceable(line) &&
    (line.nature === "Somme unique" || line.nature === "Obligation de faire")
  );
}
export function enforceable(line: Pick<DecisionLine, "outcome">) {
  return (
    line.outcome === "Accueillie" || line.outcome === "Partiellement accueillie"
  );
}
// Compare the original award, never the outstanding balance after payments.
export function executionMatches(line: DecisionLine, obligation?: Obligation) {
  if (!line.obligationId) return true;
  return (
    !!obligation &&
    !!line.ruling &&
    obligation.title === line.title &&
    obligation.debtor === line.parties?.debtor &&
    obligation.beneficiary === line.parties?.beneficiary &&
    obligation.id === line.obligationId &&
    obligation.cents === line.awarded &&
    obligation.source.pieceId === line.ruling.pieceId &&
    obligation.source.page === line.ruling.page &&
    obligation.source.offset === line.ruling.offset &&
    obligation.source.quote === line.ruling.quote
  );
}
export type LessonFields = {
  court: string;
  date: string;
  theme: string;
  argument: string;
  reasoning: string;
  lesson: string;
};
export type Lesson = LessonFields & {
  outcome: Outcome;
  side: DecisionLine["side"];
  lineId: string;
  matterId: string;
  published: string;
  discrepancy?: boolean;
  expiresOn: string;
};
export type ReusePolicy = {
  purpose: string;
  compatibility: string;
  basis: string;
  sensitiveBasis: string;
  expiresOn: string;
};
export type ReviewState = {
  lines: DecisionLine[];
  canPublish: boolean;
  published: Record<string, string>;
  drafts: DraftVersion[];
  discrepancies: Record<string, string>;
  policies: Record<string, ReusePolicy>;
  suspended: string[];
};
export const resolutions = [
  "À examiner",
  "À corriger",
  "Vérifié",
  "Écarté",
] as const;
export type Resolution = {
  reserve?: string;
  status: (typeof resolutions)[number];
  note: string;
  at: string;
  revision: number;
  communication?: Communication;
};
export type Communication = {
  register: PiecePassage;
  proof: PiecePassage;
  recipient: string;
  sent: string;
};
export type Finding = {
  recordId?: string;
  kind: "Fait" | "Argument" | "Projet" | "Renvoi" | "Preuve" | "Communication";
  title: string;
  target: string;
  comparedText?: string;
  source?: PiecePassage;
  related?: PiecePassage;
  alternative?: PiecePassage;
  citedId?: string;
  reasons: string[];
  instruction: string;
  version?: DraftVersion;
};
export type Report = {
  findings: (Finding & { key: string; review?: Resolution })[];
  limited: boolean;
  version?: DraftVersion;
  scope: string[];
  counts: {
    facts: number;
    arguments: number;
    documents: number;
    passages: number;
  };
};
type DraftText = { version: DraftVersion; paragraphs: string[] };
type Corpus = Pick<FileAnalysis, "facts" | "set" | "plans">;
type Candidate = {
  text: string;
  source?: PiecePassage;
  index?: number;
  version?: DraftVersion;
};

// Compare material terms, not the similarity of two boilerplate paragraphs.
const stop = new Set(
  "dans avec cette avoir elle cela pour nous demande selon somme seront ainsi euros euro titre sous sans dont plus soit entre leurs leur selon societe compte partie parties piece pieces client conclusions tribunal cour indique quune montant article code janvier fevrier mars avril juin juillet aout septembre octobre novembre decembre".split(
    " ",
  ),
);
function terms(s: string) {
  const clean = plain(s);
  const tokens = (clean.match(/[a-z]{4,}|\d+[a-z]+/g) ?? []).filter(
    (t) => !stop.has(t),
  );
  return new Set(tokens.map((t) => t.replace(/s$/, "")));
}
function negative(s: string) {
  return /\b(?:pas|jamais|aucune?s?|ni|nullement|sans|non|point de|neanmoins pas|nulle?)\b|\b(?:ne\s+|n')[^.!?;]{1,60}\bplus\b/.test(
    plain(s),
  );
}
function labelledValues(s: string) {
  const out = new Map<string, string>();
  const clean = plain(s);
  for (const match of clean.matchAll(
    /\b(facture|solde|principal|frais|interets|penalites|prejudice|indemnite|loyer|provision|acompte|livraison|paiement|echeance|signature|reception|commande)\b(?=[^0-9;]{0,40}(\d[^;]{0,40}))/g,
  )) {
    const tail = match[2].split(/\bet\b|\bpuis\b|\bmais\b/)[0];
    const value = datesOf(tail)[0] ?? amounts(tail)[0];
    if (value) out.set(match[1], value);
  }
  return out;
}
function reviewDifferences(a: string, b: string) {
  const reasons = differences(a, b);
  if (negative(a) !== negative(b))
    reasons.push("Négation susceptible d’inverser le sens");
  if (!/\d/.test(a) && !/\d/.test(b)) return reasons;
  for (const [label, left, right] of [
    ["Dates", datesOf(a), datesOf(b)],
    ["Montants", amounts(a), amounts(b)],
  ] as const) {
    const onlyA = [...new Set(left.filter((v) => !right.includes(v)))];
    const onlyB = [...new Set(right.filter((v) => !left.includes(v)))];
    if (onlyA.length || onlyB.length) {
      const render = (values: string[]) =>
        values
          .map((v) => (label === "Montants" ? v.replace(".", ",") + " €" : v))
          .join(", ");
      if (onlyA.length)
        reasons.push(
          label + " seulement dans le texte examiné · " + render(onlyA),
        );
      if (onlyB.length)
        reasons.push(
          label + " seulement dans le passage rapproché · " + render(onlyB),
        );
    }
  }
  const second = labelledValues(b);
  for (const [key, value] of labelledValues(a)) {
    if (second.has(key) && value !== second.get(key))
      reasons.push(
        "Valeurs à rapprocher pour « " +
          key +
          " » · " +
          value +
          " / " +
          second.get(key),
      );
  }
  return reasons;
}
function indexOfPassages<T extends Candidate>(items: T[]) {
  const byTerm = new Map<string, number[]>();
  const corpus = items.map((item, i) => {
    const words = terms(item.text);
    for (const word of words) {
      const bucket = byTerm.get(word) ?? [];
      bucket.push(i);
      byTerm.set(word, bucket);
    }
    return words;
  });
  return (text: string, excluded?: Set<string>) => {
    const words = terms(text);
    const matches = new Map<number, number>();
    for (const word of words) {
      for (const i of byTerm.get(word) ?? []) {
        matches.set(i, (matches.get(i) ?? 0) + 1);
      }
    }
    let highest = 0;
    let best: { item: T; why: string[]; common: string[] } | undefined;
    for (const [i, n] of matches) {
      if (excluded?.has(items[i].source?.pieceId ?? "")) continue;
      const score = (2 * n) / (words.size + corpus[i].size);
      if (score <= highest || score < 0.18) continue;
      const item = items[i];
      const why = reviewDifferences(text, item.text);
      const common = [...corpus[i]].filter((t) => words.has(t));
      if (n < 2 && !why.length && score < 0.5) continue;
      best = { item, why, common: common.slice(0, 4) };
      highest = score;
    }
    return best;
  };
}

function compared(match: { why: string[]; common: string[] }) {
  return [...match.why, "Termes communs · " + match.common.join(", ")];
}
function extract(pieces: Piece[], limit: number) {
  const items: { text: string; source: PiecePassage }[] = [];
  for (const source of passages(pieces)) {
    if (items.length >= limit) return { items, limited: true };
    items.push({ text: source.quote, source });
  }
  return { items, limited: false };
}
function paragraphs(drafts: DraftText[]) {
  return drafts.flatMap(({ version, paragraphs }) =>
    paragraphs.map((text, index) => ({ text, index: index + 1, version })),
  );
}
export function impactOf(piece: Piece, info: Corpus, drafts: DraftText[]) {
  const data = extract([piece], 3000);
  const match = indexOfPassages(data.items);
  const findings: Finding[] = [];
  const facts = info.facts.slice(0, 150);
  const points = (info.set?.points ?? []).slice(0, 150);
  const sections = paragraphs(drafts);
  const comparedSections = sections.slice(0, 600);
  for (const fact of facts) {
    const found = match(fact.text + " " + fact.date);
    if (!found || fact.source?.pieceId === piece.id) continue;
    findings.push({
      kind: "Fait",
      recordId: fact.id + "/" + fact.revision,
      title: fact.status,
      target: [fact.text, fact.date].filter(Boolean).join(" · "),
      related: fact.source ?? undefined,
      source: found.item.source,
      reasons: compared(found),
      instruction:
        "Vérifiez la date et la qualification du fait dans la chronologie.",
    });
  }
  for (const p of points) {
    const found = match([p.title, p.reply, p.source?.quote].join(" "));
    if (!found || p.source?.pieceId === piece.id) continue;
    findings.push({
      kind: "Argument",
      recordId:
        info.set!.id + "/" + p.id + "/" + (info.plans[p.id]?.revision ?? 0),
      title: p.title,
      target: p.reply || p.source?.quote || p.status,
      related: p.source ?? undefined,
      source: found.item.source,
      reasons: [
        ...compared(found),
        ...(info.plans[p.id]?.approved ? ["Réponse déjà validée"] : []),
      ],
      instruction:
        "La nouvelle pièce appuie-t-elle la réponse ou impose-t-elle de la revoir ?",
    });
  }
  for (const p of comparedSections) {
    const found = match(p.text);
    if (!found) continue;
    findings.push({
      kind: "Projet",
      title: p.version.title + " · § " + p.index,
      version: p.version,
      target: p.text,
      source: found.item.source,
      reasons: compared(found),
      instruction:
        "Contrôlez cette formulation dans le projet avant le prochain visa.",
    });
  }
  return {
    findings,
    limited:
      data.limited ||
      facts.length < info.facts.length ||
      points.length < (info.set?.points.length ?? 0) ||
      sections.length > comparedSections.length,
    counts: {
      facts: facts.length,
      arguments: points.length,
      documents: new Set(comparedSections.map((p) => p.version.id)).size,
      passages: data.items.length,
    },
  };
}

export function challengeDraft(
  draft: DraftText,
  info: Corpus,
  pieces: Piece[],
  register: ExhibitNumber[] = pieces,
) {
  const { version } = draft;
  const data = extract(pieces, 4000);
  const matchEvidence = indexOfPassages(data.items);
  const perPiece = new Map<
    string,
    ReturnType<typeof indexOfPassages<(typeof data.items)[number]>>
  >();
  const communications = new Set<string>();
  const sections = paragraphs([draft]).slice(0, 600);
  const matchDraft = indexOfPassages(sections);
  const findings: Finding[] = [];
  const points = (info.set?.points ?? []).slice(0, 150);
  const facts = info.facts.slice(0, 150);
  for (const p of points) {
    const hit = matchDraft(p.reply || [p.title, p.source?.quote].join(" "));
    const plan = info.plans[p.id];
    const reasons = [
      ...(!hit ? ["Réponse non repérée dans le projet"] : hit.why),
      ...(!p.reply ? ["Moyen sans réponse"] : []),
      ...(!plan?.approved ? ["Réponse à valider"] : []),
      ...(!p.evidenceId && !plan?.evidence.some((e) => e.side === "Appui")
        ? ["Appui à préciser"]
        : []),
      ...(plan?.gap ? ["Lacune · " + plan.gap] : []),
      ...(plan?.counter ? ["Objection · " + plan.counter] : []),
    ];
    if (!reasons.length) continue;
    findings.push({
      kind: "Argument",
      recordId:
        info.set!.id + "/" + p.id + "/" + (info.plans[p.id]?.revision ?? 0),
      title: p.title + (hit ? " · § " + hit.item.index : ""),
      version,
      target: hit?.item.text ?? p.reply,
      comparedText: hit ? p.reply || p.title : undefined,
      source: p.source ?? undefined,
      reasons,
      instruction:
        "Où les écritures répondent-elles à ce moyen et sur quelle preuve ?",
    });
  }
  for (const fact of facts) {
    const hit = matchDraft(fact.text + " " + fact.date);
    if (!hit) continue;
    const contrary = fact.evidence?.find((e) => e.role === "Contredit");
    if (fact.status === "Établi" && !contrary && !hit.why.length && fact.source)
      continue;
    findings.push({
      kind: "Fait",
      recordId: fact.id + "/" + fact.revision,
      title: fact.text + " · § " + hit.item.index,
      version,
      target: hit.item.text,
      comparedText: [fact.text, fact.date].filter(Boolean).join(" · "),
      source: fact.source ?? undefined,
      related: contrary?.source,
      reasons: [
        "Fait · " + fact.status,
        ...hit.why,
        ...(!fact.source ? ["Sans justificatif"] : []),
        ...(contrary ? ["Preuve contraire"] : []),
      ],
      instruction:
        "Le projet présente-t-il comme certain un élément encore discuté ?",
    });
  }
  for (const p of sections) {
    if (findings.length > 150) break;
    const refs = checkExhibits(p.text, register);
    const identified = refs.map((ref) => {
      if (ref.names.length !== 1 || ref.manualRangeEnd) return { ref };
      const piece = pieces.find((item) =>
        ref.side === "adverse"
          ? item.opponentNumber === ref.number
          : !item.opponentNumber && item.number === ref.number,
      );
      return { ref, piece };
    });
    const cited = new Set(
      identified.flatMap(({ piece }) => (piece ? [piece.id] : [])),
    );
    const alternative =
      refs.length ||
      datesOf(p.text).length ||
      /\d\s*(?:€|eur\b|euros?\b)/i.test(p.text)
        ? matchEvidence(p.text, cited)
        : undefined;
    for (const { ref, piece } of identified) {
      if (findings.length > 150) break;
      const label = "Pièce " + ref.side + " n° " + ref.number;
      if (ref.names.length === 1 && !ref.manualRangeEnd) {
        if (piece && !perPiece.has(piece.id))
          perPiece.set(
            piece.id,
            indexOfPassages(
              data.items.filter((s) => s.source.pieceId === piece.id),
            ),
          );
        const hit = piece && perPiece.get(piece.id)?.(p.text);
        if (!hit || hit.why.length)
          findings.push({
            kind: "Preuve",
            citedId: piece?.id,
            title: label + " · § " + p.index,
            version,
            target: p.text,
            source: hit?.item.source,
            alternative: alternative?.item.source,
            reasons: hit
              ? hit.why
              : [
                  "Référence non vérifiable · aucun extrait proche dans la pièce citée ou texte hors périmètre",
                ],
            instruction:
              "Vérifiez le passage de la pièce citée et son numéro dans le bordereau.",
          });
        if (piece && !communications.has(piece.id)) {
          communications.add(piece.id);
          findings.push({
            kind: "Communication",
            citedId: piece.id,
            title: label + " · " + (piece.label || piece.name),
            version,
            target: p.text,
            source: hit?.item.source,
            reasons: [
              ...(!piece.opponentNumber && !communicationLabel(piece)
                ? [
                    "Pièce interne · vérifier sa communicabilité avant toute remise",
                  ]
                : []),
              "Communication à documenter · contrôlez le bordereau et la preuve de transmission.",
            ],
            instruction:
              "Vérifiez la version de la pièce, les destinataires et la date effective de communication.",
          });
        }
        continue;
      }
      findings.push({
        kind: "Renvoi",
        recordId: ref.manualRangeEnd?.toString(),
        title: label + " · § " + p.index,
        version,
        target: p.text,
        reasons: [
          ref.manualRangeEnd
            ? "Plage à vérifier"
            : ref.names.length
              ? "Renvoi ambigu"
              : "Pièce introuvable",
        ],
        instruction: "Corrigez la référence ou complétez le bordereau.",
      });
    }
    if (refs.length) continue;
    if (!datesOf(p.text).length && !/\d\s*(?:€|eur\b|euros?\b)/i.test(p.text))
      continue;
    const hit = alternative;
    const reasons = [
      ...(hit?.why ?? []),
      ...(!hit ? ["Aucun extrait proche repéré"] : []),
      "Aucun renvoi dans le paragraphe",
    ];
    if (reasons.length)
      findings.push({
        kind: "Preuve",
        title: "Date ou montant · § " + p.index,
        version,
        target: p.text,
        source: hit?.item.source,
        reasons,
        instruction:
          "Quelle pièce établit précisément cette date ou ce montant ?",
      });
  }
  const examined = new Map<string, number>();
  for (const item of data.items)
    examined.set(
      item.source.pieceId,
      (examined.get(item.source.pieceId) ?? 0) + 1,
    );
  const last = data.items.at(-1)?.source.pieceId;
  return {
    pieceScope: pieces.map(
      (p) =>
        (p.label || p.name) +
        " · " +
        (!examined.has(p.id)
          ? "non examinée"
          : examined.get(p.id) +
            " passage(s)" +
            (data.limited && p.id === last
              ? " · potentiellement partielle"
              : "")),
    ),
    version,
    findings,
    limited:
      data.limited ||
      pieces.some((p) => !examined.has(p.id)) ||
      draft.paragraphs.length > sections.length ||
      facts.length < info.facts.length ||
      points.length < (info.set?.points.length ?? 0),
    counts: {
      facts: facts.length,
      arguments: points.length,
      documents: 1,
      passages: data.items.length,
    },
  };
}

export function periodic(text: string) {
  return /\b(?:par|chaque|tous les|toutes les) (?:\d+ )?(?:jour|mois|semaine|trimestre|semestre|an|annee)s?\b|\b(?:mensuel|trimestriel|semestriel|annuel|hebdomadaire|journalier|quotidien|mensualite|rente|astreinte)\w*\b|\/\s*(?:j|jour|mois|an)\b/.test(
    plain(text),
  );
}
const rejectionOfSurplus =
  /\brejette (?:le )?surplus(?: de (?:la|sa|cette|leurs?|ses|des) demandes?)?[.\s;]*$/;
export function partialAward(text: string) {
  const clean = plain(text);
  return (
    rejectionOfSurplus.test(clean) &&
    /\b(?:condamne|alloue|ordonne)\b/.test(clean) &&
    !deniesAward(clean.replace(rejectionOfSurplus, ""))
  );
}
export function deniesAward(text: string) {
  return /\b(?:rejette|deboute|irrecevable|refuse|n'y a pas lieu|non lieu)\b|\b(?:ne\s+|n')[^.!?;]{0,80}\b(?:pas|aucun|jamais|plus|point)\b|\b(?:aucune?|pas de|sans) (?:somme|condamnation|paiement|indemnite)\b/.test(
    plain(text),
  );
}
export function amountHint(text: string) {
  const clean = plain(text);
  if (
    periodic(clean) ||
    negative(clean) ||
    (deniesAward(clean) && !partialAward(clean))
  )
    return "";
  if ((clean.match(/€|\beuros?\b|\beur\b/g) ?? []).length !== 1) return "";
  const values = euroTokens(clean);
  if (values.length !== 1) return "";
  const { sign, whole, separator, decimal } = values[0];
  if (
    sign ||
    separator === "." ||
    whole.length > 9 ||
    !Number(whole + (decimal ?? ""))
  )
    return "";
  return whole + (decimal ? "," + decimal : "");
}
export function samePassage(a: PiecePassage, b: PiecePassage) {
  return (
    plain(a.quote) === plain(b.quote) ||
    (a.pieceId === b.pieceId &&
      a.page === b.page &&
      a.offset < b.offset + b.quote.length &&
      b.offset < a.offset + a.quote.length)
  );
}
export function passageUnit(piece: Pick<Piece, "name">, page: number) {
  return (/\.pdf$/i.test(piece.name) ? "p. " : "bloc ") + page;
}
const decisionVerb =
  /\b(?:condamne|ordonne|deboute|rejette|declare|prononce|reserve|fixe|annule|enjoint|dit|constate|infirme|confirme|alloue)\b/;
export function rulingCandidates(piece: Piece, request: string) {
  const { items } = extract([piece], 3000);
  const start = items.findIndex((p) =>
    /\bpar ces motifs\b/.test(plain(p.text)),
  );
  const words = terms(request);
  return items
    .slice(Math.max(start, 0))
    .filter((p) => decisionVerb.test(plain(p.text)))
    .map((p) => {
      // Preserve original offsets, whitespace and line breaks for source checks.
      const page = piece.pages.find((page) => page.number === p.source.page)!;
      const tail = page.text.slice(p.source.offset, p.source.offset + 4000);
      let quote = p.text;
      while (!/[.!?;]$/.test(quote)) {
        const next = /^[ \t]*[\r\n]\s*(\S[^\r\n]*)/.exec(
          tail.slice(quote.length),
        );
        if (!next || decisionVerb.test(plain(next[1]))) break;
        quote += next[0].trimEnd();
      }
      return {
        source: { ...p.source, quote },
        rank: [...terms(quote)].filter((t) => words.has(t)).length,
      };
    })
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 12);
}
