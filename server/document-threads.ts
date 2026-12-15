import { randomUUID } from "node:crypto";
import { Router } from "express";
import { DomUtils, parseDocument } from "htmlparser2";
import { z } from "zod";
import type { Draft, Matter } from "../src/types";
import type {
  Colleague,
  DocumentDiscussion,
  DocumentMention,
  ThreadEvent,
} from "../shared/document-threads";
import { currentAccess } from "./access";
import { auditMatter } from "./matter-policy";
import { PublicError } from "./public-error";
import {
  allowedMember,
  canReadDraftVersion,
  db,
  draftVersions,
  get,
  getDraftVersion,
} from "./store";

// Internal discussions are separate from the Word payload, even when a client
// receives a copy of the exact version the team reviewed.
db.exec(`CREATE TABLE IF NOT EXISTS document_threads (
  id TEXT PRIMARY KEY,
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  draft_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  quote TEXT NOT NULL, revision INTEGER NOT NULL, resolved INTEGER NOT NULL,
  events TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS document_threads_draft ON document_threads(draft_id,matter_id);
CREATE TABLE IF NOT EXISTS document_mentions (
  thread_id TEXT NOT NULL REFERENCES document_threads(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL, PRIMARY KEY (thread_id,recipient_id)
);
CREATE INDEX IF NOT EXISTS document_mentions_by_recipient ON document_mentions(recipient_id);`);

function context(id: string, write = false) {
  const { role, workspaceId, userId } = currentAccess(write);
  const draft = get<Draft>("drafts", id);
  const matter = draft?.matterId && get<Matter>("matters", draft.matterId);
  if (!draft || !matter)
    throw new PublicError("Document introuvable dans ce dossier.", 404);
  if (write && matter.closedAt)
    throw new PublicError(
      "Rouvrez le dossier pour participer à la discussion.",
      409,
    );
  const writable = role !== "reader" && !matter.closedAt;
  const candidates =
    writable && matter.visibility === "team"
      ? (
          db
            .prepare(
              `SELECT u.id,u.name FROM memberships m JOIN users u ON u.id=m.user_id
      WHERE m.workspace_id=? AND m.user_id<>? AND m.role IN ('editor','admin') ORDER BY u.name,u.id`,
            )
            .all(workspaceId, userId) as Colleague[]
        ).filter((person) => allowedMember(matter.id, person.id))
      : [];
  return { draft, matter, candidates, writable, userId };
}

export function discussion(draftId: string): DocumentDiscussion {
  const { draft, matter, candidates, writable, userId } = context(draftId);
  const versions = draftVersions(draftId);
  const head = versions[0];
  const numbers = new Map(versions.map((v) => [v.id, v.number]));
  const rows = db
    .prepare(
      `SELECT t.*, m.recipient_id FROM document_threads t
    LEFT JOIN document_mentions m ON m.thread_id=t.id AND m.recipient_id=?
    WHERE t.draft_id=? AND t.matter_id=? ORDER BY t.resolved,t.updated DESC, t.rowid DESC`,
    )
    .all(userId, draft.id, matter.id);
  return {
    candidates,
    writable,
    head: head && {
      id: head.id,
      number: head.number,
      updatedAt: draft.updatedAt,
    },
    threads: rows.flatMap((row) => {
      const versionId = String(row.version_id);
      const number = numbers.get(versionId);
      if (!number) return [];
      return [
        {
          id: String(row.id),
          versionId,
          number,
          quote: String(row.quote),
          resolved: !!row.resolved,
          revision: Number(row.revision),
          events: JSON.parse(String(row.events)),
          mentionsMe: !!row.recipient_id,
        },
      ];
    }),
  };
}

export function openMentions(): DocumentMention[] {
  const access = currentAccess();
  if (access.role === "reader") return [];
  const rows = db
    .prepare(
      `SELECT t.draft_id, t.matter_id, t.version_id
    FROM document_mentions m JOIN document_threads t ON t.id=m.thread_id
    JOIN records d ON d.id=t.draft_id
    WHERE m.recipient_id=? AND d.workspace_id=? AND t.resolved=0
    ORDER BY t.updated DESC`,
    )
    .all(access.userId, access.workspaceId);
  const result = new Map<string, DocumentMention>();
  for (const row of rows) {
    const draftId = String(row.draft_id);
    const draft = get<Draft>("drafts", draftId);
    if (
      !draft ||
      draft.matterId !== row.matter_id ||
      !canReadDraftVersion(draftId, String(row.version_id))
    )
      continue;
    const matter = get<Matter>("matters", draft.matterId);
    if (!matter || matter.closedAt || matter.visibility !== "team") continue;
    result.set(draftId, {
      draftId,
      title: draft.title,
      matterTitle: matter.title,
      openCount: (result.get(draftId)?.openCount ?? 0) + 1,
    });
  }
  return [...result.values()];
}

