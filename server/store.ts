import { PublicError } from "./public-error";
import type { MatterPolicy } from "../shared/matter-policy";
import { providerIds } from "../shared/providers";
import { currentAccess } from "./access";
import { randomUUID, createHash } from "node:crypto";
import type { Draft, DraftVersion, Matter, Piece } from "../src/types";
import { openStore } from "./storage.mjs";
import {
  mkdirSync,
  chmodSync,
  constants,
  copyFileSync,
  statSync,
} from "node:fs";
import { resolve } from "node:path";
export const dataDir = resolve(process.env.DATA_DIR || ".data");
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
chmodSync(dataDir, 0o700);
export const db = openStore(dataDir);
const databaseFile = resolve(dataDir, "peritumia.sqlite");
chmodSync(databaseFile, 0o600);
db.exec(
  "PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL, id TEXT PRIMARY KEY, data TEXT NOT NULL)",
);
db.exec(
  "CREATE INDEX IF NOT EXISTS draft_versions_document ON records(json_extract(data, '$.draftId')) WHERE kind='draftVersions'",
);
// Preserve the local pilot before introducing ownership; its rows stay inaccessible
// until the first account claims them into its personal workspace.
if (
  !(db.prepare("PRAGMA table_info(records)").all() as any[]).some(
    (c) => c.name === "workspace_id",
  )
) {
  if (Number(db.prepare("SELECT count(*) AS n FROM records").get()!.n)) {
    const backup = resolve(dataDir, `before-accounts-${Date.now()}.sqlite`);
    // Keep an exact copy of the encrypted pages under the installation key.
    // Do not export plaintext with VACUUM INTO. Block writers during the copy.
    db.exec("PRAGMA wal_checkpoint(TRUNCATE); BEGIN IMMEDIATE");
    try {
      if (statSync(databaseFile + "-wal", { throwIfNoEntry: false })?.size)
        throw new Error("Journal actif pendant la migration des comptes.");
      copyFileSync(databaseFile, backup, constants.COPYFILE_EXCL);
    } finally {
      db.exec("ROLLBACK");
    }
  }
  db.exec(
    "ALTER TABLE records ADD COLUMN workspace_id TEXT; ALTER TABLE records ADD COLUMN owner_id TEXT; CREATE INDEX IF NOT EXISTS records_workspace ON records(workspace_id,kind)",
  );
}
// Keep the high-water mark after a piece is removed. Legacy imports receive
// numbers in their original insertion order, including unclaimed pilot data.
db.exec(`
  BEGIN IMMEDIATE;
  CREATE TABLE IF NOT EXISTS piece_sequences (
    matter_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
    last_number INTEGER NOT NULL
  );
  CREATE TEMP TABLE unnumbered_pieces AS
    SELECT p.id, m.id AS matter_id,
      COALESCE(s.last_number, 0) + ROW_NUMBER() OVER (PARTITION BY m.id ORDER BY p.rowid) AS number
    FROM records p
    JOIN records m ON m.kind='matters' AND m.id=json_extract(p.data,'$.matterId')
      AND m.workspace_id IS p.workspace_id
    LEFT JOIN piece_sequences s ON s.matter_id=m.id
    WHERE p.kind='pieces' AND json_extract(p.data,'$.number') IS NULL;
  UPDATE records SET data=json_set(data,'$.number',u.number)
    FROM unnumbered_pieces u WHERE records.id=u.id;
  INSERT INTO piece_sequences SELECT matter_id, MAX(number) FROM unnumbered_pieces GROUP BY matter_id
    ON CONFLICT(matter_id) DO UPDATE SET last_number=excluded.last_number;
  DROP TABLE unnumbered_pieces;
  COMMIT;
`);
const recordKinds = new Set([
  "matters",
  "pieces",
  "drafts",
  "conversations",
  "office",
  "draftVersions",
]);
function requireKind(kind: string) {
  if (!recordKinds.has(kind))
    throw new PublicError("Type de ressource non autorisé.", 400);
}
function row(kind: string, id: string) {
  const access = currentAccess();
  requireKind(kind);
  return db
    .prepare(
      "SELECT id,data,owner_id,workspace_id FROM records WHERE workspace_id=? AND kind=? AND id=?",
    )
    .get(access.workspaceId, kind, id);
}
db.exec(`CREATE TABLE IF NOT EXISTS shared_draft_versions(
  version_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE
)`);
// Pre-release notes had no flag. Recover the classification from the original
// report or its snapshots, even if a more recent revision has been renamed.
// Scan historical Word payloads once, never at every startup.
db.exec("CREATE TABLE IF NOT EXISTS record_migrations (name TEXT PRIMARY KEY)");
if (
  !db
    .prepare("SELECT 1 FROM record_migrations WHERE name='internal-notes'")
    .get()
) {
  db.exec(`BEGIN IMMEDIATE;
  UPDATE records SET data=json_set(data,'$.internalOnly',json('true'))
  WHERE kind='drafts' AND json_extract(data,'$.internalOnly') IS NOT 1 AND
  (json_extract(data,'$.title') LIKE 'Note interne · %'
   OR json_extract(data,'$.html') LIKE '%<h1>Note interne de relecture</h1>%'
   OR id IN (SELECT json_extract(data,'$.draftId') FROM records
     WHERE kind='draftVersions' AND (json_extract(data,'$.title') LIKE 'Note interne · %'
     OR json_extract(data,'$.draft.html') LIKE '%<h1>Note interne de relecture</h1>%')));
  INSERT OR IGNORE INTO record_migrations VALUES('internal-notes');
  COMMIT;`);
}
db.exec(`CREATE TABLE IF NOT EXISTS matter_policies(
 matter_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
 policy TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS matter_events(
 id INTEGER PRIMARY KEY, matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 at TEXT NOT NULL, who TEXT NOT NULL, event TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS matter_events_recent ON matter_events(matter_id,id);`);
