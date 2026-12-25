import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Matter } from "../src/types";
import {
  questionnaireKinds,
  questionnaireTitles,
  questions,
  reviewSelection,
  type Answers,
  type ConflictPreview,
  type FormProgress,
  type Questionnaire,
  type QuestionnaireRecord,
  type QuestionnaireReview,
} from "../shared/questionnaires";
import type { PortalAccess, PublicPortal } from "../shared/client-portal";
import { invalidWordCharacter } from "../shared/workflows";
import { currentAccess } from "./access";
import { auditMatter } from "./matter-policy";
import { db, get, writeDraft } from "./store";
import { PublicError } from "./public-error";
import { consumeInputDraft, inputDraftRevision } from "./input-drafts";
import { requestedPieces, saveRequest } from "./client-followup";
import {
  intakeDetails,
  previewIntake,
  recordDecisionInTransaction,
} from "./intake";
import { readNotice, tokenLink } from "./client-deposits";

db.exec(`
CREATE TABLE IF NOT EXISTS client_questionnaires (
 id TEXT PRIMARY KEY, portal_id TEXT UNIQUE REFERENCES client_portals(link_id) ON DELETE CASCADE,
 file_id TEXT REFERENCES intake_files(id) ON DELETE CASCADE, file_revision INTEGER,
 token_hash TEXT UNIQUE, published_at TEXT NOT NULL, expires_at TEXT NOT NULL,
 revoked INTEGER NOT NULL DEFAULT 0, template TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0,
 sealed TEXT, submitted_at TEXT, answers TEXT, review TEXT,
 CHECK((portal_id IS NULL) <> (file_id IS NULL))
);
CREATE INDEX IF NOT EXISTS client_questionnaires_file ON client_questionnaires(file_id);
CREATE INDEX IF NOT EXISTS questionnaire_pending_expiry
 ON client_questionnaires(expires_at) WHERE sealed IS NOT NULL;
-- Older private replies have no timestamp. A held or partial clearance
-- cannot establish permission to continue using a pre-existing link.
UPDATE client_questionnaires AS q SET revoked=1, sealed=NULL
WHERE q.file_id IS NOT NULL AND q.revoked=0
AND NOT EXISTS (SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name='questionnaire_referral_discussion')
AND NOT EXISTS (
  SELECT 1 FROM intake_decisions d JOIN intake_files f ON f.id=d.file_id
  WHERE d.file_id=q.file_id AND d.revision=q.file_revision AND f.owner_id=d.author
  AND d.outcome='cleared' AND d.source_key=''
  AND NOT EXISTS (SELECT 1 FROM intake_review_holds h WHERE h.decision_id=d.id)
  AND d.rowid=(SELECT max(t.rowid) FROM intake_decisions t WHERE t.file_id=d.file_id AND t.author=d.author AND t.revision=d.revision)
);
CREATE TRIGGER IF NOT EXISTS questionnaire_referral_discussion
AFTER UPDATE OF outcome ON intake_referrals
WHEN NEW.outcome='discuss' AND OLD.outcome<>NEW.outcome BEGIN
  UPDATE client_questionnaires SET revoked=1,sealed=NULL
  WHERE file_id=NEW.file_id AND file_revision=NEW.revision;
END;
CREATE TRIGGER IF NOT EXISTS questionnaire_file_change AFTER UPDATE OF revision,matter_id ON intake_files
WHEN NEW.revision<>OLD.revision OR NEW.matter_id IS NOT OLD.matter_id BEGIN
  UPDATE client_questionnaires SET revoked=1,sealed=NULL WHERE file_id=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS questionnaire_decision AFTER INSERT ON intake_decisions
WHEN NEW.outcome IN ('declined','discuss') BEGIN
  UPDATE client_questionnaires SET revoked=1,sealed=NULL WHERE file_id=NEW.file_id;
END;
CREATE TRIGGER IF NOT EXISTS questionnaire_portal_revoked AFTER UPDATE OF revoked ON client_deposit_links
WHEN NEW.revoked=1 BEGIN
  UPDATE client_questionnaires SET revoked=1,sealed=NULL WHERE portal_id=NEW.id;
END;`);

