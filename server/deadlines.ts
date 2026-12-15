import { linkOutlook } from "./outlook-links";
import { PublicError } from "./public-error";
import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { currentAccess } from "./access";
import { activeCoverage } from "./absences";
import { auditMatter } from "./matter-policy";
import { consumeInputDraft } from "./input-drafts";
import { allowedMember, canReadDraftVersion, db, get, list } from "./store";
import type { Matter, Piece } from "../src/types";
import {
  reminderDate,
  type Deadline,
  type DeadlineMembers,
} from "../shared/deadlines";

db.exec(`CREATE TABLE IF NOT EXISTS matter_deadlines (
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  id TEXT NOT NULL, revision INTEGER NOT NULL, content TEXT NOT NULL,
  source_label TEXT NOT NULL, assignee_name TEXT NOT NULL,
  remind_on TEXT, PRIMARY KEY (matter_id, id)
);
CREATE TABLE IF NOT EXISTS deadline_input_submissions (
  matter_id TEXT NOT NULL, user_id TEXT NOT NULL, form_key TEXT NOT NULL,
  input_revision INTEGER NOT NULL, deadline_id TEXT NOT NULL, signature TEXT NOT NULL,
  PRIMARY KEY (matter_id, user_id, form_key, input_revision),
  FOREIGN KEY (matter_id, deadline_id) REFERENCES matter_deadlines(matter_id, id) ON DELETE CASCADE
)`);

const bodySchema = z.object({
  id: z.uuid(),
  expected: z.number().int().nonnegative(),
  outlookCalendar: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  inputDraft: z
    .object({
      userId: z.uuid(),
      workspaceId: z.uuid(),
      key: z
        .string()
        .regex(/^deadline-/)
        .max(512),
      revision: z.int().nonnegative(),
    })
    .optional(),
  content: z.object({
    title: z.string().trim().min(1).max(240),
    dueDate: z.iso.date().refine((value) => value >= "1000-01-01"),
    assigneeId: z.uuid(),
    pieceId: z.uuid().nullable(),
    page: z.number().int().positive().nullable(),
    reminderDays: z.number().int().min(0).max(365).nullable(),
    completed: z.boolean(),
  }),
});

const fail = (message: string, status: number) =>
  new PublicError(message, status);
function requireMatter(id: string, write = false) {
  currentAccess(write);
  const matter = get<Matter>("matters", id);
  if (!matter) throw fail("Dossier introuvable.", 404);
  return matter;
}

export function deadlineMembers(matterId: string): DeadlineMembers {
  const matter = requireMatter(matterId);
  const { workspaceId, userId } = currentAccess();
  const members = db
    .prepare(
      `SELECT u.id, u.name FROM memberships m
    JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? AND m.role IN ('editor','admin')
      AND (? = 'team' OR u.id = ?) ORDER BY u.name, u.id`,
    )
    .all(workspaceId, matter.visibility || "private", userId);
  return {
    currentUserId: userId,
    members: members
      .filter((row) => allowedMember(matterId, String(row.id)))
      .map((row) => ({
        id: String(row.id),
        name: String(row.name),
      })),
  };
}

export const calendarCode = (mid: string, id: string) =>
  createHash("sha256")
    .update(mid + "/" + id)
    .digest("hex")
    .slice(0, 32);
function unpack(row: Record<string, unknown>, matterTitle: string): Deadline {
  return {
    ...JSON.parse(String(row.content)),
    id: String(row.id),
    revision: Number(row.revision),
    matterId: String(row.matter_id),
    matterTitle,
    calendarCode: calendarCode(String(row.matter_id), String(row.id)).slice(
      0,
      6,
    ),
    sourceLabel: String(row.source_label),
    assigneeName: String(row.assignee_name),
    remindOn: row.remind_on === null ? null : String(row.remind_on),
  };
}

function visibleDeadline(deadline: Deadline) {
  const report = deadline.hearingSource;
  if (report && !canReadDraftVersion(report.draftId, report.versionId))
    delete deadline.hearingSource;
  return deadline;
}