export function policyFor(id: string): MatterPolicy {
  const saved = db
    .prepare("SELECT policy FROM matter_policies WHERE matter_id=?")
    .get(id);
  return saved
    ? JSON.parse(String(saved.policy))
    : {
        revision: 0,
        members: null,
        ai: "allowed",
        providers: [...providerIds],
        maskClient: false,
        exporter: null,
        doubleApproval: false,
      };
}
export function isRestrictedMatter(id: string) {
  return policyFor(id).members !== null;
}
export function allowedMember(id: string, userId: string) {
  const members = policyFor(id).members;
  return members === null || members.includes(userId);
}
function canReadSnapshot(
  parent: Draft & { ownerId: string },
  originalMatter: string,
  versionId: string,
  versionOwner: string,
) {
  if (originalMatter === parent.matterId) return true;
  if (
    db
      .prepare("SELECT 1 FROM shared_draft_versions WHERE version_id=?")
      .get(versionId)
  )
    return true;
  if (!originalMatter) return parent.ownerId === currentAccess().userId;
  const origin = row("matters", originalMatter);
  return origin
    ? visible("matters", origin)
    : versionOwner === currentAccess().userId;
}
function visible(kind: string, record: ReturnType<typeof row>): boolean {
  const access = currentAccess();
  if (!record || record.workspace_id !== access.workspaceId) return false;
  // Sharing the matter does not grant readers access to the assistant.
  if (kind === "conversations" && access.role === "reader") return false;
  const data = JSON.parse(String(record.data));
  if (kind === "matters")
    return (
      record.owner_id === access.userId ||
      (data.visibility === "team" &&
        allowedMember(String(record.id), access.userId))
    );
  if (kind === "office")
    return visible(
      "drafts",
      row("drafts", String(record.id).replace(/^office:/, "")),
    );
  if (kind === "draftVersions") {
    const parent = get<Draft & { ownerId: string }>("drafts", data.draftId);
    return (
      !!parent &&
      canReadSnapshot(
        parent,
        data.draft?.matterId || "",
        String(record.id),
        String(record.owner_id),
      )
    );
  }
  if (data.matterId) return visible("matters", row("matters", data.matterId));
  return record.owner_id === access.userId;
}
export function list<T>(kind: string): T[] {
  const access = currentAccess();
  requireKind(kind);
  return db
    .prepare(
      "SELECT id,data,owner_id,workspace_id FROM records WHERE kind=? AND workspace_id=? ORDER BY rowid DESC",
    )
    .all(kind, access.workspaceId)
    .filter((r) => visible(kind, r))
    .map((r) => ({ ...JSON.parse(String(r.data)), ownerId: r.owner_id }));
}
export function get<T>(kind: string, id: string): T | undefined {
  const r = row(kind, id);
  return visible(kind, r)
    ? { ...JSON.parse(String(r!.data)), ownerId: r!.owner_id }
    : undefined;
}
// Also used while resolving a public token, where there is no user session.
// This is a restriction on a document already identified by the caller. It
// never grants access and must not be used to look up an arbitrary document.
export function isInternalDocument(documentId: string): boolean {
  return !!db
    .prepare(
      "SELECT 1 FROM records WHERE kind='drafts' AND id=? AND json_extract(data,'$.internalOnly')=1",
    )
    .get(documentId);
}

