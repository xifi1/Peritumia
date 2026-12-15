import { PublicError } from "./public-error";
import { mayExport, requireMatterExport } from "./matter-policy";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import {
  depositMaxBytes,
  isDepositPolicyUrl,
  type CabinetDeposit,
  type DepositItem,
  type DepositNoticeSettings,
  type DepositPortal,
  type DepositStatus,
} from "../shared/client-deposits";
import "./auth"; // Initialize memberships before installing revocation triggers.
import type { Matter, Piece } from "../src/types";
import { currentAccess, requireAdmin } from "./access";
import { documentRequestSignal, uploadAdmission } from "./document-upload";
import { documentError } from "./document-zip";
import { screenDocument } from "./document-security";
import { clientFollowup } from "./client-followup";
import { extractDocument, checkDepositWord } from "./documents";
import { attachOriginal } from "./matter-delivery";
import { db, get, saveImportedPiece, policyFor } from "./store";

db.exec(`CREATE TABLE IF NOT EXISTS workspace_deposit_notices (
  workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL, notice TEXT
);
CREATE TABLE IF NOT EXISTS client_deposit_links (
  id TEXT PRIMARY KEY, matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, provider TEXT NOT NULL, expires_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0, UNIQUE(id, matter_id)
);
CREATE TABLE IF NOT EXISTS client_portals (
  link_id TEXT PRIMARY KEY REFERENCES client_deposit_links(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL, actor TEXT NOT NULL, policy_revision INTEGER NOT NULL,
  published_at TEXT NOT NULL, publication TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS client_deposit_items (
  id TEXT PRIMARY KEY, link_id TEXT NOT NULL, matter_id TEXT NOT NULL, request_id TEXT NOT NULL,
  request_revision INTEGER NOT NULL, label TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'waiting',
  receipt TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '', bytes BLOB, received_at TEXT,
  FOREIGN KEY(link_id, matter_id) REFERENCES client_deposit_links(id,matter_id) ON DELETE CASCADE,
  FOREIGN KEY(matter_id,request_id) REFERENCES client_piece_requests(matter_id,id) ON DELETE CASCADE,
  UNIQUE(link_id, request_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS client_deposit_one_pending
  ON client_deposit_items(matter_id,request_id,request_revision) WHERE state='pending';
CREATE TRIGGER IF NOT EXISTS close_changed_deposit_requests AFTER UPDATE OF revision ON client_piece_requests
WHEN NEW.revision <> OLD.revision BEGIN
  UPDATE client_deposit_items SET state='closed',bytes=NULL,name='',size=0,message='',receipt=''
  WHERE matter_id=OLD.matter_id AND request_id=OLD.id AND request_revision=OLD.revision AND state IN ('waiting','redo','pending');
END;`);
if (
  !db
    .prepare("PRAGMA table_info(client_deposit_items)")
    .all()
    .some((column) => column.name === "received_at")
)
  db.exec("ALTER TABLE client_deposit_items ADD COLUMN received_at TEXT");

