import { PublicError } from "./public-error";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { currentAccess, requireAdmin } from "./access";
import { db, get } from "./store";
import { consumeInputDraft, inputDraftRevision } from "./input-drafts";
import {
  validClauseFields,
  negotiationPositions,
  type Clause,
  type ClauseText,
} from "../shared/clauses";

db.exec(`CREATE TABLE IF NOT EXISTS clauses (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  id TEXT NOT NULL, revision INTEGER NOT NULL, status TEXT NOT NULL,
  stamp TEXT NOT NULL, data TEXT NOT NULL,
  PRIMARY KEY(workspace_id,id,revision)
)`);

export function listClauses(): Clause[] {
  const { workspaceId, role } = currentAccess();
  return db
    .prepare(
      "SELECT id,revision,status,stamp,data FROM clauses WHERE workspace_id=? AND (status='published' OR ? != 'reader') ORDER BY revision DESC, id",
    )
    .all(workspaceId, role)
    .map(({ data, ...row }) => ({ ...row, ...JSON.parse(String(data)) }));
}

export function publishedClause(id: string, revision: number): Clause {
  const row = db
    .prepare(
      "SELECT stamp,data FROM clauses WHERE workspace_id=? AND id=? AND revision=? AND status='published'",
    )
    .get(currentAccess().workspaceId, id, revision);
  if (!row)
    throw new PublicError(
      "Cette version publiée est introuvable dans le clausier de cet espace.",
      404,
    );
  return {
    ...JSON.parse(String(row.data)),
    id,
    revision,
    status: "published",
    stamp: String(row.stamp),
  };
}

const field = (max: number) => z.string().trim().min(1).max(max);
const content = z.object({
  title: field(160),
  family: field(120),
  contract: field(120),
  party: field(120),
  guidance: field(2500),
  position: z.enum(negotiationPositions).optional(),
  body: field(16000).refine(
    validClauseFields,
    "Vérifiez les champs entre doubles accolades.",
  ),
});
const edit = z.object({
  id: z.uuid(),
  expected: z.uuid().nullable(),
  content,
  inputDraft: inputDraftRevision
    .extend({
      documentId: z.uuid(),
      matterId: z.union([z.uuid(), z.literal("")]),
    })
    .optional(),
});
const publish = z.object({ id: z.uuid(), expected: z.uuid() });

export function changeClause(input: unknown, publishing: boolean): Clause {
  const { workspaceId } = publishing ? requireAdmin() : currentAccess(true);
  const request = publishing ? publish.parse(input) : edit.parse(input);
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db
      .prepare(
        "SELECT * FROM clauses WHERE workspace_id=? AND id=? ORDER BY revision DESC LIMIT 1",
      )
      .get(workspaceId, request.id);
    if (
      (row?.stamp ?? null) !== request.expected ||
      (publishing && row?.status !== "draft")
    )
      throw new PublicError(
        "Cette clause a changé. Rechargez le clausier avant de poursuivre.",
        409,
      );
    if ("inputDraft" in request && request.inputDraft) {
      const draft = request.inputDraft;
      const document = get<{ matterId: string }>("drafts", draft.documentId);
      if (!document || (document.matterId ?? "") !== draft.matterId)
        throw new PublicError(
          "Le document de cette préparation n’est plus disponible.",
          409,
        );
      consumeInputDraft(
        "clausier:" + draft.documentId,
        draft.matterId,
        draft.revision,
        draft,
      );
    }
    const data: ClauseText =
      "content" in request
        ? (request.content as ClauseText)
        : JSON.parse(String(row!.data));
    const revision =
      row?.status === "draft"
        ? Number(row.revision)
        : Number(row?.revision ?? 0) + 1;
    const status = publishing ? "published" : "draft";
    const stamp = randomUUID();
    db.prepare(
      `INSERT INTO clauses VALUES(?,?,?,?,?,?) ON CONFLICT(workspace_id,id,revision)
      DO UPDATE SET status=excluded.status,stamp=excluded.stamp,data=excluded.data WHERE clauses.status='draft'`,
    ).run(
      workspaceId,
      request.id,
      revision,
      status,
      stamp,
      JSON.stringify(data),
    );
    db.exec("COMMIT");
    return { ...data, id: request.id, revision, status, stamp };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
