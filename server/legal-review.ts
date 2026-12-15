import { Router } from "express";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { DomUtils, parseDocument } from "htmlparser2";
import type { DraftVersion, Matter, Piece } from "../src/types";
import {
  challengeDraft,
  amountHint,
  periodic,
  deniesAward,
  partialAward,
  confirmedLine,
  canTrack,
  natures,
  pendingOutcome,
  samePassage,
  impactOf,
  outcomes,
  resolutions,
  enforceable,
  executionMatches,
  type DecisionLine,
  type Lesson,
  type LessonFields,
  type Report,
  type ReviewState,
  type ReusePolicy,
} from "../shared/legal-review";
import { checkExhibits } from "../shared/exhibits";
import { euroTokens } from "../shared/litigation-analysis";
import { maskExcerpt, memoryKey } from "../shared/cabinet-memory";
import { formatFee, feeInCents } from "../shared/matter-fees";
import { located } from "../shared/case-analysis";
import { currentAccess, requireAdmin } from "./access";
import { db, draftVersions, get, getDraftVersion } from "./store";
import { auditMatter, mayExport, requireMatterExport } from "./matter-policy";
import { caseAnalysis } from "./case-analysis";
import { saveMatterNote } from "./matter-notes";
import { litigationState, saveLitigation } from "./litigation";
import { PublicError } from "./public-error";

db.exec(`
CREATE TABLE IF NOT EXISTS legal_reviews (
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, item TEXT NOT NULL, content TEXT NOT NULL,
  PRIMARY KEY (matter_id, kind, item)
);
CREATE TABLE IF NOT EXISTS judgment_lessons (
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  line_id TEXT NOT NULL, workspace_id TEXT NOT NULL, content TEXT NOT NULL,
  PRIMARY KEY (matter_id, line_id)
);
CREATE INDEX IF NOT EXISTS judgment_lessons_scope ON judgment_lessons(workspace_id);
`);

const id = z.uuid();
const revision = z.number().int().nonnegative();
const short = z.string().trim().min(1).max(400);
const passage = z.strictObject({
  kind: z.literal("piece"),
  pieceId: id,
  page: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  quote: z
    .string()
    .max(4000)
    .refine((t) => !!t.trim()),
});
const cents = z.number().int().positive().max(99999999999).nullable();
const line = z.strictObject({
  id,
  revision,
  request: passage,
  ruling: passage.nullable(),
  judgmentId: id,
  nature: z.enum(natures),
  verified: z.boolean(),
  title: short,
  side: z.enum(["Client", "Adversaire"]),
  outcome: z.enum(outcomes),
  asked: cents,
  awarded: cents,
  note: z.string().trim().max(2000),
});
const fields = z.strictObject({
  date: z.iso.date(),
  court: short,
  theme: short,
  argument: z.string().trim().min(1).max(3000),
  reasoning: z.string().trim().min(1).max(3000),
  lesson: z.string().trim().min(1).max(3000),
});
const prepare = {
  id,
  revision,
  fields,
  mask: z.array(z.string().trim().min(1).max(120)).max(50),
};
const policy = z.strictObject({
  purpose: short,
  compatibility: short,
  basis: short,
  sensitiveBasis: short,
  expiresOn: z.iso.date(),
});
const communication = z.strictObject({
  register: passage,
  proof: passage,
  recipient: short,
  sent: z.iso.date(),
});
const reportQuery = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("impact"), pieceId: id }),
  z.strictObject({ kind: z.literal("challenge"), versionId: id }),
]);
const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("letter"),
    lines: z.array(z.strictObject({ id, revision })).min(1).max(100),
  }),
  z.strictObject({ action: z.literal("line"), line }),
  z.strictObject({
    action: z.literal("execute"),
    id,
    revision,
    debtor: short,
    beneficiary: short,
    checked: z.literal(true),
  }),
  z.strictObject({ action: z.literal("preview"), ...prepare }),
  z.strictObject({
    action: z.literal("publish"),
    ...prepare,
    confirmed: z.literal(true),
    reviewedPrivacy: z.literal(true),
    policy,
    checkedDiscrepancy: z.string().length(64).optional(),
    preview: fields,
  }),
  z.strictObject({
    action: z.literal("withdraw"),
    id,
    published: z.iso.datetime(),
  }),
  z.strictObject({
    action: z.literal("review"),
    target: reportQuery,
    key: z.string().length(64),
    revision,
    status: z.enum(resolutions),
    reserve: z.boolean().optional(),
    note: z.string().trim().min(1).max(2000),
    communication: communication.optional(),
  }),
]);

