import type { Matter, Piece } from "../src/types";
import type { Fact, MatterNote, PiecePassage } from "./matter-notes";
import type { JudilibreHit } from "./judilibre";
import type { PleadingSet, Obligation, PleadingPoint } from "./litigation";
import type { Deadline } from "./deadlines";
import type { SignedContract } from "./signed-contracts";
import { datesOf, passages, plain, differences } from "./litigation-analysis";
import { partyRoleLabels, type PartyRole } from "./intake";
export type ArgumentEvidence = {
  source: PiecePassage;
  side: "Appui" | "Objection";
};
export type ArgumentPlan = {
  evidence: ArgumentEvidence[];
  factIds: string[];
  authorities: { id: string; side: ArgumentEvidence["side"] }[];
  gap: string;
  counter: string;
};
export type SavedPlan = ArgumentPlan & {
  approved: boolean;
  stale: boolean;
  revision: number;
  at: string;
};
export type Reading = { at: string; changed: string[] };
export type FileAnalysis = {
  facts: (Fact & { id: string; revision: number })[];
  checks: string[];
  missing: string[];
  dates: Deadline[];
  parties: {
    role: PartyRole;
    name: string;
    aliases: string[];
    leaders: string[];
  }[];
  set?: PleadingSet;
  obligations: Obligation[];
  contracts: SignedContract[];
  decisions: JudilibreHit[];
  plans: Record<string, SavedPlan>;
  reading?: Reading;
  stamp: string;
  rulings: Record<string, GapReview>;
};
export const gapStates = [
  "À vérifier",
  "Écart confirmé",
  "Écart expliqué",
  "Sans rapport",
] as const;
export type GapReview = {
  state: (typeof gapStates)[number];
  note: string;
  revision: number;
};
export type Discrepancy = {
  left: PiecePassage;
  right: PiecePassage;
  labels: string[];
  topic: string;
};
export const gapKey = (g: Pick<Discrepancy, "left" | "right">) =>
  JSON.stringify(
    [g.left, g.right].map(({ pieceId, page, offset, quote }) => ({
      kind: "piece",
      pieceId,
      page,
      offset,
      quote,
    })),
  );
