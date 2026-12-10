import { Router } from "express";
import { z } from "zod";
import { currentAccess } from "./access";
import { db, get, list } from "./store";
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
)`);

const bodySchema = z.object({
  id: z.uuid(),
  expected: z.number().int().nonnegative(),
  content: z.object({
    title: z.string().trim().min(1).max(240),
    dueDate: z.iso.date().refine((value) => value >= "1000-01-01"),
    assigneeId: z.uuid(),
    pieceId: z.uuid(),
    page: z.number().int().positive().nullable(),
    reminderDays: z.number().int().min(0).max(365).nullable(),
    completed: z.boolean(),
  }),
});

const fail = (message: string, status: number) =>
  Object.assign(new Error(message), { status });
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
    members: members.map((row) => ({
      id: String(row.id),
      name: String(row.name),
    })),
  };
}

function unpack(row: Record<string, unknown>, matterTitle: string): Deadline {
  return {
    ...JSON.parse(String(row.content)),
    id: String(row.id),
    revision: Number(row.revision),
    matterId: String(row.matter_id),
    matterTitle,
    sourceLabel: String(row.source_label),
    assigneeName: String(row.assignee_name),
    remindOn: row.remind_on === null ? null : String(row.remind_on),
  };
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
    AND (? IS NULL OR (json_extract(content, '$.assigneeId') = ? AND remind_on <= ?))
    ORDER BY json_extract(content, '$.dueDate'), id`,
    )
    .all(
      JSON.stringify([...titles.keys()]),
      matterId ? 1 : 0,
      mineDueBy ?? null,
      userId,
      mineDueBy ?? null,
    );
  return rows.map((row) => unpack(row, titles.get(String(row.matter_id))!));
}

export function saveDeadline(matterId: string, body: unknown): Deadline {
  const { id, expected, content } = bodySchema.parse(body);
  const encoded = JSON.stringify(content);
  db.exec("BEGIN IMMEDIATE");
  try {
    const matter = requireMatter(matterId, true);
    const row = db
      .prepare("SELECT * FROM matter_deadlines WHERE matter_id=? AND id=?")
      .get(matterId, id);
    const old = row && unpack(row, matter.title);
    const revision = old?.revision ?? 0;
    if (
      row &&
      old &&
      row.content === encoded &&
      (expected === revision || expected + 1 === revision)
    ) {
      db.exec("COMMIT");
      return old;
    }
    if (expected !== revision)
      throw fail(
        "Cette échéance a changé. Actualisez le dossier avant de la modifier.",
        409,
      );

    let sourceLabel = old?.sourceLabel;
    if (!old || old.pieceId !== content.pieceId || old.page !== content.page) {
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
    db.exec("COMMIT");
    return {
      ...content,
      id,
      revision: revision + 1,
      matterId,
      matterTitle: matter.title,
      sourceLabel: sourceLabel!,
      assigneeName: assigneeName!,
      remindOn,
    };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export const deadlineApi = Router();
deadlineApi.get("/deadlines", (_req, res) => res.json(listDeadlines()));
deadlineApi.get("/deadlines/reminders", (req, res) => {
  const today = z.iso.date().parse(req.query.today);
  res.json(listDeadlines(undefined, today));
});
deadlineApi.get("/matters/:id/deadlines", (req, res) =>
  res.json(listDeadlines(req.params.id)),
);
deadlineApi.get("/matters/:id/deadlines/members", (req, res) =>
  res.json(deadlineMembers(req.params.id)),
);
deadlineApi.post("/matters/:id/deadlines", (req, res) =>
  res.json(saveDeadline(req.params.id, req.body)),
);