// Historical simple links have no attributable author. Never infer one from
// matter ownership or from the name of the intended recipient.
if (
  !db
    .prepare("PRAGMA table_info(client_deposit_links)")
    .all()
    .some((column) => column.name === "issued_by")
) {
  db.exec(`BEGIN IMMEDIATE;
    ALTER TABLE client_deposit_links ADD COLUMN issued_by TEXT;
    UPDATE client_deposit_links SET issued_by=(
      SELECT p.actor FROM client_portals p JOIN records m ON m.id=client_deposit_links.matter_id
      WHERE p.link_id=client_deposit_links.id AND p.workspace_id=m.workspace_id
    );
    COMMIT;`);
}
// A stand-alone deposit reveals the requested labels and accepts files. It
// follows the same lifetime as a portal, even if the rights are restored later.
db.exec(`
  UPDATE client_deposit_links AS l SET revoked=1 WHERE revoked=0 AND
    NOT EXISTS (SELECT 1 FROM records r JOIN memberships m ON m.workspace_id=r.workspace_id
      WHERE r.id=l.matter_id AND m.user_id=l.issued_by AND m.role IN ('editor','admin')
      AND (r.owner_id=m.user_id OR json_extract(r.data,'$.visibility')='team')
      AND json_extract(r.data,'$.closedAt') IS NULL);
  DROP TRIGGER IF EXISTS close_portal_after_closure;
  CREATE TRIGGER IF NOT EXISTS close_deposits_after_closure AFTER UPDATE OF data,owner_id,workspace_id ON records
  WHEN NEW.kind='matters' AND (
    json_extract(NEW.data,'$.closedAt') IS NOT NULL OR OLD.workspace_id IS NOT NEW.workspace_id
    OR OLD.owner_id IS NOT NEW.owner_id OR (json_extract(OLD.data,'$.visibility')='team'
      AND json_extract(NEW.data,'$.visibility') IS NOT 'team')) BEGIN
    UPDATE client_deposit_links SET revoked=1 WHERE revoked=0 AND matter_id=NEW.id;
  END;
`);
for (const operation of ["INSERT", "UPDATE", "DELETE"]) {
  db.exec(`DROP TRIGGER IF EXISTS close_portal_after_policy_${operation};
    CREATE TRIGGER IF NOT EXISTS close_deposits_after_policy_${operation} AFTER ${operation} ON matter_policies BEGIN
    UPDATE client_deposit_links SET revoked=1 WHERE revoked=0 AND matter_id=${operation === "DELETE" ? "OLD" : "NEW"}.matter_id;
  END;`);
}
for (const operation of ["DELETE", "UPDATE"]) {
  db.exec(`DROP TRIGGER IF EXISTS close_portal_after_membership_${operation};
    CREATE TRIGGER IF NOT EXISTS close_deposits_after_membership_${operation} AFTER ${operation} ON memberships
    ${operation === "UPDATE" ? "WHEN NEW.role NOT IN ('editor','admin')" : ""} BEGIN
    UPDATE client_deposit_links SET revoked=1 WHERE revoked=0 AND issued_by=OLD.user_id
      AND matter_id IN (SELECT id FROM records WHERE kind='matters' AND workspace_id=OLD.workspace_id);
  END;`);
}
const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const conflict = () =>
  fail("Cette demande a changé. Actualisez la liste.", 409);
const unavailable = () =>
  fail("Ce lien de dépôt est indisponible ou a expiré.", 404);