// The link expiry is enforced at read time. Retire only inaccessible drafts,
// never a submitted answer, its review, or evidence kept by the practice.
export function expireQuestionnaireDrafts(at = new Date()) {
  return db
    .prepare(
      "UPDATE client_questionnaires SET sealed=NULL WHERE sealed IS NOT NULL AND expires_at<=?",
    )
    .run(at.toISOString()).changes;
}
expireQuestionnaireDrafts();
setInterval(() => expireQuestionnaireDrafts(), 60_000).unref();

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((t) => !invalidWordCharacter.test(t));
export const questionnaireSchema = z.strictObject({
  kind: z.enum(questionnaireKinds),
  extra: text(300).default(""),
});
const fail = () => new PublicError("Accès au questionnaire indisponible.", 404);
const stale = () =>
  new PublicError(
    "Le questionnaire a changé. Actualisez avant de continuer.",
    409,
  );
const now = () => new Date().toISOString();
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
type Row = Record<string, unknown>;
function record(r: Row): QuestionnaireRecord {
  return {
    id: String(r.id),
    template: JSON.parse(String(r.template)),
    expiresAt: String(r.expires_at),
    revoked: !!r.revoked,
    ...(r.answers
      ? {
          answers: JSON.parse(String(r.answers)),
          submittedAt: String(r.submitted_at),
        }
      : {}),
    ...(r.review ? { review: JSON.parse(String(r.review)) } : {}),
  };
}

