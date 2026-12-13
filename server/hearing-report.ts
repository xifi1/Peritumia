import { PublicError } from "./public-error";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Draft, Matter } from "../src/types";
import { findWorkflow, invalidWordCharacter } from "../shared/workflows";
import { consumeInputDraft } from "./input-drafts";
import { currentAccess } from "./access";
import { saveDeadline } from "./deadlines";
import { htmlToWord } from "./office";
import { db, draftVersions, get, writeDraft } from "./store";
import { sectionsHtml } from "./team-template-render";

db.exec(`CREATE TABLE IF NOT EXISTS hearing_reports (
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  signature TEXT NOT NULL,
  draft_id TEXT REFERENCES records(id) ON DELETE SET NULL,
  PRIMARY KEY (matter_id, request_id)
)`);

const date = z.iso.date().refine((value) => value >= "1000-01-01");
const reportSchema = z.object({
  requestId: z.uuid(),
  inputDraft: z
    .object({
      userId: z.uuid(),
      workspaceId: z.uuid(),
      revision: z.int().nonnegative(),
    })
    .optional(),
  hearingDate: date,
  court: z.string().trim().min(1).max(220),
  subject: z.string().trim().min(1).max(300),
  attendees: z.string().trim().max(2000),
  discussion: z.string().trim().min(1).max(10000),
  outcome: z.string().trim().min(1).max(10000),
  actions: z.string().trim().max(5000),
  dates: z.string().trim().max(2000),
  adjournment: z
    .object({
      dueDate: date,
      assigneeId: z.uuid(),
      reminderDays: z.number().int().min(0).max(365).nullable(),
      confirmed: z.literal(true),
    })
    .nullable(),
});

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(value + "T00:00:00Z"));
const fail = (message: string, status = 400) =>
  new PublicError(message, status);

export async function saveHearingReport(matterId: string, input: unknown) {
  const { userId, workspaceId } = currentAccess(true);
  const { inputDraft, ...form } = reportSchema.parse(input);
  if (
    inputDraft &&
    (inputDraft.userId !== userId || inputDraft.workspaceId !== workspaceId)
  )
    throw fail("Le compte ou l’espace actif a changé.", 403);
  const { adjournment } = form;
  if (adjournment && adjournment.dueDate <= form.hearingDate)
    throw fail("La date de renvoi doit être postérieure à l’audience.");
  const signature = createHash("sha256")
    .update(JSON.stringify(form))
    .digest("hex");
  function checkRequest() {
    currentAccess(true);
    const matter = get<Matter>("matters", matterId);
    if (!matter) throw fail("Dossier introuvable.", 404);
    const saved = db
      .prepare(
        "SELECT user_id, signature, draft_id FROM hearing_reports WHERE matter_id=? AND request_id=?",
      )
      .get(matterId, form.requestId);
    if (!saved) return { matter };
    if (saved.user_id !== userId || saved.signature !== signature)
      throw fail(
        "Ce retour d’audience a déjà été enregistré. Rouvrez le dossier pour le consulter.",
        409,
      );
    const draft =
      saved.draft_id && get<Draft>("drafts", String(saved.draft_id));
    if (!draft || draft.matterId !== matterId)
      throw fail("Le compte rendu a été déplacé ou supprimé.", 409);
    return { matter, draft };
  }

  const original = checkRequest();
  if (original.draft) return original.draft;
  const { matter } = original;
  const template = findWorkflow("compte-rendu-audience")!;
  const day = formatDate(form.hearingDate);
  const answers = {
    matter: [matter.title, matter.reference, matter.client]
      .filter(Boolean)
      .join(" · "),
    court: form.court,
    hearing: day + " — " + form.subject,
    attendees: form.attendees,
    discussion: form.discussion,
    outcome: form.outcome,
    actions: form.actions,
    dates: [
      adjournment &&
        "Audience de renvoi le " + formatDate(adjournment.dueDate) + ".",
      form.dates,
    ]
      .filter(Boolean)
      .join("\n"),
  };
  if (Object.values(answers).some((value) => invalidWordCharacter.test(value)))
    throw fail("Le compte rendu contient un caractère incompatible avec Word.");
  const html =
    "<h1>" + template.title + "</h1>" + sectionsHtml(template, answers);
  const bytes = await htmlToWord(html);
  db.exec("BEGIN IMMEDIATE");
  try {
    // Recheck the matter and any duplicate submission after asynchronous rendering.
    const current = checkRequest();
    if (current.draft) {
      db.exec("COMMIT");
      return current.draft;
    }
    if (current.matter.updatedAt !== matter.updatedAt)
      throw fail(
        "Le dossier a changé. Actualisez-le avant de reprendre le compte rendu.",
        409,
      );
    const draft: Draft = {
      id: randomUUID(),
      title: template.title + " du " + day,
      html,
      matterId,
      updatedAt: new Date().toISOString(),
    };
    if (inputDraft)
      consumeInputDraft("hearing-report", matterId, inputDraft.revision);
    writeDraft(draft, bytes.toString("base64"));
    if (adjournment) {
      const [version] = draftVersions(draft.id);
      saveDeadline(
        matterId,
        {
          id: randomUUID(),
          expected: 0,
          content: {
            title: "Audience de renvoi, " + form.court,
            dueDate: adjournment.dueDate,
            assigneeId: adjournment.assigneeId,
            reminderDays: adjournment.reminderDays,
            pieceId: null,
            page: null,
            completed: false,
          },
        },
        {
          draftId: draft.id,
          versionId: version.id,
          title: draft.title,
          hearingDate: form.hearingDate,
        },
      );
    }
    db.prepare(
      `INSERT INTO hearing_reports(matter_id, request_id, user_id, signature, draft_id)
      VALUES (?, ?, ?, ?, ?)`,
    ).run(matterId, form.requestId, userId, signature, draft.id);
    db.exec("COMMIT");
    return draft;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