const digest = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");
function matter(id: string, write = false) {
  currentAccess(write);
  const value = get<Matter>("matters", id);
  if (!value) throw fail("Dossier introuvable.", 404);
  return value;
}
function transaction<T>(fn: () => T) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
const noticeUpdateSchema = z.object({
  expected: z.number().int().nonnegative(),
  notice: z
    .object({
      controllerName: z.string().trim().min(1).max(120),
      contact: z.string().trim().min(1).max(300),
      retention: z.string().trim().min(1).max(1500),
      processing: z.string().trim().max(2500).optional(),
      recipients: z.string().trim().max(2000).optional(),
      rights: z.string().trim().max(2000).optional(),
      policyUrl: z
        .string()
        .trim()
        .max(2048)
        .refine((value) => !value || isDepositPolicyUrl(value))
        .default(""),
    })
    .nullable(),
});
function requireNoticeWorkspace(workspaceId: string, write = false) {
  const access = write ? requireAdmin() : currentAccess();
  if (
    access.workspaceId !== workspaceId ||
    !db
      .prepare(
        "SELECT 1 FROM workspaces WHERE id=? AND kind IN ('team','individual')",
      )
      .get(workspaceId)
  )
    throw fail("Cabinet introuvable dans cet espace.", 404);
}
export function readNotice(workspaceId: string): DepositNoticeSettings {
  const row = db
    .prepare(
      "SELECT revision,notice FROM workspace_deposit_notices WHERE workspace_id=?",
    )
    .get(workspaceId);
  return {
    revision: Number(row?.revision ?? 0),
    notice: row?.notice ? JSON.parse(String(row.notice)) : null,
  };
}
export function depositNoticeSettings(workspaceId: string) {
  requireNoticeWorkspace(workspaceId);
  return readNotice(workspaceId);
}
export function updateDepositNotice(
  workspaceId: string,
  input: unknown,
): DepositNoticeSettings {
  requireNoticeWorkspace(workspaceId, true);
  const { expected, notice } = noticeUpdateSchema.parse(input);
  return transaction(() => {
    const saved = readNotice(workspaceId);
    if (
      JSON.stringify(notice) === JSON.stringify(saved.notice) &&
      (saved.revision === expected || saved.revision === expected + 1)
    )
      return saved;
    if (saved.revision !== expected)
      throw fail(
        "La notice a changé. Rechargez la version publiée avant de la modifier.",
        409,
      );
    const revision = saved.revision + 1;
    db.prepare(
      `INSERT INTO workspace_deposit_notices(workspace_id,revision,notice) VALUES(?,?,?)
      ON CONFLICT(workspace_id) DO UPDATE SET revision=excluded.revision,notice=excluded.notice`,
    ).run(workspaceId, revision, notice ? JSON.stringify(notice) : null);
    return { revision, notice };
  });
}
export const depositSelection = z.object({
  days: z.number().int().min(1).max(30),
  requests: z
    .array(z.object({ id: z.uuid(), revision: z.number().int().positive() }))
    .max(30)
    .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length),
});
export function createDepositLink(matterId: string, input: unknown) {
  const selection = depositSelection.parse(input);
  matter(matterId, true);
  if (policyFor(matterId).confidential)
    throw fail(
      "Ce dossier confidentiel nécessite l’espace client avec code séparé. Vérifiez le destinataire sur un autre canal.",
      403,
    );
  if (!selection.requests.length)
    throw fail("Choisissez au moins un justificatif.");
  return transaction(() => {
    requireMatterExport(matterId);
    const link = issueDepositLink(matterId, selection, "");
    tokenLink(link.token);
    return link;
  });
}
// Called within the publication transaction so a portal and its optional
// collection always share the very same expiry and revocation boundary.
export function issueDepositLink(
  matterId: string,
  { days, requests }: z.infer<typeof depositSelection>,
  recipient: string,
) {
  if (matter(matterId, true).closedAt)
    throw fail(
      "Ce dossier est clôturé. Aucun nouveau lien de dépôt ne peut être émis.",
      409,
    );
  const read = db.prepare(
    "SELECT provider,label FROM client_piece_requests WHERE matter_id=? AND id=? AND revision=? AND received=0",
  );
  const rows = requests.map((r) => {
    const row = read.get(matterId, r.id, r.revision);
    if (!row) throw conflict();
    return { ...r, label: String(row.label), provider: String(row.provider) };
  });
  if (!rows.every((r) => r.provider === rows[0].provider))
    throw fail("Choisissez un seul destinataire par lien.");
  const id = randomUUID(),
    token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
  db.prepare(
    "INSERT INTO client_deposit_links(id,matter_id,token_hash,provider,expires_at,issued_by) VALUES(?,?,?,?,?,?)",
  ).run(
    id,
    matterId,
    digest(token),
    rows[0]?.provider ?? recipient,
    expiresAt,
    currentAccess(true).userId,
  );
  const insert = db.prepare(
    "INSERT INTO client_deposit_items(id,link_id,matter_id,request_id,request_revision,label) VALUES(?,?,?,?,?,?)",
  );
  for (const r of rows)
    insert.run(randomUUID(), id, matterId, r.id, r.revision, r.label);
  return { id, token, expiresAt };
}
export function tokenLink(token: string) {
  if (!/^[\w-]{43}$/.test(token)) throw unavailable();
  const row = db
    .prepare(
      `SELECT l.id,l.expires_at,l.matter_id,l.issued_by,m.workspace_id FROM client_deposit_links l
       JOIN records m ON m.id=l.matter_id AND m.kind='matters'
       WHERE l.token_hash=? AND l.revoked=0 AND l.expires_at>?`,
    )
    .get(digest(token), new Date().toISOString());
  if (!row) throw unavailable();
  const portal = db
    .prepare(
      "SELECT workspace_id,actor,policy_revision FROM client_portals WHERE link_id=?",
    )
    .get(row.id);
  const policy = policyFor(String(row.matter_id));
  const valid = db
    .prepare(
      `SELECT 1 FROM records r JOIN memberships m ON m.workspace_id=r.workspace_id
      WHERE r.id=? AND m.user_id=? AND m.role IN ('editor','admin')
      AND (r.owner_id=m.user_id OR json_extract(r.data,'$.visibility')='team')
      AND json_extract(r.data,'$.closedAt') IS NULL`,
    )
    .get(row.matter_id, row.issued_by);
  if (
    !valid ||
    (portal
      ? portal.actor !== row.issued_by ||
        portal.workspace_id !== row.workspace_id ||
        policy.revision !== portal.policy_revision
      : policy.confidential) ||
    (policy.members && !policy.members.includes(String(row.issued_by))) ||
    (policy.exporter && policy.exporter !== row.issued_by)
  )
    throw unavailable();
  return {
    matterId: String(row.matter_id),
    id: String(row.id),
    expiresAt: String(row.expires_at),
    workspaceId: String(row.workspace_id),
  };
}
// A changed or reassigned request can never expand the scope of an issued link.
const itemQuery = `SELECT i.id, i.matter_id, i.request_id, i.request_revision, i.link_id, i.label, i.state AS stored_state,
 CASE WHEN i.state='accepted' THEN 'accepted' WHEN r.revision<>i.request_revision OR r.received=1 THEN 'closed' ELSE i.state END AS state,
 i.receipt, i.name, i.size, i.message FROM client_deposit_items i
 JOIN client_piece_requests r ON r.matter_id=i.matter_id AND r.id=i.request_id`;