export function recordExists(kind: string, id: string) {
  currentAccess();
  requireKind(kind);
  // A boolean existence check prevents a caller from claiming a foreign UUID as a new draft.
  return !!db
    .prepare("SELECT 1 FROM records WHERE kind=? AND id=?")
    .get(kind, id);
}
export function put(kind: string, data: { id: string }) {
  return storeRecord(kind, data);
}
function audience(matterId: string, owner: string) {
  if (!matterId) return owner;
  const matter = get<Matter & { ownerId: string }>("matters", matterId);
  if (!matter) throw new PublicError("Dossier introuvable.", 404);
  return matter.visibility === "team" ? "team" : matter.ownerId;
}
export function assertMatterTransfer(source: string, destination: string) {
  if (source && source !== destination) {
    const policy = policyFor(source);
    if (
      policy.members ||
      policy.exporter ||
      policy.doubleApproval ||
      policy.ai !== "allowed" ||
      policy.maskClient ||
      policy.providers.length !== providerIds.length
    )
      throw new PublicError(
        "Le document doit rester dans son dossier protégé.",
        403,
      );
  }
}
function widensAudience(previous: Draft, destination: string, owner: string) {
  if (previous.matterId === destination) return false;
  assertMatterTransfer(previous.matterId, destination);
  const from = audience(previous.matterId, owner);
  if (from === "team") return false;
  const to = audience(destination, owner);
  return to !== from;
}
// A signed PDF and its detached proof are exported against the original
// snapshot and its current matter policy. Keep that chain intact even after
// revocation of the public link. Deleting the entire matter remains separate.
function protectSignedSource(kind: "drafts" | "draftVersions", id: string) {
  if (
    !db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='portal_signatures'",
      )
      .get()
  )
    return;
  const field = kind === "drafts" ? "json_extract(v.data,'$.draftId')" : "v.id";
  if (
    db
      .prepare(
        `SELECT 1 FROM records v JOIN portal_signatures s ON s.version_id=v.id
     WHERE v.kind='draftVersions' AND v.workspace_id=? AND ${field}=?
     AND s.signed_at IS NOT NULL LIMIT 1`,
      )
      .get(currentAccess().workspaceId, id)
  )
    throw new PublicError(
      "Une version de ce document a été signée. Conservez-le dans son dossier pour accéder au PDF et à sa preuve de signature.",
      409,
    );
}
function storeRecord(kind: string, data: { id: string }, shareHistory = false) {
  const access = currentAccess(true);
  requireKind(kind);
  const old = db
    .prepare(
      "SELECT id,kind,data,owner_id,workspace_id FROM records WHERE id=?",
    )
    .get(data.id);
  if (old && (old.kind !== kind || !visible(kind, old)))
    throw new PublicError("Élément introuvable.", 404);
  const target = (data as any).matterId;
  if (old && kind === "drafts") {
    const previous: Draft = JSON.parse(String(old.data));
    if (previous.internalOnly && !(data as Draft).internalOnly)
      throw new PublicError(
        "Le classement interne du document doit être conservé.",
        409,
      );
    if (previous.matterId !== target) protectSignedSource(kind, data.id);
    if (!shareHistory && widensAudience(previous, target, String(old.owner_id)))
      throw new PublicError(
        "Utilisez « Partager le document » pour choisir les versions à rendre accessibles.",
        409,
      );
  }
  if (old && kind === "draftVersions") protectSignedSource(kind, data.id);
  if (target && !get("matters", target))
    throw new PublicError("Dossier introuvable.", 404);
  if (kind === "draftVersions" || kind === "office") {
    const parentId =
      kind === "office"
        ? data.id.replace(/^office:/, "")
        : (data as any).draftId;
    const parent =
      typeof parentId === "string" ? get<Draft>("drafts", parentId) : undefined;
    if (!parent) throw new PublicError("Document introuvable.", 404);
    if (
      kind === "office" &&
      (data.id !== `office:${parent.id}` || target !== parent.matterId)
    )
      throw new PublicError("Document incohérent.", 400);
    if (
      kind === "draftVersions" &&
      ((data as any).draft?.id !== parent.id ||
        (old && JSON.parse(String(old.data)).draftId !== parent.id))
    )
      throw new PublicError("Version incohérente.", 400);
  }
  const owner = old?.owner_id || access.userId;
  db.prepare(
    "INSERT INTO records(kind,id,data,workspace_id,owner_id) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE records.workspace_id=excluded.workspace_id AND records.kind=excluded.kind",
  ).run(
    kind,
    data.id,
    JSON.stringify({ ...data, ownerId: owner }),
    access.workspaceId,
    owner,
  );
  return data;
}
export function saveImportedPiece(piece: Piece): Piece {
  if (!piece.matterId) {
    put("pieces", piece);
    return piece;
  }
  currentAccess(true);
  db.exec("SAVEPOINT import_piece");
  try {
    if (!get("matters", piece.matterId))
      throw new PublicError("Dossier introuvable.", 404);
    const sequence = db
      .prepare(
        `
      INSERT INTO piece_sequences(matter_id,last_number) VALUES(?,1)
      ON CONFLICT(matter_id) DO UPDATE SET last_number=last_number+1
      RETURNING last_number
    `,
      )
      .get(piece.matterId)!;
    const numbered = { ...piece, number: Number(sequence.last_number) };
    put("pieces", numbered);
    db.exec("RELEASE import_piece");
    return numbered;
  } catch (error) {
    db.exec("ROLLBACK TO import_piece; RELEASE import_piece");
    throw error;
  }
}
export function remove(kind: string, id: string) {
  const access = currentAccess(true);
  if (!get(kind, id)) throw new PublicError("Élément introuvable.", 404);
  if (kind === "drafts" || kind === "draftVersions")
    protectSignedSource(kind, id);
  if (kind === "drafts") {
    db.prepare(
      "DELETE FROM records WHERE workspace_id=? AND kind='draftVersions' AND json_extract(data, '$.draftId')=?",
    ).run(access.workspaceId, id);
    db.prepare(
      "DELETE FROM records WHERE workspace_id=? AND kind='office' AND id=?",
    ).run(access.workspaceId, `office:${id}`);
  }
  db.prepare(
    "DELETE FROM records WHERE workspace_id=? AND kind=? AND id=?",
  ).run(access.workspaceId, kind, id);
}
type StoredVersion = DraftVersion & {
  draft: Draft;
  base64?: string;
  fingerprint: string;
};
export function draftVersions(draftId: string): DraftVersion[] {
  const parent = get<Draft & { ownerId: string }>("drafts", draftId);
  if (!parent) return [];
  const versions = db
    .prepare(
      `SELECT id,owner_id, json_extract(data,'$.draft.matterId') AS originalMatter,json_extract(data, '$.number') AS number,
    json_extract(data, '$.createdAt') AS createdAt, json_extract(data, '$.title') AS title,
    json_extract(data, '$.restoredFrom') AS restoredFrom FROM records
    WHERE workspace_id=? AND kind='draftVersions' AND json_extract(data, '$.draftId')=? ORDER BY rowid DESC`,
    )
    .all(currentAccess().workspaceId, draftId)
    .filter((v) =>
      canReadSnapshot(
        parent,
        String(v.originalMatter || ""),
        String(v.id),
        String(v.owner_id),
      ),
    );
  const ids = new Set(versions.map((v) => v.id));
  return versions.map((row) => ({
    id: String(row.id),
    draftId,
    number: Number(row.number),
    createdAt: String(row.createdAt),
    title: String(row.title),
    ...(ids.has(row.restoredFrom)
      ? { restoredFrom: String(row.restoredFrom) }
      : {}),
  }));
}
export function getDraftVersion(draftId: string, id: string) {
  const version = get<StoredVersion>("draftVersions", id);
  return version?.draftId === draftId ? version : undefined;
}
export function canReadDraftVersion(draftId: string, id: string) {
  const parent = get<Draft & { ownerId: string }>("drafts", draftId);
  if (!parent) return false;
  const metadata = db
    .prepare(
      `SELECT owner_id, json_extract(data,'$.draft.matterId') AS originalMatter
    FROM records WHERE kind='draftVersions' AND id=? AND workspace_id=? AND json_extract(data,'$.draftId')=?`,
    )
    .get(id, currentAccess().workspaceId, draftId);
  return (
    !!metadata &&
    canReadSnapshot(
      parent,
      String(metadata.originalMatter || ""),
      id,
      String(metadata.owner_id),
    )
  );
}
// A historical grant applies only while the current document itself is shared.
export function draftVersionSharedWithTeam(draftId: string, versionId: string) {
  const draft = get<Draft>("drafts", draftId);
  if (
    !draft?.matterId ||
    get<Matter>("matters", draft.matterId)?.visibility !== "team"
  )
    return false;
  const version = db
    .prepare(
      `SELECT json_extract(v.data, '$.draft.matterId') AS origin, s.version_id AS shared
     FROM records v LEFT JOIN shared_draft_versions s ON s.version_id=v.id
     WHERE v.kind='draftVersions' AND v.id=? AND v.workspace_id=? AND json_extract(v.data,'$.draftId')=?`,
    )
    .get(versionId, currentAccess().workspaceId, draftId);
  if (!version) return false;
  return (
    !!version.shared ||
    get<Matter>("matters", String(version.origin))?.visibility === "team"
  );
}
function snapshot(draft: Draft, base64?: string, restoredFrom?: string) {
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([draft.title, draft.matterId, draft.html, base64]))
    .digest("hex");
  const head = draftVersions(draft.id)[0];
  if (
    !restoredFrom &&
    head &&
    getDraftVersion(draft.id, head.id)?.fingerprint === fingerprint
  )
    return;
  const sequence = db
    .prepare(
      "SELECT COALESCE(MAX(json_extract(data,'$.number')),0)+1 AS n FROM records WHERE kind='draftVersions' AND workspace_id=? AND json_extract(data,'$.draftId')=?",
    )
    .get(currentAccess().workspaceId, draft.id)!;
  put("draftVersions", {
    id: randomUUID(),
    draftId: draft.id,
    number: Number(sequence.n),
    createdAt: new Date().toISOString(),
    title: draft.title,
    draft,
    base64,
    fingerprint,
    ...(restoredFrom ? { restoredFrom } : {}),
  } as StoredVersion);
}
export function writeDraft(
  draft: Draft,
  base64?: string,
  restoredFrom?: string,
  shareHistory = false,
) {
  const old = get<Draft>("drafts", draft.id);
  if (
    old?.internalOnly ||
    (!old &&
      (/^Note interne · /i.test(draft.title) ||
        draft.html.includes("<h1>Note interne de relecture</h1>")))
  )
    draft = { ...draft, internalOnly: true };
  if (old && !draftVersions(draft.id).length)
    snapshot(
      old,
      get<{ base64: string }>("office", `office:${draft.id}`)?.base64,
    );
  storeRecord("drafts", draft, shareHistory);
  if (base64)
    put("office", {
      id: `office:${draft.id}`,
      base64,
      matterId: draft.matterId,
    } as { id: string });
  else if (get("office", `office:${draft.id}`))
    remove("office", `office:${draft.id}`);
  snapshot(draft, base64, restoredFrom);
}
export function saveDraft(
  draft: Draft,
  buffer?: Buffer,
  beforeWrite?: () => void,
) {
  db.exec("BEGIN");
  try {
    beforeWrite?.();
    writeDraft(draft, buffer?.toString("base64"));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export const saveOfficeDraft = saveDraft;
db.exec(`CREATE TABLE IF NOT EXISTS draft_share_operations(
  id TEXT PRIMARY KEY, source_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  result_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL, signature TEXT NOT NULL
)`);
type ShareDraft = {
  action: "copy" | "history";
  requestId: string;
  matterId: string;
  versionId: string;
  expectedHead: string;
  expectedCount: number;
};
export function draftSharingOptions(id: string, destination: string) {
  const access = currentAccess(true);
  const source = get<Draft & { ownerId: string }>("drafts", id);
  if (!source) throw new PublicError("Document introuvable.", 404);
  const required = widensAudience(source, destination, source.ownerId);
  return {
    required,
    fullHistoryAllowed: !!destination || source.ownerId === access.userId,
    versions: required ? draftVersions(id) : [],
  };
}
export function shareDraft(
  id: string,
  input: ShareDraft,
): { draft: Draft; moved: boolean } {
  const access = currentAccess(true);
  db.exec("BEGIN IMMEDIATE");
  try {
    const source = get<Draft & { ownerId: string }>("drafts", id);
    if (!source) throw new PublicError("Document introuvable.", 404);
    const signature = JSON.stringify([
      id,
      input.action,
      input.matterId,
      input.versionId,
      input.expectedHead,
      input.expectedCount,
    ]);
    const prior = db
      .prepare("SELECT * FROM draft_share_operations WHERE id=?")
      .get(input.requestId);
    if (prior) {
      const saved =
        prior.user_id === access.userId &&
        prior.signature === signature &&
        get<Draft>("drafts", String(prior.result_id));
      if (!saved)
        throw new PublicError("Demande de partage indisponible.", 409);
      db.exec("COMMIT");
      return { draft: saved, moved: false };
    }
    const options = draftSharingOptions(id, input.matterId);
    if (
      !options.required ||
      (input.action === "history" && !options.fullHistoryAllowed)
    )
      throw new PublicError(
        "La portée du dossier a changé. Rechargez le document.",
        409,
      );
    const versions = options.versions;
    if (
      input.expectedHead !== (versions[0]?.id || "") ||
      input.expectedCount !== versions.length
    )
      throw new PublicError(
        "L’historique a changé. Rechargez les versions avant de partager.",
        409,
      );
    const selected = input.versionId
      ? getDraftVersion(id, input.versionId)
      : undefined;
    if (
      (input.versionId && !selected) ||
      (!input.versionId && versions.length) ||
      (input.action === "history" && input.versionId !== input.expectedHead)
    )
      throw new PublicError("Version indisponible pour ce partage.", 409);
    const selectedDraft = selected?.draft ?? source;
    const result = {
      id: input.action === "copy" ? randomUUID() : id,
      ...((source.internalOnly || selectedDraft.internalOnly) && {
        internalOnly: true,
      }),
      matterId: input.matterId,
      title: selectedDraft.title,
      html: selectedDraft.html,
      updatedAt: new Date().toISOString(),
    };
    const bytes = selected
      ? selected.base64
      : get<{ base64: string }>("office", "office:" + id)?.base64;
    if (input.action === "history") {
      if (!versions.length) snapshot(source, bytes);
      const grant = db.prepare(
        "INSERT OR IGNORE INTO shared_draft_versions(version_id) VALUES(?)",
      );
      for (const version of versions.length ? versions : draftVersions(id))
        grant.run(version.id);
    }
    writeDraft(result, bytes, undefined, input.action === "history");
    db.prepare("INSERT INTO draft_share_operations VALUES(?,?,?,?,?)").run(
      input.requestId,
      id,
      result.id,
      access.userId,
      signature,
    );
    db.exec("COMMIT");
    return { draft: result, moved: input.action === "history" };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function restoreDraftVersion(
  draftId: string,
  versionId: string,
  expectedHead: string,
) {
  db.exec("BEGIN");
  try {
    const current = get<Draft>("drafts", draftId);
    const version = getDraftVersion(draftId, versionId);
    if (!current || !version)
      throw new PublicError("Document ou version introuvable.", 404);
    if (draftVersions(draftId)[0]?.id !== expectedHead)
      throw new PublicError(
        "Le document a été enregistré depuis l’ouverture de l’historique. Rechargez les versions avant de restaurer.",
        409,
      );
    // Restoring content never moves the document back to an old/deleted matter.
    const restored = {
      ...version.draft,
      ...(current.internalOnly && { internalOnly: true }),
      matterId: current.matterId,
      updatedAt: new Date().toISOString(),
    };
    writeDraft(restored, version.base64, version.id);
    db.exec("COMMIT");
    return restored;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function deleteMatter(id: string) {
  const access = currentAccess(true);
  if (!get("matters", id)) throw new PublicError("Dossier introuvable.", 404);
  db.exec("BEGIN");
  try {
    db.prepare(
      "DELETE FROM records WHERE workspace_id=? AND kind='draftVersions' AND json_extract(data, '$.draftId') IN (SELECT id FROM records WHERE kind='drafts' AND workspace_id=? AND json_extract(data, '$.matterId')=?)",
    ).run(access.workspaceId, access.workspaceId, id);
    for (const kind of ["pieces", "drafts", "conversations", "office"])
      db.prepare(
        "DELETE FROM records WHERE workspace_id=? AND kind=? AND json_extract(data, '$.matterId')=?",
      ).run(access.workspaceId, kind, id);
    remove("matters", id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