export function listDeadlines(
  matterId?: string,
  mineDueBy?: string,
): Deadline[] {
  const { userId } = currentAccess();
  const matters = matterId
    ? [requireMatter(matterId)]
    : list<Matter>("matters");
  if (!matters.length) return [];
  const titles = new Map(matters.map((matter) => [matter.id, matter.title]));
  const rows = db
    .prepare(
      `SELECT * FROM matter_deadlines
    WHERE matter_id IN (SELECT value FROM json_each(?))
    AND (? OR json_extract(content, '$.completed') = 0)
    AND (? IS NULL OR remind_on <= ?)
    ORDER BY json_extract(content, '$.dueDate'), id`,
    )
    .all(
      JSON.stringify([...titles.keys()]),
      matterId ? 1 : 0,
      mineDueBy ?? null,
      mineDueBy ?? null,
    );
  const deadlines = rows.map((row) =>
    visibleDeadline(unpack(row, titles.get(String(row.matter_id))!)),
  );
  if (!mineDueBy) return deadlines;
  const covers = activeCoverage();
  return deadlines.filter(
    (d) =>
      d.assigneeId === userId || covers(d.matterId, d.assigneeId, "deadlines"),
  );
}

export function saveDeadline(
  matterId: string,
  body: unknown,
  report?: {
    draftId: string;
    versionId: string;
    title: string;
    hearingDate: string;
  },
): Deadline {
  const { id, expected, content, inputDraft, outlookCalendar } =
    bodySchema.parse(body);
  db.exec("SAVEPOINT save_deadline");
  try {
    const matter = requireMatter(matterId, true);
    const row = db
      .prepare("SELECT * FROM matter_deadlines WHERE matter_id=? AND id=?")
      .get(matterId, id);
    const old = row && unpack(row, matter.title);
    const revision = old?.revision ?? 0;
    const signature =
      inputDraft &&
      createHash("sha256")
        .update(JSON.stringify({ id, expected, content, outlookCalendar }))
        .digest("hex");
    if (inputDraft) {
      const { userId, workspaceId } = currentAccess(true);
      if (
        userId !== inputDraft.userId ||
        workspaceId !== inputDraft.workspaceId
      )
        throw fail("Le compte ou l’espace actif a changé.", 403);
      const submission = db
        .prepare(
          "SELECT signature FROM deadline_input_submissions WHERE matter_id=? AND user_id=? AND form_key=? AND input_revision=?",
        )
        .get(matterId, userId, inputDraft.key, inputDraft.revision);
      if (submission) {
        if (!old || submission.signature !== signature)
          throw fail(
            "Cette saisie a déjà été utilisée. Actualisez les échéances du dossier.",
            409,
          );
        db.exec("RELEASE save_deadline");
        return old;
      }
    }
    function finishDraft() {
      if (!inputDraft) return;
      consumeInputDraft(inputDraft.key, matterId, inputDraft.revision);
      db.prepare(
        "INSERT INTO deadline_input_submissions (matter_id,user_id,form_key,input_revision,deadline_id,signature) VALUES (?,?,?,?,?,?)",
      ).run(
        matterId,
        inputDraft.userId,
        inputDraft.key,
        inputDraft.revision,
        id,
        signature!,
      );
    }
    // Only the hearing route can attach a new report. Preserve the original
    // Word version on edits, even when the working document changes.
    const hearingDate = report?.hearingDate ?? old?.hearingDate;
    const hearingSource = report
      ? { draftId: report.draftId, versionId: report.versionId }
      : old?.hearingSource;
    if (hearingSource) {
      if (hearingDate && content.dueDate <= hearingDate)
        throw fail(
          "La date de renvoi doit être postérieure à l’audience.",
          400,
        );
      if (content.pieceId !== null || content.page !== null)
        throw fail("Conservez le compte rendu comme source du renvoi.", 400);
    } else if (content.pieceId === null)
      throw fail("Choisissez une pièce source.", 400);
    const encoded = JSON.stringify({ ...content, hearingDate, hearingSource });
    if (
      row &&
      old &&
      row.content === encoded &&
      (expected === revision || expected + 1 === revision)
    ) {
      finishDraft();
      db.exec("RELEASE save_deadline");
      return old;
    }
    if (expected !== revision)
      throw fail(
        "Cette échéance a changé. Actualisez le dossier avant de la modifier.",
        409,
      );

    let sourceLabel = report?.title ?? old?.sourceLabel;
    if (
      content.pieceId &&
      (!old || old.pieceId !== content.pieceId || old.page !== content.page)
    ) {
      const piece = get<Piece>("pieces", content.pieceId);
      if (!piece || piece.matterId !== matterId)
        throw fail("Pièce introuvable dans ce dossier.", 404);
      if (
        content.page !== null &&
        !piece.pages.some((p) => p.number === content.page)
      )
        throw fail("La page ou le bloc source est introuvable.", 400);
      sourceLabel = [
        piece.number && "Pièce n° " + piece.number,
        piece.label || piece.name,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    let assigneeName = old?.assigneeName;
    if (!old || old.assigneeId !== content.assigneeId || !content.completed) {
      const member = deadlineMembers(matterId).members.find(
        (m) => m.id === content.assigneeId,
      );
      if (!member)
        throw fail(
          "Choisissez un responsable pouvant modifier ce dossier.",
          400,
        );
      assigneeName = member.name;
    }
    const remindOn = reminderDate(content.dueDate, content.reminderDays);
    db.prepare(
      `INSERT INTO matter_deadlines(matter_id,id,revision,content,source_label,assignee_name,remind_on) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(matter_id,id) DO UPDATE SET revision=excluded.revision,content=excluded.content,
      source_label=excluded.source_label,assignee_name=excluded.assignee_name,remind_on=excluded.remind_on`,
    ).run(
      matterId,
      id,
      revision + 1,
      encoded,
      sourceLabel!,
      assigneeName!,
      remindOn,
    );
    if (
      old &&
      !old.completed &&
      content.completed &&
      activeCoverage()(matterId, old.assigneeId, "deadlines")
    )
      auditMatter(matterId, "Échéance traitée par délégation");
    if (!old && outlookCalendar) linkOutlook(matterId, outlookCalendar, id, id);
    finishDraft();
    db.exec("RELEASE save_deadline");
    return {
      ...content,
      ...(hearingSource && { hearingDate, hearingSource }),
      id,
      revision: revision + 1,
      matterId,
      matterTitle: matter.title,
      calendarCode: calendarCode(matterId, id).slice(0, 6),
      sourceLabel: sourceLabel!,
      assigneeName: assigneeName!,
      remindOn,
    };
  } catch (e) {
    db.exec("ROLLBACK TO save_deadline; RELEASE save_deadline");
    throw e;
  }
}

export const deadlineApi = Router();
deadlineApi.get("/deadlines", (_req, res) => res.json(listDeadlines()));
deadlineApi.get("/deadlines/reminders", (req, res) => {
  const today = z.iso.date().parse(req.query.today);
  res.json(listDeadlines(undefined, today));
});
deadlineApi.get("/matters/:id/deadlines", (req, res) => {
  const rows = listDeadlines(req.params.id);
  if (req.query.assigned === undefined) return void res.json(rows);
  const id = z.uuid().parse(req.query.assigned);
  const { userId, role } = currentAccess();
  const covers = activeCoverage();
  const selected = rows.find(
    (row) =>
      row.id === id &&
      !row.completed &&
      (row.assigneeId === userId ||
        covers(row.matterId, row.assigneeId, "deadlines")),
  );
  if (!selected || role === "reader") return void res.json([]);
  // The source may have been added or removed by a colleague since sign-in.
  const piece = selected.pieceId
    ? get<Piece>("pieces", selected.pieceId)
    : undefined;
  res.json([
    {
      ...selected,
      sourcePiece: piece?.matterId === selected.matterId ? piece : undefined,
    },
  ]);
});
deadlineApi.get("/matters/:id/deadlines/members", (req, res) =>
  res.json(deadlineMembers(req.params.id)),
);
deadlineApi.post("/matters/:id/deadlines", (req, res) =>
  res.json(visibleDeadline(saveDeadline(req.params.id, req.body))),
);