function contact(fileId: string, clear = false) {
  const file = intakeDetails(fileId);
  if (file.matterId) throw fail();
  if (
    clear &&
    file.decisions.find((d) => d.revision === file.revision)?.outcome !==
      "cleared"
  )
    throw new PublicError(
      "Consignez la décision « Intervention retenue » pour les parties actuelles avant de poursuivre.",
      409,
    );
  return file;
}
function contactRecord(row: Row, revision: number): QuestionnaireRecord {
  const q = record(row);
  q.contactRevision = revision;
  // Publication stays bound to its original revision. Only a fresh human
  // review may authorize the submitted answers for the revised parties.
  q.outdated =
    (q.review?.fileRevision ?? row.file_revision) !== revision ||
    !!(
      q.review &&
      !q.review.draftId &&
      !selectionFields(q, q.review.values, q.review.pieces)
    );
  return q;
}
export function contactRecords(fileId: string) {
  const file = intakeDetails(fileId);
  const cleared =
    file.decisions.find((d) => d.revision === file.revision)?.outcome ===
    "cleared";
  // After conversion, only the contact owner can revisit the original answers.
  // The chosen values are shared through the resulting draft and requests.
  if (
    file.matterId &&
    !db
      .prepare("SELECT 1 FROM intake_files WHERE id=? AND owner_id=?")
      .get(fileId, currentAccess(true).userId)
  )
    return [];
  return db
    .prepare(
      "SELECT * FROM client_questionnaires WHERE file_id=? ORDER BY rowid DESC",
    )
    .all(fileId)
    .map((row) => {
      const q = contactRecord(row, file.revision);
      if (
        !file.matterId &&
        cleared &&
        !q.outdated &&
        q.review &&
        !q.review.draftId
      )
        q.openingCheck = conflicts(
          { fileId },
          q,
          q.review.values.counterparty ?? "",
        );
      return q;
    });
}
export function revokeContact(fileId: string, id: string) {
  contact(fileId);
  if (
    !db
      .prepare(
        "UPDATE client_questionnaires SET revoked=1,sealed=NULL WHERE file_id=? AND id=?",
      )
      .run(fileId, id).changes
  )
    throw fail();
}
export function publishContact(fileId: string, input: unknown): PortalAccess {
  const file = contact(fileId, true);
  const { template, days, expected, inputDraft } = z
    .strictObject({
      template: questionnaireSchema,
      days: z.int().min(1).max(30),
      expected: z.int().positive(),
      inputDraft: inputDraftRevision.optional(),
      confirmed: z.literal(true),
    })
    .parse(input);
  if (expected !== file.revision)
    throw new PublicError(
      "Les parties ont changé. Rouvrez la fiche avant de proposer un questionnaire.",
      409,
    );
  if (inputDraft)
    consumeInputDraft(
      "intake-questionnaire:" + fileId + ":publish",
      "",
      inputDraft.revision,
      inputDraft,
    );
  const id = randomUUID(),
    token = randomBytes(32).toString("base64url"),
    expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
  db.prepare(
    "INSERT INTO client_questionnaires(id,file_id,file_revision,token_hash,published_at,expires_at,template) VALUES(?,?,?,?,?,?,?)",
  ).run(
    id,
    fileId,
    file.revision,
    digest(token),
    now(),
    expiresAt,
    JSON.stringify(template),
  );
  return { id, token: token.slice(0, 31), code: token.slice(31), expiresAt };
}
export function addPortalQuestionnaire(
  link: { id: string; expiresAt: string },
  template: Questionnaire,
) {
  db.prepare(
    "INSERT INTO client_questionnaires(id,portal_id,published_at,expires_at,template) VALUES(?,?,?,?,?)",
  ).run(link.id, link.id, now(), link.expiresAt, JSON.stringify(template));
}
export function portalRecord(linkId: string) {
  const r = db
    .prepare("SELECT * FROM client_questionnaires WHERE portal_id=?")
    .get(linkId);
  return r ? record(r) : undefined;
}
function contactGrant(token: string) {
  if (!/^[\w-]{43}$/.test(token)) return;
  return db
    .prepare(
      `SELECT q.*,f.workspace_id FROM client_questionnaires q
   JOIN intake_files f ON q.file_id=f.id
   JOIN memberships m ON m.workspace_id=f.workspace_id AND m.user_id=f.owner_id
   WHERE q.token_hash=? AND q.revoked=0 AND q.expires_at>? AND f.matter_id IS NULL
   AND m.role IN ('editor','admin') AND f.revision=q.file_revision`,
    )
    .get(digest(token), now());
}
function progress(row: Row): FormProgress {
  return {
    revision: Number(row.revision),
    ...(row.sealed ? { sealed: String(row.sealed) } : {}),
    ...(row.submitted_at ? { submittedAt: String(row.submitted_at) } : {}),
  };
}
export function portalProgress(linkId: string) {
  const row = db
    .prepare("SELECT * FROM client_questionnaires WHERE portal_id=?")
    .get(linkId);
  return row ? progress(row) : undefined;
}
export function contactPortal(token: string): PublicPortal | undefined {
  const r = contactGrant(token);
  if (!r) return;
  return {
    next: "",
    instruction: "",
    documents: [],
    fees: null,
    labels: [],
    messages: [],
    contactOnly: true,
    publishedAt: String(r.published_at),
    expiresAt: String(r.expires_at),
    privacyNotice: readNotice(String(r.workspace_id)).notice,
    questionnaire: JSON.parse(String(r.template)),
    progress: progress(r),
  };
}
const answers = z.record(z.string().regex(/^[a-z]{1,25}$/), text(1500));
const update = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("draft"),
    expected: z.int().nonnegative(),
    sealed: z
      .string()
      .min(32)
      .max(115000)
      .regex(/^[a-zA-Z0-9+/]+=*$/),
  }),
  z.strictObject({
    kind: z.literal("submit"),
    expected: z.int().nonnegative(),
    confirmed: z.literal(true),
    answers,
  }),
]);
export function updateQuestionnaire(token: string, input: unknown) {
  const r =
    contactGrant(token) ??
    db
      .prepare("SELECT * FROM client_questionnaires WHERE portal_id=?")
      .get(tokenLink(token).id);
  if (!r) throw fail();
  const b = update.parse(input);
  if (r.submitted_at || r.revision !== b.expected) throw stale();
  let submittedAt: string | null = null;
  if (b.kind === "submit") {
    const { fields } = questions(JSON.parse(String(r.template)), b.answers);
    if (
      Object.keys(b.answers).length !== fields.length ||
      fields.some(
        (f) =>
          !b.answers[f.id] ||
          b.answers[f.id].length > (f.max ?? 1500) ||
          (f.options && !f.options.includes(b.answers[f.id])),
      )
    )
      throw new PublicError("Complétez les questions affichées avant l’envoi.");
    submittedAt = now();
  }
  const changed = db
    .prepare(
      "UPDATE client_questionnaires SET revision=revision+1,sealed=?,answers=?,submitted_at=? WHERE id=? AND revision=? AND revoked=0 AND submitted_at IS NULL",
    )
    .run(
      b.kind === "draft" ? b.sealed : null,
      b.kind === "submit" ? JSON.stringify(b.answers) : null,
      submittedAt,
      String(r.id),
      b.expected,
    );
  if (!changed.changes) throw stale();
  return {
    revision: b.expected + 1,
    submittedAt,
    portalId: r.portal_id ? String(r.portal_id) : null,
  };
}