function fail(message: string, status = 400): never {
  throw new PublicError(message, status);
}
function conflict(): never {
  fail(
    "L’analyse ou ses sources ont changé. Actualisez cette vue avant de poursuivre.",
    409,
  );
}
function dossier(mid: string, write = false) {
  currentAccess(write);
  const m = get<Matter>("matters", id.parse(mid));
  if (!m) fail("Dossier introuvable.", 404);
  if (write && m.closedAt) fail("Rouvrez le dossier pour le modifier.", 409);
  return m;
}
function contents<T>(mid: string, kind: string, item: string): T | undefined {
  const row = db
    .prepare(
      "SELECT content FROM legal_reviews WHERE matter_id=? AND kind=? AND item=?",
    )
    .get(mid, kind, item);
  if (row) return JSON.parse(String(row.content));
}
function save(mid: string, kind: string, item: string, value: unknown) {
  db.prepare(
    "INSERT INTO legal_reviews VALUES(?,?,?,?) ON CONFLICT(matter_id,kind,item) DO UPDATE SET content=excluded.content",
  ).run(mid, kind, item, JSON.stringify(value));
}
function sourcesPresent(
  mid: string,
  row: Pick<DecisionLine, "request" | "ruling">,
) {
  return (
    !!row.ruling &&
    !samePassage(row.request, row.ruling) &&
    present(mid, row.request) &&
    present(mid, row.ruling)
  );
}
function present(mid: string, source: z.infer<typeof passage>) {
  const p = get<Piece>("pieces", source.pieceId);
  return !!p && p.matterId === mid && !!located([p], source);
}
function scopedIds(mid: string, kind: "drafts" | "pieces") {
  return db
    .prepare(
      "SELECT id FROM records WHERE kind=? AND workspace_id=? AND json_extract(data,'$.matterId')=? ORDER BY rowid DESC",
    )
    .all(kind, currentAccess().workspaceId, mid)
    .map((row) => String(row.id));
}
function latest(mid: string) {
  return scopedIds(mid, "drafts").flatMap((draftId) => {
    const version = draftVersions(draftId)[0];
    return version ? [version] : [];
  });
}
function discrepancy(
  line: DecisionLine,
  obligation?: ReturnType<typeof litigationState>["obligations"][number],
) {
  if (executionMatches(line, obligation)) return undefined;
  return createHash("sha256")
    .update(JSON.stringify([line.id, line.revision, obligation]))
    .digest("hex");
}
function currentDiscrepancy(mid: string, line: DecisionLine) {
  return line.obligationId
    ? discrepancy(
        line,
        litigationState(mid).obligations.find(
          (o) => o.id === line.obligationId,
        ),
      )
    : undefined;
}
function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(
    new Date(),
  );
}
type StoredLesson = Lesson & {
  policy: ReusePolicy;
  checkedDiscrepancy?: string;
};
function reusable(item: StoredLesson) {
  return !!item.policy && item.policy.expiresOn > today();
}
export function legalState(mid: string): ReviewState {
  const matter = dossier(mid);
  const lines: DecisionLine[] = db
    .prepare(
      "SELECT content FROM legal_reviews WHERE matter_id=? AND kind='line' ORDER BY rowid DESC",
    )
    .all(mid)
    .map((row) => JSON.parse(String(row.content)));
  const entries = db
    .prepare("SELECT content FROM judgment_lessons WHERE matter_id=?")
    .all(mid)
    .map((row) => JSON.parse(String(row.content)) as StoredLesson);
  const obligations = new Map(
    litigationState(mid).obligations.map((o) => [o.id, o]),
  );
  const discrepancies: Record<string, string> = {};
  for (const line of lines) {
    if (!line.obligationId) continue;
    const key = discrepancy(line, obligations.get(line.obligationId));
    if (key) discrepancies[line.id] = key;
  }
  const canPublish =
    currentAccess().role === "admin" && !matter.closedAt && mayExport(mid);
  return {
    lines,
    discrepancies,
    policies: canPublish
      ? Object.fromEntries(
          entries
            .filter((entry) => entry.policy)
            .map((entry) => [entry.lineId, entry.policy]),
        )
      : {},
    suspended: entries
      .filter((entry) => !reusable(entry))
      .map((entry) => entry.lineId),
    published: Object.fromEntries(
      entries.map((entry) => [entry.lineId, entry.published]),
    ),
    drafts: latest(mid),
    canPublish,
  };
}
function readDraft(mid: string, version: DraftVersion) {
  const doc = getDraftVersion(version.draftId, version.id);
  if (!doc || doc.draft.matterId !== mid) conflict();
  const text = DomUtils.innerText(
    parseDocument(
      doc.draft.html.replace(/<\/(?:p|h[1-6]|li|tr)>|<br\s*\/?>/gi, "$&\n"),
    ).children,
  );
  const raw = text
    .split(/[\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    version,
    paragraphs: raw.slice(0, 600).map((s) => s.slice(0, 1800)),
    limited: raw.length > 600 || raw.some((s) => s.length > 1800),
  };
}

export function legalReport(mid: string, input: unknown): Report {
  dossier(mid);
  const target = reportQuery.parse(input);
  const versions = latest(mid);
  const info = caseAnalysis(mid);
  const scope: string[] = [];
  const fingerprints = new Map<string, string>();
  let result;
  let truncated = false;
  if (target.kind === "impact") {
    const piece = get<Piece>("pieces", target.pieceId);
    if (!piece || piece.matterId !== mid) fail("Pièce introuvable.", 404);
    const docs = versions
      .slice(0, 30)
      .map((version) => readDraft(mid, version));
    let remaining = 600;
    for (const [index, version] of versions.entries()) {
      const doc = docs[index];
      const count = doc ? Math.min(remaining, doc.paragraphs.length) : 0;
      remaining -= count;
      const partial = doc && (doc.limited || count < doc.paragraphs.length);
      if (partial || !count) truncated = true;
      scope.push(
        version.title +
          " · version " +
          version.number +
          " · " +
          (!count
            ? "non examinée"
            : (partial ? "partielle · " : "") + count + " paragraphe(s)"),
      );
    }
    result = impactOf(piece, info, docs);
    if (!result.counts.passages) {
      truncated = true;
      scope.unshift("Pièce reçue sans texte exploitable.");
    }
  } else {
    const version = versions.find((v) => v.id === target.versionId);
    if (!version) conflict();
    const draft = readDraft(mid, version);
    if (!draft.paragraphs.length)
      fail("Cette version ne contient pas de texte exploitable.");
    scope.push(
      version.title +
        " · version " +
        version.number +
        " · " +
        draft.paragraphs.length +
        " paragraphe(s)" +
        (draft.limited ? " · partielle" : ""),
    );
    // Prioritise the exhibits actually cited before applying the extraction limits.
    const register = db
      .prepare(
        `SELECT id, json_extract(data,'$.number') AS number,
      json_extract(data,'$.opponentNumber') AS opponentNumber,
      json_extract(data,'$.name') AS name FROM records
      WHERE kind='pieces' AND workspace_id=? AND json_extract(data,'$.matterId')=? ORDER BY rowid DESC`,
      )
      .all(currentAccess().workspaceId, mid)
      .map((p) => ({
        id: String(p.id),
        name: String(p.name),
        number: Number(p.number),
        opponentNumber: Number(p.opponentNumber),
      }));
    const refs = new Set(
      checkExhibits(draft.paragraphs.join("\n"), register).map(
        (r) => r.side + ":" + r.number,
      ),
    );
    const cited = (p: (typeof register)[number]) =>
      refs.has(
        p.opponentNumber
          ? "adverse:" + p.opponentNumber
          : "cabinet:" + p.number,
      );
    register.sort((a, b) => Number(cited(b)) - Number(cited(a)));
    const pieces = register.slice(0, 100).flatMap((p) => {
      const file = get<Piece>("pieces", p.id);
      if (!file || file.matterId !== mid) return [];
      if (cited(p))
        fingerprints.set(
          p.id,
          createHash("sha256").update(JSON.stringify(file)).digest("hex"),
        );
      return [file];
    });
    truncated = draft.limited || register.length > pieces.length;
    result = challengeDraft(draft, info, pieces, register);
    scope.push(
      ...result.pieceScope,
      ...register.slice(100).map((p) => p.name + " · non examinée"),
    );
  }
  const findings = result.findings.slice(0, 150).map((f) => {
    // A changed target, passage, version or objection requires fresh review.
    const key = createHash("sha256")
      .update(
        JSON.stringify([
          target,
          f,
          ...(f.citedId ? [fingerprints.get(f.citedId)] : []),
        ]),
      )
      .digest("hex");
    const review = contents<NonNullable<Report["findings"][number]["review"]>>(
      mid,
      "review",
      key,
    );
    const proof = review?.communication;
    if (
      review &&
      proof &&
      (!present(mid, proof.register) || !present(mid, proof.proof))
    ) {
      review.status = "À examiner";
      delete review.communication;
    }
    return {
      ...f,
      key,
      review,
    };
  });
  return {
    counts: result.counts,
    version:
      target.kind === "challenge"
        ? versions.find((v) => v.id === target.versionId)
        : undefined,
    scope,
    findings,
    limited:
      truncated || result.limited || result.findings.length > findings.length,
  };
}

export function lessons(mid: string, query: string) {
  dossier(mid);
  const words = memoryKey(query).split(/\s+/).filter(Boolean);
  const entries: Lesson[] = [];
  for (const row of db
    .prepare(
      "SELECT * FROM judgment_lessons WHERE workspace_id=? ORDER BY rowid DESC",
    )
    .iterate(currentAccess().workspaceId)) {
    const sourceId = String(row.matter_id);
    if (!get<Matter>("matters", sourceId) || !mayExport(sourceId)) continue;
    const source = contents<DecisionLine>(
      sourceId,
      "line",
      String(row.line_id),
    );
    if (!source || !confirmedLine(source) || !sourcesPresent(sourceId, source))
      continue;
    const stored = JSON.parse(String(row.content)) as StoredLesson;
    if (!reusable(stored)) continue;
    // Keep legal justifications and verification details in the original file.
    const { policy: _policy, checkedDiscrepancy: _check, ...entry } = stored;
    const key = memoryKey(
      [
        entry.theme,
        entry.court,
        entry.date,
        entry.side,
        entry.outcome,
        entry.reasoning,
        entry.argument,
        entry.lesson,
      ].join(" "),
    );
    if (!words.every((t) => key.includes(t))) continue;
    if (entries.length >= 50) return { entries, more: true };
    entries.push({
      ...entry,
      discrepancy: !!currentDiscrepancy(sourceId, source),
    });
  }
  return { entries, more: false };
}
// Never include unmasked excerpts in search results. Recheck the source on demand.
export function lessonEvidence(mid: string, input: unknown) {
  dossier(mid);
  const { matterId, lineId, published } = z
    .strictObject({
      matterId: id,
      lineId: id,
      published: z.iso.datetime(),
    })
    .parse(input);
  const source = get<Matter>("matters", matterId);
  if (!source || !mayExport(matterId)) fail("Fiche indisponible.", 404);
  const stored = db
    .prepare(
      `SELECT content FROM judgment_lessons
    WHERE workspace_id=? AND matter_id=? AND line_id=? AND json_extract(content,'$.published')=?`,
    )
    .get(currentAccess().workspaceId, matterId, lineId, published);
  if (!stored || !reusable(JSON.parse(String(stored.content))))
    fail("Fiche indisponible.", 404);
  const line = contents<DecisionLine>(matterId, "line", lineId);
  if (!line || !confirmedLine(line) || !sourcesPresent(matterId, line))
    conflict();
  const piece = get<Piece>("pieces", line.ruling.pieceId)!;
  return {
    piece,
    passage: line.ruling,
    discrepancy: !!currentDiscrepancy(matterId, line),
  };
}
function alter(mid: string, body: z.infer<typeof command>) {
  const matter = dossier(mid, true);
  const at = new Date().toISOString();
  if (body.action === "letter") {
    const obligations = new Map(
      litigationState(mid).obligations.map((o) => [o.id, o]),
    );
    const sources = new Set<string>();
    const selected = new Set<string>();
    const paragraphs = body.lines.map(({ id, revision }) => {
      const row = contents<DecisionLine>(mid, "line", id);
      if (
        !row ||
        row.revision !== revision ||
        !confirmedLine(row) ||
        !sourcesPresent(mid, row)
      )
        conflict();
      if (
        row.obligationId &&
        !executionMatches(row, obligations.get(row.obligationId))
      )
        fail(
          "Courrier suspendu pour « " +
            row.title +
            " ». Vérifiez le montant, le passage, l’intitulé et les parties dans le suivi d’exécution.",
          409,
        );
      sources.add(row.ruling.pieceId);
      if (sources.size > 1 || selected.has(id))
        fail("Choisissez des demandes distinctes du même jugement.");
      selected.add(id);
      const isPDF = /\.pdf$/i.test(
        get<Piece>("pieces", row.ruling.pieceId)!.name,
      );
      const party =
        row.side === "Client"
          ? "Votre demande"
          : "La demande de la partie adverse";
      const subject = row.title
        .replace(/[\n\r]+/g, " ")
        .replace(/[\\`*_[\]<>#!|~]/g, "\\$&");
      return [
        party +
          " « " +
          subject +
          " » est " +
          row.outcome.toLowerCase() +
          (isPDF ? " (page " + row.ruling.page + " de la décision)." : "."),
        row.asked
          ? "Le montant demandé était de " + formatFee(row.asked) + "."
          : "",
        row.awarded
          ? "Le montant accordé est de " + formatFee(row.awarded) + "."
          : "",
      ]
        .filter(Boolean)
        .join(" ");
    });
    return {
      text: [
        "Madame, Monsieur,",
        "Je vous informe du résultat de la décision pour les demandes suivantes.",
        ...paragraphs,
        "Je reste à votre disposition pour examiner avec vous les suites à donner à cette décision.",
        "Bien cordialement,",
      ].join("\n\n"),
    };
  }
  if (body.action === "review") {
    const report = legalReport(mid, body.target);
    const finding = report.findings.find((f) => f.key === body.key);
    if (!finding || (finding.review?.revision ?? 0) !== body.revision)
      conflict();
    const evidence = body.communication;
    if (finding.kind === "Communication" && body.status === "Vérifié") {
      if (!evidence || evidence.sent > today())
        fail(
          "Renseignez le bordereau, les destinataires, la date et la preuve de communication.",
        );
      if (!present(mid, evidence.register) || !present(mid, evidence.proof))
        conflict();
      if (
        samePassage(evidence.register, evidence.proof) ||
        [evidence.register.pieceId, evidence.proof.pieceId].includes(
          finding.citedId!,
        )
      )
        fail(
          "Identifiez séparément le bordereau et la preuve de transmission de la pièce.",
        );
      const cited = get<Piece>("pieces", finding.citedId!)!;
      const number = cited.opponentNumber || cited.number;
      const entries = checkExhibits(evidence.register.quote, [cited]);
      const numbered = entries.length
        ? entries.some(
            (entry) =>
              entry.number === number &&
              !entry.manualRangeEnd &&
              (cited.opponentNumber || entry.side === "cabinet"),
          )
        : new RegExp(
            "^\\s*(?:n[°ºo]\\s*)?" + number + "(?:\\s|[.:)–—-]|$)",
            "imu",
          ).test(evidence.register.quote);
      if (!number || !numbered)
        fail(
          "Le numéro de la pièce doit figurer dans le passage du bordereau.",
        );
    } else if (evidence)
      fail(
        "Ce justificatif est réservé à la vérification d’une communication.",
      );
    let reserve = finding.review?.reserve;
    if (body.reserve && !reserve) {
      const source = finding.version
        ? {
            kind: "version",
            draftId: finding.version.draftId,
            versionId: finding.version.id,
          }
        : (finding.source ?? null);
      const note = saveMatterNote(mid, {
        id: randomUUID(),
        expected: 0,
        content: {
          kind: "check",
          category: "Réserve de relecture",
          resolved: false,
          source,
          text:
            finding.kind +
            " · " +
            finding.title.slice(0, 800) +
            "\n" +
            body.note,
        },
      });
      reserve = note.id;
    }
    finding.review = {
      communication: evidence,
      reserve,
      status: body.status,
      note: body.note,
      revision: body.revision + 1,
      at,
    };
    save(mid, "review", body.key, finding.review);
    auditMatter(
      mid,
      body.target.kind === "impact"
        ? "Relecture de l’impact d’une pièce"
        : "Contrôle contradictoire du projet Word",
    );
    return report;
  }
  if (body.action === "withdraw") {
    requireAdmin();
    const old = db
      .prepare(
        "SELECT content FROM judgment_lessons WHERE matter_id=? AND line_id=?",
      )
      .get(mid, body.id);
    if (!old || JSON.parse(String(old.content)).published !== body.published)
      conflict();
    db.prepare(
      "DELETE FROM judgment_lessons WHERE matter_id=? AND line_id=?",
    ).run(mid, body.id);
    auditMatter(
      mid,
      "Retrait d’un enseignement de la jurisprudence du cabinet",
    );
    return legalState(mid);
  }
  if (body.action === "line") {
    const data = body.line;
    const old = contents<DecisionLine>(mid, "line", data.id);
    if (
      (old?.revision ?? 0) !== data.revision ||
      !present(mid, data.request) ||
      get<Piece>("pieces", data.judgmentId)?.matterId !== mid ||
      (data.ruling &&
        (data.ruling.pieceId !== data.judgmentId || !present(mid, data.ruling)))
    )
      conflict();
    if (data.ruling && samePassage(data.request, data.ruling))
      fail(
        "Sélectionnez deux passages distincts pour la demande et le dispositif.",
      );
    if (data.outcome === "Non retrouvée" && data.ruling)
      fail("Une demande non retrouvée reste sans passage du dispositif.");
    if (old?.obligationId)
      fail(
        "Cette demande est déjà en exécution. Corrigez l’obligation dans son suivi.",
        409,
      );
    if (
      db
        .prepare(
          "SELECT 1 FROM judgment_lessons WHERE matter_id=? AND line_id=?",
        )
        .get(mid, data.id)
    )
      fail("Retirez d’abord la fiche publiée dans la mémoire du cabinet.", 409);
    if (pendingOutcome(data.outcome)) {
      if (data.verified || data.awarded !== null)
        fail(
          "Une demande en attente ne peut pas être validée ou mise à exécution.",
        );
    } else {
      if (!data.verified || !data.ruling || data.nature === "À déterminer")
        fail(
          "Vérifiez les deux passages, les parties, le sens et l’unité de la décision.",
        );
      if (
        data.nature === "Somme périodique" ||
        periodic(data.ruling.quote) ||
        periodic(data.request.quote)
      )
        fail(
          "Une somme périodique doit rester à vérifier. Traitez les échéances séparément.",
        );
      const partial = partialAward(data.ruling.quote);
      if (partial && data.outcome !== "Partiellement accueillie")
        fail(
          "Le dispositif rejette le surplus. Vérifiez le sort partiel de cette demande.",
        );
      if (enforceable(data) && !partial && deniesAward(data.ruling.quote))
        fail(
          "Le passage comporte une négation ou un rejet. Isolez le chef accueilli ou conservez « À vérifier ».",
        );
      if (data.nature === "Somme unique") {
        if (!data.asked) fail("Précisez le montant demandé en euros.");
        if (
          [data.request.quote, data.ruling.quote].some((s) =>
            euroTokens(s).some((t) => t.sign && t.sign !== "+"),
          )
        )
          fail(
            "Une somme signée doit rester à vérifier. Isolez le montant positif attribué et contrôlez le sens du paiement.",
          );
        const asked = feeInCents(amountHint(data.request.quote));
        const awarded = feeInCents(amountHint(data.ruling.quote));
        if (
          (asked && asked !== data.asked) ||
          (enforceable(data) && awarded && awarded !== data.awarded)
        )
          fail(
            "Le montant saisi diffère de la somme isolée dans la source. Vérifiez le passage.",
          );
      } else if (
        data.asked ||
        data.awarded ||
        /€|\beuros?\b|\beur\b/i.test(data.request.quote) ||
        (enforceable(data) &&
          /€|\beuros?\b|\beur\b|\bpayer\b|\bpaiement\b|\bverser\b/i.test(
            data.ruling.quote,
          ))
      ) {
        fail(
          "Vérifiez la nature de la demande et isolez le passage applicable à cette obligation.",
        );
      }
    }
    if (!enforceable(data) && data.awarded !== null)
      fail("Le résultat sélectionné exclut une somme accordée.");
    if (enforceable(data) && data.asked !== null && data.awarded === null)
      fail("Précisez le montant accordé.");
    if (
      data.outcome === "Partiellement accueillie" &&
      data.asked !== null &&
      data.awarded! >= data.asked
    )
      fail("Vérifiez le montant partiellement accordé.");
    if (
      data.outcome === "Accueillie" &&
      data.asked !== null &&
      data.awarded !== data.asked
    )
      fail("Les montants diffèrent. Vérifiez le résultat retenu.");
    save(mid, "line", data.id, { ...data, revision: data.revision + 1, at });
    auditMatter(mid, "Rapprochement d’une demande et du dispositif");
    return legalState(mid);
  }
  const current = contents<DecisionLine>(mid, "line", body.id);
  if (
    !current ||
    current.revision !== body.revision ||
    !confirmedLine(current) ||
    !sourcesPresent(mid, current)
  )
    conflict();
  if (body.action === "execute") {
    if (!canTrack(current) || current.obligationId) conflict();
    if (memoryKey(body.debtor) === memoryKey(body.beneficiary))
      fail("Distinguez le débiteur et le bénéficiaire de la décision.");
    const existing = litigationState(mid).obligations.find(
      (o) =>
        o.source.pieceId === current.ruling.pieceId &&
        o.source.page === current.ruling.page &&
        o.source.offset === current.ruling.offset &&
        o.source.quote === current.ruling.quote &&
        o.title === current.title &&
        o.debtor === body.debtor &&
        o.beneficiary === body.beneficiary &&
        o.cents === current.awarded,
    );
    const obligationId = existing?.id ?? randomUUID();
    const litigation = existing
      ? litigationState(mid)
      : saveLitigation(mid, {
          action: "obligation",
          expected: 0,
          id: obligationId,
          source: current.ruling,
          title: current.title,
          cents: current.awarded,
          debtor: body.debtor,
          beneficiary: body.beneficiary,
        });
    save(mid, "line", current.id, {
      ...current,
      obligationId,
      parties: { debtor: body.debtor, beneficiary: body.beneficiary },
      revision: current.revision + 1,
      at,
    });
    auditMatter(mid, "Lien entre une demande jugée et son exécution");
    return { state: legalState(mid), litigation };
  }
  requireAdmin();
  if (!mayExport(mid))
    fail("Seul le responsable des exports peut publier cette fiche.", 403);
  const mask = (text: string) =>
    maskExcerpt(text, matter.client, [matter.reference, ...body.mask]);
  const preview: LessonFields = fields.parse({
    ...body.fields,
    court: mask(body.fields.court),
    theme: mask(body.fields.theme),
    argument: mask(body.fields.argument),
    reasoning: mask(body.fields.reasoning),
    lesson: mask(body.fields.lesson),
  });
  if (body.action === "preview") return preview;
  if (JSON.stringify(body.preview) !== JSON.stringify(preview)) conflict();
  if (body.policy.expiresOn <= today())
    fail("Indiquez une date future de fin de réutilisation.");
  if (body.checkedDiscrepancy !== currentDiscrepancy(mid, current))
    fail(
      "Le suivi diffère du jugement ou a changé. Actualisez les sources puis revérifiez le dispositif avant publication.",
      409,
    );
  if (
    db
      .prepare("SELECT 1 FROM judgment_lessons WHERE matter_id=? AND line_id=?")
      .get(mid, current.id)
  )
    conflict();
  requireMatterExport(mid);
  const entry: StoredLesson = {
    ...preview,
    policy: body.policy,
    checkedDiscrepancy: body.checkedDiscrepancy,
    expiresOn: body.policy.expiresOn,
    outcome: current.outcome,
    side: current.side,
    published: at,
    matterId: mid,
    lineId: current.id,
  };
  db.prepare("INSERT INTO judgment_lessons VALUES(?,?,?,?)").run(
    mid,
    current.id,
    currentAccess().workspaceId,
    JSON.stringify(entry),
  );
  auditMatter(
    mid,
    "Validation d’un enseignement de la jurisprudence du cabinet",
  );
  return legalState(mid);
}
export function changeLegalReview(mid: string, input: unknown) {
  const body = command.parse(input);
  db.exec("SAVEPOINT change_legal_review");
  try {
    const result = alter(mid, body);
    db.exec("RELEASE change_legal_review");
    return result;
  } catch (e) {
    db.exec("ROLLBACK TO change_legal_review; RELEASE change_legal_review");
    throw e;
  }
}
export const legalReviewApi = Router();
legalReviewApi.post("/:id/legal-review/lesson-source", (req, res) =>
  res.json(lessonEvidence(req.params.id, req.body)),
);
legalReviewApi.get("/:id/legal-review", (req, res) =>
  res.json(legalState(req.params.id)),
);
legalReviewApi.post("/:id/legal-review/report", (req, res) =>
  res.json(legalReport(req.params.id, req.body)),
);
legalReviewApi.post("/:id/legal-review/lessons", (req, res) =>
  res.json(lessons(req.params.id, z.string().max(150).parse(req.body?.query))),
);
legalReviewApi.post("/:id/legal-review", (req, res) =>
  res.json(changeLegalReview(req.params.id, req.body)),
);
