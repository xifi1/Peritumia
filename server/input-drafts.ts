import { Router } from "express";
import { z } from "zod";
import { currentAccess } from "./access";
import { PublicError } from "./public-error";
import { canReadDraftVersion, db, get, list } from "./store";
import type { Matter } from "../src/types";

// Only install the foreign keys once the account schema is available.
// Some reporting tools use the matter and deadline readers independently.
export function initInputDrafts() {
  // NULL identifies a form outside a matter. Coalesce it in the unique index
  // so that two tabs cannot create two unscoped drafts for the same key.
  db.exec(`
  CREATE TABLE IF NOT EXISTS input_drafts(
    user_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    matter_id TEXT REFERENCES records(id) ON DELETE CASCADE,
    form_key TEXT NOT NULL,
    revision INTEGER NOT NULL,
    updated_at INTEGER,
    payload TEXT,
    FOREIGN KEY(user_id, workspace_id) REFERENCES memberships(user_id, workspace_id) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX IF NOT EXISTS input_draft_identity
    ON input_drafts(user_id, workspace_id, ifnull(matter_id, ''), form_key);
  CREATE INDEX IF NOT EXISTS input_draft_matter ON input_drafts(matter_id);
`);
  if (
    !db
      .prepare("PRAGMA table_info(input_drafts)")
      .all()
      .some((row) => row.name === "updated_at")
  )
    db.exec("ALTER TABLE input_drafts ADD COLUMN updated_at INTEGER");
}

const key = z
  .string()
  .min(1)
  .max(512)
  .refine((value) => !value.includes("\0"));
const scope = z.strictObject({
  userId: z.uuid(),
  workspaceId: z.uuid(),
  matterId: z.union([z.uuid(), z.literal("")]),
});
const query = scope.extend({ key: key.optional() });
const change = scope.extend({
  key,
  revision: z.int().nonnegative(),
  values: z.record(z.string(), z.unknown()).nullable(),
});
export const inputDraftRevision = change.pick({
  userId: true,
  workspaceId: true,
  revision: true,
});

function checkedScope(input: z.infer<typeof scope>) {
  // The session cookie may have switched account or workspace in a different
  // tab while the form was open. Personal drafts never change the matter.
  const { userId, workspaceId } = currentAccess();
  if (input.userId !== userId || input.workspaceId !== workspaceId)
    throw new PublicError("Le compte ou l’espace actif a changé.", 403);
  if (input.matterId && !get("matters", input.matterId))
    throw new PublicError("Dossier introuvable.", 404);
  return [userId, workspaceId, input.matterId];
}

const inScope = "user_id=? AND workspace_id=? AND ifnull(matter_id, '')=?";
function findDraft(params: string[], key: string) {
  return db
    .prepare(
      `SELECT revision,payload FROM input_drafts WHERE ${inScope} AND form_key=?`,
    )
    .get(...params, key);
}
function decode(row?: Record<string, unknown>) {
  return {
    revision: Number(row?.revision ?? 0),
    values: row?.payload ? JSON.parse(String(row.payload)) : null,
  };
}

export function readInputDrafts(input: unknown) {
  const request = query.parse(input);
  const params = checkedScope(request);
  if (request.key) return decode(findDraft(params, request.key));
  return {
    drafts: db
      .prepare(
        `SELECT form_key,revision,payload FROM input_drafts WHERE ${inScope}`,
      )
      .all(...params)
      .map((row) => ({
        key: String(row.form_key),
        ...decode(row),
      })),
  };
}