export function located(pieces: Piece[], s: PiecePassage) {
  const piece = pieces.find((p) => p.id === s.pieceId);
  const page = piece?.pages.find((p) => p.number === s.page);
  return page?.text.slice(s.offset, s.offset + s.quote.length) === s.quote
    ? piece
    : undefined;
}
const topics = [
  [/livraison|livree?s?\b/, "Livraison"],
  [/preavis/, "Préavis"],
  [/paiement|acquitt|paye|reglement|versement|reglee?/, "Règlement"],
  [/factur/, "Facturation"],
  [/resili/, "Résiliation"],
  [/signatur|signe/, "Signature"],
  [/echeance/, "Échéance"],
  [/reception/, "Réception"],
  [/solde/, "Solde"],
  [/loyer/, "Loyer"],
  [/indemni/, "Indemnisation"],
  [/duree/, "Durée"],
  [/penalite/, "Pénalité"],
  [/montant|prix|tarif/, "Montant"],
] as const;
function duration(value: string) {
  const number = [
    "zero",
    "un",
    "deux",
    "trois",
    "quatre",
    "cinq",
    "six",
    "sept",
    "huit",
    "neuf",
    "dix",
    "onze",
    "douze",
  ];
  const m = value.match(
    /\b(\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze) (jours?|mois|ans?|annees?|semaines?)\b/,
  );
  if (!m) return "";
  const n = Number.isNaN(+m[1])
    ? number.indexOf(m[1] === "une" ? "un" : m[1])
    : +m[1];
  return m[2].startsWith("an")
    ? n * 12 + "m"
    : m[2] === "mois"
      ? n + "m"
      : m[2].startsWith("semaine")
        ? n * 7 + "j"
        : n + "j";
}
function payment(t: string) {
  if (
    /\b(?:impaye\w*|non (?:acquitt|pay|regl)\w*|(?:jamais|pas|aucun) (?:pay|versement|paiement|acquitt|regl)\w*)\b/.test(
      t,
    )
  )
    return -1;
  return /\b(payee?s?|paye|acquittee?s?|reglee?s?|recu le paiement|paiement recu|versement effectue)\b/.test(
    t,
  )
    ? 1
    : 0;
}
export function identifyGaps(selection: Piece[]) {
  const result: Discrepancy[] = [];
  const grouped = new Map<string, Map<string, PiecePassage>>();
  let count = 0,
    truncated = false;
  for (const s of passages(
    [...selection].sort((a, b) => a.id.localeCompare(b.id)),
  )) {
    if (++count > 8000 || result.length >= 100) {
      truncated = true;
      break;
    }
    const t = plain(s.quote);
    const topic = topics.find(([test]) => test.test(t))?.[1];
    if (!topic || (!/\d/.test(t) && !duration(t) && !payment(t))) continue;
    const entries = grouped.get(topic) ?? new Map<string, PiecePassage>();
    for (const x of entries.values()) {
      if (x.pieceId === s.pieceId) continue;
      const labels = differences(x.quote, s.quote),
        prior = plain(x.quote);
      const a = duration(t),
        b = duration(prior);
      if (a && b && a !== b && a.at(-1) === b.at(-1))
        labels.push("Durées différentes");
      if (payment(t) * payment(prior) === -1) labels.push("Règlement contesté");
      if (labels.length) {
        result.push({ labels, topic, left: x, right: s });
        if (result.length >= 100) break;
      }
    }
    if (!entries.has(s.pieceId) && entries.size >= 12) {
      truncated = true;
      entries.delete(entries.keys().next().value!);
    }
    entries.set(s.pieceId, s);
    grouped.set(topic, entries);
  }
  return { result, truncated };
}
export type LinkNode = {
  id: string;
  type: string;
  name: string;
  detail: string;
  source?: PiecePassage;
  piece?: Piece;
};
export type Relation = { a: string; b: string; role: string };
export function graphFor(
  matter: Matter,
  pieces: Piece[],
  info: FileAnalysis,
  gaps: Discrepancy[],
) {
  const nodes = new Map<string, LinkNode>();
  const edges: Relation[] = [];
  function add(
    id: string,
    type: string,
    name: string,
    detail = "",
    source?: PiecePassage,
    piece?: Piece,
  ) {
    nodes.set(id, { id, type, name, detail, source, piece });
    return id;
  }
  function link(a: string, b: string, role: string) {
    if (nodes.has(a) && nodes.has(b) && a !== b) edges.push({ a, b, role });
  }
  const root = add("root", "Dossier", matter.title, matter.reference);
  const names = new Map<string, string>();
  function person(name: string) {
    const id = "actor-" + plain(name);
    if (!nodes.has(id)) add(id, "Intervenant", name);
    names.set(plain(name), id);
    return id;
  }
  link(root, person(matter.client), "Client");
  for (const p of info.parties) {
    const who = person(p.name);
    if (plain(p.name) !== plain(matter.client))
      link(root, who, partyRoleLabels[p.role]);
    p.aliases.forEach((a) => names.set(plain(a), who));
    for (const leader of p.leaders)
      link(
        who,
        person(leader.split(" · ")[0]),
        leader.split(" · ").slice(1).join(" · ") || "Dirigeant déclaré",
      );
  }
  for (const p of pieces)
    link(
      root,
      add("doc-" + p.id, "Pièce", p.label || p.name, p.date, undefined, p),
      "Au dossier",
    );
  const cite = (a: string, s: PiecePassage | undefined | null, r: string) => {
    if (s) link(a, "doc-" + s.pieceId, r + " · p. " + s.page);
  };
  for (const f of info.facts) {
    const id = add(
      "fact-" + f.id,
      "Fait",
      f.text,
      [f.date, f.status].filter(Boolean).join(" · "),
      f.source ?? undefined,
    );
    link(root, id, f.status);
    cite(id, f.source, "Source");
    f.evidence?.forEach((e) => cite(id, e.source, e.role));
    f.people
      ?.split(/[;\n,]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((n) => link(id, names.get(plain(n)) ?? person(n), "Concerné"));
  }
  for (const c of info.contracts)
    link(
      root,
      add(
        "contract-" + c.id,
        "Contrat",
        c.title,
        "Préavis au " + c.noticeBy + " · " + c.clause + " · p. " + c.page,
      ),
      "Contrat signé",
    );
  for (const o of info.obligations) {
    const id = add(
      "order-" + o.id,
      "Obligation",
      o.title,
      o.cents === null ? "Obligation de faire" : cash(o.cents),
      o.source,
    );
    link(root, id, "Exécution");
    link(id, person(o.debtor), "Débiteur");
    link(id, person(o.beneficiary), "Bénéficiaire");
    cite(id, o.source, "Dispositif");
    for (const [index, p] of o.performances.entries()) {
      const payment = add(
        id + "-payment-" + index,
        "Exécution",
        p.date + " · " + (p.cents === null ? "Démarche" : cash(p.cents)),
        p.note,
      );
      link(id, payment, "Exécution");
      if (p.proofId) link(payment, "doc-" + p.proofId, "Justificatif");
    }
  }
  for (const d of info.decisions)
    link(
      root,
      add(
        "decision-" + d.id,
        "Jurisprudence",
        d.title,
        d.date + " · " + (d.solution || ""),
      ),
      "Décision étudiée",
    );
  for (const p of info.set?.points ?? []) {
    const id = add(
      "point-" + p.id,
      "Moyen",
      p.title,
      p.status,
      p.source ?? undefined,
    );
    link(root, id, "Écritures");
    cite(id, p.source, "Extrait adverse");
    const plan = info.plans[p.id];
    if (
      p.evidenceId &&
      !plan?.evidence.some((e) => e.source.pieceId === p.evidenceId)
    )
      link(id, "doc-" + p.evidenceId, "Pièce d’appui");
    plan?.evidence.forEach((e) => cite(id, e.source, e.side));
    plan?.factIds.forEach((f) => link(id, "fact-" + f, "Fait lié"));
    plan?.authorities.forEach((j) => link(id, "decision-" + j.id, j.side));
  }
  let inferred = 0,
    scanned = 0,
    limited = false;
  const phrase = (s: string) =>
    " " + s.replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  const actors = [...names]
    .filter(([name]) => name.length >= 4)
    .slice(0, 40)
    .map(([name, id]) => [phrase(name), id]);
  for (const s of passages(pieces)) {
    if (++scanned > 8000 || inferred >= 150) {
      limited = true;
      break;
    }
    const t = plain(s.quote);
    const dates = datesOf(t);
    const words = phrase(t);
    const mentioned = actors.filter(([name]) => words.includes(name));
    if (!dates.length && !mentioned.length) continue;
    const id = add(
      "event-" + inferred++,
      "Indice",
      dates.join(", ") || mentioned[0][0],
      s.quote,
      s,
    );
    cite(id, s, "Mention à vérifier");
    mentioned.forEach(([, actor]) => link(id, actor, "Mention possible"));
  }
  for (const [i, g] of gaps.entries()) {
    const id = add("gap-" + i, "Écart", g.topic, g.labels.join(" · "));
    cite(id, g.left, "Premier passage");
    cite(id, g.right, "Second passage");
  }
  return { nodes, edges, limited };
}
export const cash = (cents: number) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(
    cents / 100,
  );
export function suggestQuestions(point: PleadingPoint, plan: ArgumentPlan) {
  const q = [
    "Quel extrait établit le point précis qui est contesté dans « " +
      point.title +
      " » ?",
  ];
  if (!plan.evidence.some((e) => e.side === "Appui") && !point.evidenceId)
    q.push(
      "Comment justifier cette affirmation en l’absence de pièce d’appui liée ?",
    );
  for (const item of plan.evidence.filter((e) => e.side === "Objection"))
    q.push(
      "Comment concilier la réponse avec « " +
        item.source.quote.slice(0, 190) +
        " » ?",
    );
  if (!plan.authorities.length)
    q.push(
      "Quelle décision comparable vérifier avant de soutenir cette position ?",
    );
  if (plan.authorities.some((a) => a.side === "Objection"))
    q.push(
      "Quels faits distinguent cette affaire de la jurisprudence défavorable retenue ?",
    );
  if (plan.gap)
    q.push(
      "Comment répondre si cet élément manque encore à l’audience ? " +
        plan.gap,
    );
  if (plan.counter) q.push("Comment écarter cette objection ? " + plan.counter);
  return q;
}