const comment = {
  message: z.string().trim().min(1).max(4000),
  mentions: z.array(z.uuid()).max(20).default([]),
};
const follow = { id: z.uuid(), expected: z.number().int().positive() };
const change = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    versionId: z.uuid(),
    quote: z.string().trim().min(1).max(2000),
    ...comment,
  }),
  z.object({ action: z.literal("comment"), ...follow, ...comment }),
  z.object({ action: z.literal("resolve"), ...follow }),
  z.object({ action: z.literal("reopen"), ...follow }),
]);
const conflict = () =>
  new PublicError(
    "La discussion a changé. Actualisez-la avant de poursuivre.",
    409,
  );
export function postComment(draftId: string, body: unknown) {
  const input = change.parse(body);
  const { matter, userId, candidates } = context(draftId, true);
  const mentions = (
    "mentions" in input ? [...new Set(input.mentions)] : []
  ).map((id) => {
    const member = candidates.find((person) => person.id === id);
    if (!member)
      throw new PublicError(
        "Choisissez un membre habilité à rédiger dans ce dossier.",
        403,
      );
    return member;
  });
  const event: ThreadEvent = {
    action: input.action === "start" ? "comment" : input.action,
    author: String(
      db.prepare("SELECT name FROM users WHERE id=?").get(userId)!.name,
    ),
    at: new Date().toISOString(),
    message: "message" in input ? input.message : "",
    mentions,
  };
  const id = input.action === "start" ? randomUUID() : input.id;
  db.exec("SAVEPOINT post_comment");
  try {
    if (input.action === "start") {
      const version = getDraftVersion(draftId, input.versionId);
      if (
        !version ||
        version.draft.matterId !== matter.id ||
        draftVersions(draftId)[0]?.id !== input.versionId
      )
        throw new PublicError(
          "La version a changé. Rouvrez le document et sélectionnez à nouveau le passage.",
          409,
        );
      const text = DomUtils.innerText(
        parseDocument(
          version.draft.html.replace(/<\/(p|h[1-6]|li|tr)>/gi, "$&\n"),
        ).children,
      ).replace(/\r\n?/g, "\n");
      const at = text.indexOf(input.quote);
      if (at < 0 || text.indexOf(input.quote, at + 1) !== -1)
        throw new PublicError(
          "Sélectionnez un passage unique de la version enregistrée.",
          409,
        );
      db.prepare(
        `INSERT INTO document_threads
        (id,matter_id,draft_id,version_id,quote,revision,resolved,events,updated)
        VALUES(?,?,?,?,?,1,0,?,?)`,
      ).run(
        id,
        matter.id,
        draftId,
        input.versionId,
        input.quote,
        JSON.stringify([event]),
        event.at,
      );
    } else {
      const row = db
        .prepare(
          `SELECT version_id,resolved FROM document_threads
        WHERE id=? AND draft_id=? AND matter_id=?`,
        )
        .get(id, draftId, matter.id);
      if (!row || !canReadDraftVersion(draftId, String(row.version_id)))
        throw new PublicError("Discussion introuvable.", 404);
      if (!!row.resolved !== (input.action === "reopen")) throw conflict();
      const saved = db
        .prepare(
          `UPDATE document_threads SET
        revision=revision+1, resolved=?, events=json_insert(events,'$[#]',json(?)), updated=?
        WHERE id=? AND revision=?`,
        )
        .run(
          Number(input.action === "resolve"),
          JSON.stringify(event),
          event.at,
          id,
          input.expected,
        );
      if (!saved.changes) throw conflict();
    }
    for (const person of mentions) {
      db.prepare(
        "INSERT OR IGNORE INTO document_mentions(thread_id,recipient_id) VALUES(?,?)",
      ).run(id, person.id);
    }
    auditMatter(
      matter.id,
      event.action === "resolve"
        ? "Discussion Word résolue"
        : event.action === "reopen"
          ? "Discussion Word rouverte"
          : "Commentaire interne dans Word",
    );
    db.exec("RELEASE post_comment");
  } catch (error) {
    db.exec("ROLLBACK TO post_comment; RELEASE post_comment");
    throw error;
  }
  return discussion(draftId);
}

export const discussionApi = Router();
discussionApi.get("/office/drafts/:id/threads", (req, res) => {
  res.json(discussion(z.uuid().parse(req.params.id)));
});
discussionApi.post("/office/drafts/:id/threads", (req, res) => {
  res.json(postComment(z.uuid().parse(req.params.id), req.body));
});
discussionApi.get("/office/document-mentions", (_req, res) => {
  res.json(openMentions());
});