type Scope =
  { fileId: string; matterId?: never } | { matterId: string; fileId?: never };
function checked(scope: Scope, id: string) {
  currentAccess(true);
  let r;
  if (scope.fileId !== undefined) {
    const file = contact(scope.fileId, true);
    r = db
      .prepare("SELECT * FROM client_questionnaires WHERE file_id=? AND id=?")
      .get(scope.fileId, id);
    if (!r?.answers) throw fail();
    const q = contactRecord(r, file.revision);
    if (q.review && (!q.outdated || q.review.draftId)) throw stale();
    return q;
  } else {
    const m = get<Matter>("matters", scope.matterId);
    if (!m || m.closedAt) throw fail();
    r = db
      .prepare(
        "SELECT q.* FROM client_questionnaires q JOIN client_deposit_links l ON q.portal_id=l.id WHERE l.matter_id=? AND q.id=?",
      )
      .get(scope.matterId, id);
  }
  if (!r || !r.answers) throw fail();
  if (r.review) throw stale();
  return record(r);
}
function conflicts(
  scope: Scope,
  q: QuestionnaireRecord,
  retained: string,
): ConflictPreview {
  const names = [
    ...new Set([q.answers!.counterparty, retained].filter(Boolean)),
  ];
  const matches = previewIntake({
    ...scope,
    parties: names.map((name) => ({ name, role: "adverse", aliases: [] })),
  });
  return {
    matches,
    stamp: digest(JSON.stringify([q.id, q.contactRevision, names, matches])),
  };
}
export function checkQuestionnaire(scope: Scope, id: string, input: unknown) {
  const { counterparty } = z
    .strictObject({ counterparty: text(200) })
    .parse(input);
  return conflicts(scope, checked(scope, id), counterparty);
}
const reviewInput = z.strictObject({
  confirmed: z.literal(true),
  inputDraft: inputDraftRevision.optional(),
  values: answers,
  pieces: z.array(z.string().max(180)).max(12),
  stamp: z.string().length(64),
});
function selectionFields(
  q: QuestionnaireRecord,
  values: Answers,
  pieces: string[],
) {
  const { active: fields } = reviewSelection(
    q.template,
    q.answers!,
    values,
    pieces,
  );
  if (
    !Object.keys(values).length ||
    Object.entries(values).some(([k, v]) => {
      const f = fields.fields.find((f) => f.id === k);
      return (
        !f ||
        !v ||
        v.length > (f.max ?? 1500) ||
        (f.options && !f.options.includes(v))
      );
    }) ||
    new Set(pieces).size !== pieces.length ||
    pieces.some((p) => !fields.pieces.includes(p))
  )
    return undefined;
  return fields;
}
function validateSelection(
  q: QuestionnaireRecord,
  values: Answers,
  pieces: string[],
) {
  const fields = selectionFields(q, values, pieces);
  if (!fields)
    throw new PublicError(
      "Vérifiez les données retenues et les justificatifs.",
    );
  return fields;
}
export function reviewQuestionnaire(scope: Scope, id: string, input: unknown) {
  const q = checked(scope, id);
  const { values, pieces, stamp, inputDraft } = reviewInput.parse(input);
  validateSelection(q, values, pieces);
  if (conflicts(scope, q, values.counterparty ?? "").stamp !== stamp)
    throw new PublicError(
      "Recommencez le contrôle des parties avant de confirmer.",
      409,
    );
  if (inputDraft)
    consumeInputDraft(
      scope.fileId
        ? "intake-questionnaire:" + scope.fileId + ":" + id
        : "questionnaire:" + id,
      scope.matterId ?? "",
      inputDraft.revision,
      inputDraft,
    );
  const review: QuestionnaireReview = {
    values,
    pieces,
    at: now(),
    reviewer: currentAccess(true).userId,
    fileRevision: q.contactRevision,
  };
  if (scope.matterId) review.draftId = transfer(scope.matterId, q, review);
  if (
    !db
      .prepare(
        "UPDATE client_questionnaires SET review=? WHERE id=? AND review IS ?",
      )
      .run(
        JSON.stringify(review),
        id,
        q.review ? JSON.stringify(q.review) : null,
      ).changes
  )
    throw stale();
  return review;
}