function asItem(row: Record<string, unknown>): DepositItem {
  return {
    id: String(row.id),
    label: String(row.label),
    state: row.state as DepositStatus,
    message: row.state === "redo" ? String(row.message) : "",
  };
}
export function depositPortal(token: string): DepositPortal {
  const link = tokenLink(token);
  return {
    expiresAt: link.expiresAt,
    privacyNotice: readNotice(link.workspaceId).notice,
    items: db
      .prepare(itemQuery + " WHERE link_id=? ORDER BY i.rowid")
      .all(link.id)
      .map((row) => ({
        ...asItem(row),
        round: row.state === "redo" ? String(row.receipt) : "",
      })),
  };
}
export function cabinetDeposits(matterId: string): CabinetDeposit[] {
  matter(matterId);
  const links = db
    .prepare(
      "SELECT id,provider,expires_at,revoked,EXISTS(SELECT 1 FROM client_portals WHERE link_id=l.id) AS portal FROM client_deposit_links l WHERE matter_id=? ORDER BY rowid DESC",
    )
    .all(matterId);
  const items = db
    .prepare(itemQuery + " WHERE i.matter_id=? ORDER BY i.rowid")
    .all(matterId);
  return links
    .filter((l) => !l.portal || items.some((i) => i.link_id === l.id))
    .map((l) => ({
      id: String(l.id),
      provider: String(l.provider),
      expiresAt: String(l.expires_at),
      revoked: !!l.revoked,
      items: items
        .filter((i) => i.link_id === l.id)
        .map((i) => ({
          ...asItem(i),
          name: String(i.name),
          size: Number(i.size),
          receipt: String(i.receipt),
        })),
    }));
}
export function pendingDeposits(visibleMatterIds: string[]) {
  return db
    .prepare(
      `SELECT i.id, i.matter_id AS matterId, i.request_id AS requestId, i.label, i.name, i.receipt, i.received_at AS receivedAt
     FROM client_deposit_items i
     JOIN client_piece_requests r ON r.matter_id=i.matter_id AND r.id=i.request_id
     WHERE i.state='pending' AND r.received=0 AND r.revision=i.request_revision
       AND i.matter_id IN (SELECT value FROM json_each(?))
     ORDER BY i.received_at, i.rowid`,
    )
    .all(JSON.stringify(visibleMatterIds)) as {
    id: string;
    matterId: string;
    requestId: string;
    label: string;
    name: string;
    receipt: string;
    receivedAt: string | null;
  }[];
}
export function revokeDepositLink(matterId: string, id: string) {
  matter(matterId, true);
  if (
    !db
      .prepare(
        "UPDATE client_deposit_links SET revoked=1 WHERE id=? AND matter_id=?",
      )
      .run(id, matterId).changes
  )
    throw unavailable();
}
function uploadSlot(token: string, id: string) {
  const link = tokenLink(token);
  const row = db
    .prepare(itemQuery + " WHERE i.id=? AND i.link_id=?")
    .get(id, link.id);
  if (!row) throw unavailable();
  return row;
}
function checkFile(name: string, bytes: Buffer) {
  const ext = name.toLowerCase().split(".").pop();
  const supported =
    ext === "pdf"
      ? bytes.subarray(0, 5).toString() === "%PDF-"
      : ext === "png"
        ? bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
        : ["jpg", "jpeg"].includes(ext ?? "")
          ? bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))
          : ext === "docx"
            ? bytes.subarray(0, 4).equals(Buffer.from("504b0304", "hex"))
            : ext === "txt" &&
              !bytes.includes(0) &&
              Buffer.from(bytes.toString("utf8")).equals(bytes);
  if (!supported)
    throw fail(
      "Choisissez un document PDF, Word (.docx), texte UTF-8 ou une image JPEG ou PNG.",
    );
}
export async function receiveDeposit(
  token: string,
  id: string,
  attempt: string,
  filename: string,
  bytes: Buffer,
  round = "",
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  z.uuid().parse(attempt);
  const name = filename.split(/[\\/]/).at(-1)?.normalize("NFC").trim() || "";
  if (
    !name ||
    name.length > 240 ||
    /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name)
  )
    throw fail("Nom de fichier invalide.");
  if (!bytes.length || bytes.length > depositMaxBytes)
    throw fail("Le fichier doit contenir entre un octet et 20 Mo.", 413);
  // Keep the original in bounded request memory only until the scanner
  // approves it. A failure leaves both the upload slot and receipt reusable.
  await screenDocument(bytes, signal, tokenLink(token).workspaceId);
  checkFile(name, bytes);
  if (/\.docx$/i.test(name)) {
    try {
      await checkDepositWord(bytes, signal);
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (status === 408 || status === 429 || status === 503) throw error;
      throw fail(
        "Ce document Word est illisible, trop volumineux une fois décompressé ou contient un format non pris en charge.",
      );
    }
  }
  signal?.throwIfAborted();
  return transaction(() => {
    const row = uploadSlot(token, id);
    if (
      row.receipt === attempt &&
      (row.state === "pending" || row.state === "accepted")
    )
      return;
    if (
      (row.state !== "waiting" && row.state !== "redo") ||
      row.receipt !== round ||
      attempt === round
    )
      throw conflict();
    if (
      db
        .prepare(
          "SELECT 1 FROM client_deposit_items WHERE matter_id=? AND request_id=? AND request_revision=? AND state='pending'",
        )
        .get(row.matter_id, row.request_id, row.request_revision)
    )
      throw conflict();
    db.prepare(
      "UPDATE client_deposit_items SET state='pending',receipt=?,name=?,size=?,bytes=?,message='',received_at=? WHERE id=?",
    ).run(attempt, name, bytes.length, bytes, new Date().toISOString(), id);
  });
}
function reviewItem(
  matterId: string,
  id: string,
  receipt: string,
  write: boolean,
) {
  matter(matterId, write);
  const row = db
    .prepare(itemQuery + " WHERE i.id=? AND i.matter_id=?")
    .get(id, matterId);
  if (!row || row.receipt !== receipt || !receipt) throw conflict();
  return row;
}
export function reviewFile(matterId: string, id: string, receipt: string) {
  const row = reviewItem(matterId, id, receipt, false);
  if (row.state !== "pending") throw conflict();
  const bytes = db
    .prepare("SELECT bytes FROM client_deposit_items WHERE id=?")
    .get(id)!.bytes;
  return { name: String(row.name), bytes: Buffer.from(bytes as Uint8Array) };
}
export function requestDepositCopy(
  matterId: string,
  id: string,
  receipt: string,
  feedback: string,
) {
  const message = z.string().trim().min(1).max(500).parse(feedback);
  transaction(() => {
    const row = reviewItem(matterId, id, receipt, true);
    if (row.state === "redo" && row.message === message) return;
    if (row.state !== "pending") throw conflict();
    db.prepare(
      "UPDATE client_deposit_items SET state='redo',message=?,bytes=NULL WHERE id=?",
    ).run(message, id);
  });
}
type Acceptance = {
  work: Promise<void>;
  controller: AbortController;
  callers: number;
};
const accepting = new Map<string, Acceptance>();
export async function acceptDeposit(
  matterId: string,
  id: string,
  receipt: string,
  signal?: AbortSignal,
) {
  const row = reviewItem(matterId, id, receipt, true);
  if (row.state === "accepted") return;
  if (row.state !== "pending") throw conflict();
  signal?.throwIfAborted();
  const key = JSON.stringify([matterId, id, receipt]);
  let entry = accepting.get(key);
  if (!entry) {
    if (accepting.size >= 4)
      throw documentError(
        "Plusieurs réceptions sont en cours. Réessayez dans un instant.",
        429,
      );
    const controller = new AbortController();
    const work = finishAcceptance(
      matterId,
      id,
      receipt,
      controller.signal,
    ).finally(() => accepting.delete(key));
    entry = { work, controller, callers: 0 };
    accepting.set(key, entry);
  }
  const shared = entry;
  shared.callers++;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    if (!--shared.callers) shared.controller.abort();
  };
  signal?.addEventListener("abort", release, { once: true });
  try {
    await shared.work;
    signal?.throwIfAborted();
    reviewItem(matterId, id, receipt, true);
  } finally {
    signal?.removeEventListener("abort", release);
    release();
  }
}
async function finishAcceptance(
  matterId: string,
  id: string,
  receipt: string,
  signal: AbortSignal,
) {
  const file = reviewFile(matterId, id, receipt);
  await screenDocument(file.bytes, signal);
  const hash = digest(file.bytes);
  let pages: Piece["pages"] = [];
  if (/\.(pdf|docx|txt)$/i.test(file.name)) {
    try {
      pages = await extractDocument(file.bytes, file.name, [], signal);
    } catch (error) {
      if ((error as { status?: number })?.status) throw error;
      /* The original is available even when text extraction is unavailable. */
    }
  }
  signal.throwIfAborted();
  transaction(() => {
    const current = reviewItem(matterId, id, receipt, true);
    if (current.state === "accepted") return;
    if (current.state !== "pending") throw conflict();
    const previous = db
      .prepare(
        "SELECT id FROM records WHERE kind='pieces' AND workspace_id=? AND json_extract(data,'$.matterId')=? AND json_extract(data,'$.contentHash')=? AND json_extract(data,'$.opponentNumber') IS NULL LIMIT 1",
      )
      .get(currentAccess().workspaceId, matterId, hash);
    const piece = previous
      ? get<Piece>("pieces", String(previous.id))!
      : saveImportedPiece({
          id: randomUUID(),
          matterId,
          name: file.name,
          label: String(current.label),
          size: file.bytes.length,
          createdAt: new Date().toISOString(),
          contentHash: hash,
          pages,
        });
    attachOriginal(matterId, piece.id, file.bytes);
    db.prepare(
      "UPDATE client_deposit_items SET state='accepted',bytes=NULL WHERE id=?",
    ).run(id);
    db.prepare(
      "UPDATE client_piece_requests SET received=1,piece_id=?,revision=revision+1 WHERE matter_id=? AND id=?",
    ).run(piece.id, matterId, current.request_id);
  });
}