// Only send the metadata for the home view. Use the same access checks as
// the directory, including restricted matters and private records.
export function draftIndex(input: unknown) {
  return draftDirectory(input).drafts;
}
function draftDirectory(input: unknown) {
  const identity = scope.omit({ matterId: true }).parse(input);
  const [user, workspace] = checkedScope({ ...identity, matterId: "" });
  const ids = list<Matter>("matters").map((m) => m.id);
  const drafts = db
    .prepare(
      `
      SELECT form_key AS key, ifnull(matter_id, '') AS matterId,
        revision, updated_at AS updatedAt
      FROM input_drafts WHERE user_id=? AND workspace_id=? AND payload IS NOT NULL
      AND (matter_id IS NULL OR matter_id IN (SELECT value FROM json_each(?)))
      ORDER BY updated_at DESC, rowid DESC
    `,
    )
    .all(user, workspace, JSON.stringify(ids))
    .map((row) => {
      const versionId =
        /^(?:approval|citation|negotiation|memory-excerpt|source-review):([\da-f-]{36})(?:$|:)/i.exec(
          String(row.key),
        )?.[1];
      if (!versionId) return row;
      const draftId = db
        .prepare(
          "SELECT json_extract(data,'$.draftId') AS id FROM records WHERE kind='draftVersions' AND id=? AND workspace_id=?",
        )
        .get(versionId, workspace)?.id;
      if (
        typeof draftId === "string" &&
        canReadDraftVersion(draftId, versionId) &&
        get<{ matterId: string }>("drafts", draftId)?.matterId === row.matterId
      )
        return { ...row, draftId };
      return row;
    });
  return { drafts, accessible: ids };
}

const mib = 1024 * 1024;
function writeInputDraft(request: z.infer<typeof change>) {
  const payload =
    request.values === null ? null : JSON.stringify(request.values);
  const bytes = Buffer.byteLength(payload ?? "");
  if (bytes > mib)
    throw new PublicError("La saisie dépasse la limite de 1 Mio.", 413);
  const params = checkedScope(request);
  const previous = findDraft(params, request.key);
  if (Number(previous?.revision ?? 0) !== request.revision)
    throw new PublicError(
      "Cette saisie a été modifiée dans un autre onglet.",
      409,
    );

  // An agent may disappear before its first autosave, when there is no
  // revision to invalidate. Still allow clearing a pre-existing orphan.
  const prefix = "local-agent:";
  if (payload !== null && request.key.startsWith(prefix)) {
    const id = request.key.slice(prefix.length);
    if (
      z.uuid().safeParse(id).success &&
      !db
        .prepare(
          "SELECT 1 FROM local_agents WHERE actor=? AND workspace=? AND mid=? AND id=?",
        )
        .get(...params, id)
    )
      throw new PublicError("Cet agent n’est plus disponible.", 409);
  }

  // Keep an empty revision on clear, so a delayed write cannot resurrect it.
  // Bound the response to a bulk read, including the retained revisions.
  const previousBytes = Buffer.byteLength(String(previous?.payload ?? ""));
  if (!previous || bytes > previousBytes) {
    const { entries, bytes: total } = db
      .prepare(
        `SELECT count(*) AS entries, coalesce(sum(octet_length(payload)), 0) AS bytes
   FROM input_drafts WHERE ${inScope}`,
      )
      .get(...params)!;
    if (
      (!previous && Number(entries) >= 4096) ||
      Number(total) + bytes - previousBytes > 16 * mib
    )
      throw new PublicError(
        "La limite des saisies en attente est atteinte.",
        413,
      );
  }
  db.prepare(
    `
      INSERT INTO input_drafts(user_id, workspace_id, matter_id, form_key, revision, payload, updated_at)
      VALUES(?, ?, nullif(?, ''), ?, 1, ?, ?)
      ON CONFLICT DO UPDATE SET revision=revision+1, payload=excluded.payload, updated_at=excluded.updated_at
    `,
  ).run(...params, request.key, payload, Date.now());
  return { revision: request.revision + 1, values: request.values };
}

// Called inside the same transaction as the business operation. A conflict
// rolls back both the document creation and the draft removal.
export function consumeInputDraft(
  key: string,
  matterId: string,
  expected: number,
  owner: Pick<
    z.infer<typeof scope>,
    "userId" | "workspaceId"
  > = currentAccess(),
) {
  // checkedScope compares the submitting tab's identity with the active session.
  const { userId, workspaceId } = owner;
  return writeInputDraft({
    key,
    userId,
    workspaceId,
    matterId,
    revision: expected,
    values: null,
  });
}

export function saveInputDraft(input: unknown) {
  const request = change.parse(input);
  db.exec("BEGIN IMMEDIATE");
  try {
    const saved = writeInputDraft(request);
    db.exec("COMMIT");
    return saved;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export const inputDraftApi = Router();
inputDraftApi.get("/index", (req, res) => {
  res.json(draftDirectory(req.query));
});
inputDraftApi.get("/", (req, res) => {
  res.json(readInputDrafts(req.query));
});
inputDraftApi.post("/", (req, res) => {
  res.json(saveInputDraft(req.body));
});