function safe(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/\r?\n/g, "<br>");
}
function transfer(
  matterId: string,
  q: QuestionnaireRecord,
  review: QuestionnaireReview,
) {
  const title = questionnaireTitles[q.template.kind];
  const items = validateSelection(q, review.values, review.pieces)
    .fields.filter((f) => review.values[f.id])
    .map(
      (f) =>
        "<p><strong>" +
        safe(f.short) +
        "</strong> · " +
        safe(review.values[f.id]) +
        "</p>",
    );
  const draftId = randomUUID();
  writeDraft({
    id: draftId,
    title: "Projet de courrier · " + title,
    matterId,
    updatedAt: now(),
    html:
      "<h1>" +
      safe(title) +
      "</h1><p>Madame, Monsieur,</p><p>À la suite de nos échanges, je vous remercie de bien vouloir vérifier les éléments que vous nous avez communiqués.</p>" +
      items.join("") +
      (review.pieces.length
        ? "<p>Merci également de nous indiquer si vous disposez des justificatifs suivants.</p><ul>" +
          review.pieces.map((p) => "<li>" + safe(p) + "</li>").join("") +
          "</ul>"
        : "") +
      "<p>Je vous invite à nous signaler toute correction ou précision utile.</p><p>Bien cordialement,</p>",
  });
  const existing = requestedPieces(matterId);
  for (const label of review.pieces) {
    if (
      existing.some(
        (p) =>
          p.label.localeCompare(label, "fr", { sensitivity: "accent" }) === 0,
      )
    )
      continue;
    saveRequest(matterId, {
      id: randomUUID(),
      expected: 0,
      label,
      provider: "Client",
      received: false,
      pieceId: null,
    });
  }
  auditMatter(
    matterId,
    "Projet de courrier préparé depuis un questionnaire · " + q.id,
  );
  return draftId;
}
export function transferOnOpening(matterId: string, intake: unknown) {
  const b = z
    .object({
      contactId: z.uuid().optional(),
      expected: z.int().positive().optional(),
      confirmedParties: z.boolean().optional(),
      questionnaireId: z.uuid().optional(),
      questionnaireStamp: z.string().length(64).optional(),
      reviewed: z.array(z.string()).optional(),
    })
    .parse(intake ?? {});
  if (!b.questionnaireId) return;
  if (!b.contactId || !b.reviewed || !b.expected) throw stale();
  const file = intakeDetails(b.contactId);
  if (
    file.matterId !== matterId ||
    (file.revision !== b.expected &&
      (file.revision !== b.expected + 1 || !b.confirmedParties)) ||
    file.decisions.find((d) => d.revision === b.expected)?.outcome !== "cleared"
  )
    throw stale();
  const row = db
    .prepare("SELECT * FROM client_questionnaires WHERE file_id=? AND id=?")
    .get(file.id, b.questionnaireId);
  if (!row?.answers) throw stale();
  const q = contactRecord(row, b.expected);
  if (
    q.outdated ||
    !q.review ||
    q.review.draftId ||
    q.review.reviewer !== currentAccess(true).userId ||
    conflicts({ fileId: file.id }, q, q.review.values.counterparty ?? "")
      .stamp !== b.questionnaireStamp
  )
    throw stale();
  // saveOpening has validated both the prior revision and the full set of
  // visible matches for the new parties within this same transaction.
  if (file.revision !== b.expected) {
    recordDecisionInTransaction(file.id, {
      id: randomUUID(),
      expected: file.revision,
      outcome: "cleared",
      note: "Parties et rapprochements revérifiés à l’ouverture avec le questionnaire.",
    });
    q.review.fileRevision = file.revision;
  }
  q.review.draftId = transfer(matterId, q, q.review);
  db.prepare("UPDATE client_questionnaires SET review=? WHERE id=?").run(
    JSON.stringify(q.review),
    q.id,
  );
}