export const publicClientDepositApi = Router();
export const depositNoticeApi = Router();
depositNoticeApi.get("/:workspace", (req, res) =>
  res.json(depositNoticeSettings(req.params.workspace)),
);
depositNoticeApi.put("/:workspace", (req, res) =>
  res.json(updateDepositNotice(req.params.workspace, req.body)),
);
const tokenOf = (header: string | undefined) =>
  header?.match(/^Bearer ([\w-]{43})$/)?.[1] ?? "";
publicClientDepositApi.get("/", (req, res) =>
  res.json(depositPortal(tokenOf(req.get("Authorization")))),
);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: depositMaxBytes, files: 1, fields: 0, parts: 2 },
}).single("file");
const admitDepositUpload = uploadAdmission(4);
publicClientDepositApi.post("/:id", (req, res, next) => {
  const token = tokenOf(req.get("Authorization"));
  const attempt = z.uuid().parse(req.get("X-Deposit-Receipt"));
  const round = req.get("X-Deposit-Round") || "";
  const slot = uploadSlot(token, req.params.id);
  if (
    slot.receipt === attempt &&
    (slot.state === "pending" || slot.state === "accepted")
  )
    return void res.json(depositPortal(token));
  if (
    (slot.state !== "waiting" && slot.state !== "redo") ||
    slot.receipt !== round ||
    attempt === round
  )
    throw conflict();
  admitDepositUpload(req, res, (admissionError) => {
    if (admissionError) return next(admissionError);
    upload(req, res, async (err) => {
      try {
        if (err)
          throw fail(
            err.code === "LIMIT_FILE_SIZE"
              ? "Le fichier dépasse 20 Mo."
              : "Envoyez un seul fichier à la fois.",
            413,
          );
        if (!req.file) throw fail("Choisissez un fichier.");
        await receiveDeposit(
          token,
          String(req.params.id),
          attempt,
          Buffer.from(req.file.originalname, "latin1").toString("utf8"),
          req.file.buffer,
          round,
          documentRequestSignal(res),
        );
        res.json(depositPortal(token));
      } catch (error) {
        next(error);
      }
    });
  });
});
const trackAcceptance = uploadAdmission(8);
export const clientDepositApi = Router();
clientDepositApi.get("/:matter/client/deposits", (req, res) =>
  res.json(cabinetDeposits(req.params.matter)),
);
clientDepositApi.post("/:matter/client/deposits", (req, res) =>
  res.json(createDepositLink(req.params.matter, req.body)),
);
clientDepositApi.post("/:matter/client/deposits/:id/revoke", (req, res) => {
  revokeDepositLink(req.params.matter, req.params.id);
  res.json({ ok: true });
});
clientDepositApi.get(
  "/:matter/client/submissions/:id/:receipt/file",
  async (req, res) => {
    const f = reviewFile(req.params.matter, req.params.id, req.params.receipt);
    if (!mayExport(req.params.matter))
      throw fail(
        "Seul le responsable des exports peut télécharger ce dépôt.",
        403,
      );
    await screenDocument(f.bytes);
    if (
      reviewItem(req.params.matter, req.params.id, req.params.receipt, false)
        .state !== "pending"
    )
      throw conflict();
    requireMatterExport(req.params.matter);
    res.attachment(f.name).type("application/octet-stream").send(f.bytes);
  },
);
clientDepositApi.post(
  "/:matter/client/submissions/:id/:receipt/accept",
  trackAcceptance,
  async (req, res) => {
    const matterId = String(req.params.matter);
    await acceptDeposit(
      matterId,
      String(req.params.id),
      String(req.params.receipt),
      documentRequestSignal(res),
    );
    res.json({ ok: true, followup: clientFollowup(matterId) });
  },
);
clientDepositApi.post(
  "/:matter/client/submissions/:id/:receipt/redo",
  (req, res) => {
    requestDepositCopy(
      req.params.matter,
      req.params.id,
      req.params.receipt,
      req.body.message,
    );
    res.json({ ok: true });
  },
);
