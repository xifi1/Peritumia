import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import { DomUtils, parseDocument } from "htmlparser2";
import {
  db,
  get,
  draftVersions,
  list,
  policyFor,
  canReadDraftVersion,
} from "./store";
import { currentAccess } from "./access";
import {
  auditMatter,
  mayExport,
  approvalCount,
  requireMatterExport,
} from "./matter-policy";
import "./version-approvals";
import "./auth"; // Initialize memberships before installing revocation triggers on first launch.
import { htmlToWord } from "./office";
import { createPortalSignatures } from "./portal-signatures";
import { screenDocument } from "./document-security";
import { feeStatement } from "./matter-fees";
import { requestedPieces } from "./client-followup";
import * as forms from "./questionnaires";
import {
  depositPortal,
  depositSelection,
  issueDepositLink,
  tokenLink,
} from "./client-deposits";
import type { Draft, Matter } from "../src/types";
import type {
  PortalAccess,
  PortalEvent,
  PortalFees,
  PortalOverview,
  PortalPublication,
  PublicPortal,
} from "../shared/client-portal";

db.exec(`
CREATE TABLE IF NOT EXISTS client_portal_events (
 id INTEGER PRIMARY KEY, link_id TEXT NOT NULL REFERENCES client_portals(link_id) ON DELETE CASCADE,
 at TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, document_id TEXT, nonce TEXT, UNIQUE(link_id, nonce)
);
CREATE INDEX IF NOT EXISTS client_portal_events_by_link ON client_portal_events(link_id,id);
CREATE TRIGGER IF NOT EXISTS close_portal_after_closure AFTER UPDATE OF data ON records
WHEN NEW.kind='matters' AND json_extract(NEW.data,'$.closedAt') IS NOT NULL BEGIN
 UPDATE client_deposit_links SET revoked=1 WHERE matter_id=NEW.id AND id IN (SELECT link_id FROM client_portals);
END;
CREATE TRIGGER IF NOT EXISTS record_portal_revocation AFTER UPDATE OF revoked ON client_deposit_links
WHEN OLD.revoked=0 AND NEW.revoked=1 BEGIN
 INSERT INTO client_portal_events(link_id,at,kind,text) SELECT link_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'revoke','' FROM client_portals WHERE link_id=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS record_portal_upload AFTER UPDATE OF state ON client_deposit_items
WHEN NEW.state='pending' AND OLD.state<>'pending' BEGIN
 INSERT INTO client_portal_events(link_id,at,kind,text) SELECT link_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'upload',NEW.label FROM client_portals WHERE link_id=NEW.link_id;
END;
`);
for (const operation of ["INSERT", "UPDATE"]) {
  db.exec(`CREATE TRIGGER IF NOT EXISTS close_portal_after_policy_${operation} AFTER ${operation} ON matter_policies BEGIN
 UPDATE client_deposit_links SET revoked=1 WHERE revoked=0 AND matter_id=NEW.matter_id AND id IN (SELECT link_id FROM client_portals);
 END`);
}
{
  for (const [operation, condition] of [
    ["DELETE", ""],
    ["UPDATE", "WHEN NEW.role='reader'"],
  ]) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS close_portal_after_membership_${operation} AFTER ${operation} ON memberships ${condition} BEGIN
 UPDATE client_deposit_links SET revoked=1 WHERE revoked=0 AND id IN (SELECT link_id FROM client_portals WHERE actor=OLD.user_id AND workspace_id=OLD.workspace_id);
 END`);
    db.exec(`CREATE TRIGGER IF NOT EXISTS close_questionnaire_after_membership_${operation} AFTER ${operation} ON memberships ${condition} BEGIN
 UPDATE client_questionnaires SET revoked=1,sealed=NULL WHERE file_id IN (SELECT id FROM intake_files WHERE owner_id=OLD.user_id AND workspace_id=OLD.workspace_id);
 END`);
  }
}

const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const unavailable = () =>
  fail(
    "Accès indisponible. Vérifiez le lien et le code auprès du cabinet.",
    404,
  );
const stale = () =>
  fail("La sélection a changé. Actualisez le contenu avant publication.", 409);
const now = () => new Date().toISOString();
function atomic<T>(fn: () => T) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
function access(id: string, write = false) {
  currentAccess(write);
  const matter = get<Matter>("matters", id);
  if (!matter) throw unavailable();
  return matter;
}
function fees(id: string): PortalFees {
  const fee = feeStatement(id);
  return {
    revision: fee.revision,
    lines: fee.entries.map(({ kind, label, cents, date }) => ({
      kind,
      label,
      date,
      cents,
    })),
  };
}
function ready(id: string, version: string) {
  if (
    db
      .prepare(
        "SELECT 1 FROM version_approvals WHERE versionId=? AND state IN ('pending','corrections')",
      )
      .get(version)
  )
    return false;
  return !policyFor(id).doubleApproval || approvalCount(version) >= 2;
}
// A public request can project only a specific published snapshot in its original
// matter. The current head and the author's session are never exposed.
function versionRow(id: string, version: string, withContent = false) {
  return db
    .prepare(
      `SELECT v.id,json_extract(v.data,'$.number') number,
 json_extract(v.data,'$.title') title, json_extract(v.data,'$.createdAt') createdAt, d.id parent
 ${withContent ? ",v.data content" : ""}
 FROM records v JOIN records d ON d.id=json_extract(v.data,'$.draftId') AND d.kind='drafts' AND d.workspace_id=v.workspace_id
 JOIN records m ON m.id=json_extract(d.data,'$.matterId') AND m.kind='matters' AND m.workspace_id=v.workspace_id
 WHERE v.kind='draftVersions' AND v.id=? AND m.id=? AND json_extract(v.data,'$.draft.matterId')=m.id`,
    )
    .get(version, id);
}
function events(id: string, publicOnly = false): PortalEvent[] {
  return db
    .prepare(
      `SELECT at,kind,text,document_id documentId FROM client_portal_events WHERE link_id=? ${publicOnly ? "AND kind IN ('message','confirm')" : ""} ORDER BY id DESC`,
    )
    .all(id)
    .map((row) => ({
      at: String(row.at),
      kind: row.kind as PortalEvent["kind"],
      text: String(row.text),
      ...(row.documentId ? { documentId: String(row.documentId) } : {}),
    }));
}
function event(
  id: string,
  kind: PortalEvent["kind"],
  text = "",
  document?: string,
  nonce?: string,
) {
  db.prepare(
    "INSERT INTO client_portal_events(link_id,at,kind,text,document_id,nonce) VALUES(?,?,?,?,?,?)",
  ).run(id, now(), kind, text, document ?? null, nonce ?? null);
}
export function portalOverview(id: string): PortalOverview {
  const matter = access(id);
  const canExport = currentAccess().role !== "reader" && mayExport(id);
  const publishable = !matter.closedAt && canExport;
  const documents = publishable
    ? list<Draft>("drafts")
        .filter((d) => d.matterId === id)
        .flatMap((d) =>
          draftVersions(d.id).map((v) => ({
            id: v.id,
            title: v.title,
            createdAt: v.createdAt,
            number: v.number,
            final: false,
            available: !!versionRow(id, v.id) && ready(id, v.id),
          })),
        )
    : [];
  return {
    documents,
    canExport,
    publishable,
    fees: fees(id),
    requests: requestedPieces(id).filter((r) => !r.received),
    history: db
      .prepare(
        `SELECT l.id,l.provider,l.expires_at,l.revoked,p.publication,p.published_at FROM client_deposit_links l JOIN client_portals p ON p.link_id=l.id WHERE l.matter_id=? ORDER BY l.rowid DESC`,
      )
      .all(id)
      .map((row) => ({
        id: String(row.id),
        recipient: String(row.provider),
        expiresAt: String(row.expires_at),
        publishedAt: String(row.published_at),
        revoked: !!row.revoked,
        publication: JSON.parse(String(row.publication)),
        questionnaire: forms.portalRecord(String(row.id)),
        events: events(String(row.id)),
        signatures: signatures.states(String(row.id), true),
      })),
  };
}
const publishSchema = depositSelection
  .extend({
    recipient: z.string().trim().min(1).max(130),
    next: z.string().trim().max(2000),
    instruction: z.string().trim().max(1500),
    questionnaire: forms.questionnaireSchema.optional(),
    documents: z
      .array(z.strictObject({ id: z.uuid(), final: z.boolean() }))
      .max(25),
    fees: z.number().int().positive().nullable(),
    confirmed: z.literal(true),
  })
  .strict();
export function publishPortal(id: string, input: unknown): PortalAccess {
  const body = publishSchema.parse(input);
  return atomic(() => {
    const a = currentAccess(true);
    if (access(id).closedAt) throw stale();
    requireMatterExport(id);
    const documents = body.documents.map((d) => {
      const v = versionRow(id, d.id);
      if (
        !v ||
        !canReadDraftVersion(String(v.parent), d.id) ||
        !ready(id, d.id)
      )
        throw stale();
      requireMatterExport(id, d.id);
      return {
        id: d.id,
        title: String(v.title),
        number: Number(v.number),
        createdAt: String(v.createdAt),
        final: d.final,
      };
    });
    if (new Set(documents.map((d) => d.id)).size !== documents.length)
      throw stale();
    const statement = body.fees === null ? null : fees(id);
    if (
      statement &&
      (statement.revision !== body.fees || !statement.lines.length)
    )
      throw stale();
    if (
      !documents.length &&
      !statement &&
      !body.next &&
      !body.instruction &&
      !body.questionnaire &&
      !body.requests.length
    )
      throw fail("Choisissez au moins un contenu à partager.");
    const link = issueDepositLink(id, body, body.recipient);
    const labels = db
      .prepare(
        "SELECT label FROM client_deposit_items WHERE link_id=? ORDER BY rowid",
      )
      .all(link.id)
      .map((r) => String(r.label));
    // The recipient is a private label even if the request uses a generic provider.
    db.prepare("UPDATE client_deposit_links SET provider=? WHERE id=?").run(
      body.recipient,
      link.id,
    );
    const content: PortalPublication = {
      documents,
      next: body.next,
      instruction: body.instruction,
      questionnaire: body.questionnaire,
      fees: statement,
      labels,
    };
    db.prepare(
      "INSERT INTO client_portals(link_id,workspace_id,actor,policy_revision,published_at,publication) VALUES (?,?,?,?,?,?)",
    ).run(
      link.id,
      a.workspaceId,
      a.userId,
      policyFor(id).revision,
      now(),
      JSON.stringify(content),
    );
    tokenLink(link.token);
    if (body.questionnaire) forms.addPortalQuestionnaire(link, body.questionnaire);
    event(link.id, "publish");
    auditMatter(id, "Espace client ouvert · " + link.id);
    // Split a 256-bit capability for delivery via two independent channels.
    // Only the hash of the whole capability is kept by the server.
    return {
      id: link.id,
      token: link.token.slice(0, 31),
      code: link.token.slice(31),
      expiresAt: link.expiresAt,
    };
  });
}
export function revokePortal(id: string, linkId: string) {
  return atomic(() => {
    access(id, true);
    if (
      !db
        .prepare(
          "UPDATE client_deposit_links SET revoked=1 WHERE id=? AND matter_id=? AND id IN (SELECT link_id FROM client_portals)",
        )
        .run(linkId, id).changes
    )
      throw unavailable();
    auditMatter(id, "Espace client révoqué · " + linkId);
    return { ok: true };
  });
}
function grant(token: string) {
  const link = tokenLink(token);
  const row = db
    .prepare(
      "SELECT publication,published_at FROM client_portals WHERE link_id=?",
    )
    .get(link.id);
  if (!row) throw unavailable();
  const publication: PortalPublication = JSON.parse(String(row.publication));
  return { link, publication, publishedAt: String(row.published_at) };
}
function available(matterId: string, v: string) {
  return !!versionRow(matterId, v) && ready(matterId, v);
}
export function publicPortal(token: string, recordVisit = true): PublicPortal {
  const contact = forms.contactPortal(token);
  if (contact) return contact;
  const { link, publication, publishedAt } = grant(token);
  const deposit = depositPortal(token);
  if (recordVisit) {
    const last = db
      .prepare(
        "SELECT at FROM client_portal_events WHERE link_id=? AND kind='open' ORDER BY id DESC LIMIT 1",
      )
      .get(link.id);
    if (!last || Date.parse(String(last.at)) + 60_000 <= Date.now())
      event(link.id, "open");
  }
  const documents = publication.documents.filter((v) =>
    available(link.matterId, v.id),
  );
  const messages = events(link.id, true).filter(
    (e) => !e.documentId || documents.some((d) => d.id === e.documentId),
  );
  return {
    ...publication,
    progress: forms.portalProgress(link.id),
    labels: deposit.items.map((i) => i.label),
    documents,
    signatures: signatures.states(link.id).filter((s) =>
      documents.some((d) => d.id === s.version),
    ),
    publishedAt,
    expiresAt: link.expiresAt,
    privacyNotice: deposit.privacyNotice,
    messages,
  };
}
const messageSchema = z.strictObject({
  nonce: z.uuid(),
  kind: z.enum(["message", "confirm"]),
  text: z.string().trim().max(2000),
  documentId: z.uuid().optional(),
});
export function sendPortalMessage(token: string, input: unknown) {
  const b = messageSchema.parse(input);
  return atomic(() => {
    const { link, publication } = grant(token);
    if (
      b.documentId &&
      (!publication.documents.some((v) => v.id === b.documentId) ||
        !available(link.matterId, b.documentId))
    )
      throw unavailable();
    if (b.kind === "message" && !b.text) throw fail("Saisissez un message.");
    if (
      b.kind === "confirm" &&
      (!publication.instruction || b.documentId || b.text)
    )
      throw fail("Instruction indisponible.");
    const items = events(link.id, true);
    const previous = db
      .prepare(
        "SELECT kind,document_id,text FROM client_portal_events WHERE link_id=? AND nonce=?",
      )
      .get(link.id, b.nonce);
    if (
      previous &&
      (previous.kind !== b.kind ||
        previous.document_id !== (b.documentId ?? null) ||
        previous.text !== b.text)
    )
      throw stale();
    if (
      !previous &&
      !(b.kind === "confirm" && items.some((m) => m.kind === "confirm"))
    ) {
      if (
        items.filter((e) => e.kind === "message").length >= 100 &&
        b.kind === "message"
      )
        throw fail("Limite de messages atteinte. Contactez le cabinet.", 429);
      event(link.id, b.kind, b.text, b.documentId, b.nonce);
    }
    return publicPortal(token, false);
  });
}
function fileGrant(token: string, id: string) {
  const { link, publication } = grant(token);
  if (
    !publication.documents.some((v) => v.id === id) ||
    !ready(link.matterId, id)
  )
    throw unavailable();
  const row = versionRow(link.matterId, id, true);
  if (!row) throw unavailable();
  const data = JSON.parse(String(row.content));
  return {
    link,
    html: String(data.draft.html),
    base64: data.base64 as string | undefined,
  };
}
export function portalPreview(token: string, id: string) {
  const { html } = fileGrant(token, id);
  return {
    text: DomUtils.innerText(
      parseDocument(html.replace(/<\/(p|h[1-6]|li|tr)>/gi, "$&\n")).children,
    ),
  };
}
function limitDownloads(linkId: string) {
  const count = Number(
    db
      .prepare(
        "SELECT count(*) n FROM client_portal_events WHERE link_id=? AND kind='download' AND at>?",
      )
      .get(linkId, new Date(Date.now() - 60_000).toISOString())?.n,
  );
  if (count >= 15)
    throw fail(
      "Plusieurs téléchargements récents. Réessayez dans une minute.",
      429,
    );
}
export async function portalFile(token: string, id: string) {
  const { link, html, base64 } = fileGrant(token, id);
  limitDownloads(link.id);
  const content = base64
    ? Buffer.from(base64, "base64")
    : await htmlToWord(html);
  await screenDocument(content, undefined, link.workspaceId);
  fileGrant(token, id);
  event(link.id, "download", "", id);
  return content;
}
export const clientPortalApi = Router();
export const publicClientPortalApi = Router();
const contactPath = "/contacts/:file/questionnaire";
clientPortalApi.get(contactPath, (req, res) =>
  res.json(forms.contactRecords(req.params.file)),
);
clientPortalApi.post(contactPath, (req, res) =>
  res.json(atomic(() => forms.publishContact(req.params.file, req.body))),
);
clientPortalApi.post("/contacts/:file/questionnaire/:form/revoke", (req, res) => {
  atomic(() => forms.revokeContact(req.params.file, req.params.form));
  res.json({ ok: true });
});
clientPortalApi.post("/contacts/:file/questionnaire/:form/check", (req, res) =>
  res.json(forms.checkQuestionnaire({fileId:req.params.file}, req.params.form, req.body)),
);
clientPortalApi.post("/contacts/:file/questionnaire/:form/review", (req, res) =>
  res.json(atomic(() => forms.reviewQuestionnaire({fileId:req.params.file}, req.params.form, req.body))),
);
clientPortalApi.post("/:id/client/portal/:link/check", (req, res) =>
  res.json(forms.checkQuestionnaire({matterId:req.params.id}, req.params.link, req.body)),
);
clientPortalApi.post("/:id/client/portal/:link/review", (req, res) =>
  res.json(atomic(() => {
    const result = forms.reviewQuestionnaire({matterId:req.params.id}, req.params.link, req.body);
    event(req.params.link, "reviewed");
    return result;
  })),
);
clientPortalApi.get("/:id/client/portal", (req, res) =>
  res.json(portalOverview(req.params.id)),
);
clientPortalApi.post("/:id/client/portal", (req, res) =>
  res.json(publishPortal(req.params.id, req.body)),
);
clientPortalApi.post("/:id/client/portal/:link/revoke", (req, res) =>
  res.json(revokePortal(req.params.id, req.params.link)),
);
const bearer = (value: string | undefined) =>
  value?.match(/^Bearer ([\w-]{43})$/)?.[1] ?? "";
export const signatures = createPortalSignatures({
  clientPortalApi, publicClientPortalApi, bearer, grant, publicPortal,
  access, ready, versionRow, atomic, event, limitDownloads,
});
publicClientPortalApi.get("/", (req, res) =>
  res.json(publicPortal(bearer(req.get("authorization")))),
);
publicClientPortalApi.post("/questionnaire", (req, res) =>
  res.json(atomic(() => {
    const {revision,submittedAt,portalId} = forms.updateQuestionnaire(bearer(req.get("authorization")), req.body);
    if (submittedAt && portalId) event(portalId, "answered");
    return {revision, submittedAt};
  })),
);
publicClientPortalApi.post("/messages", (req, res) =>
  res.json(sendPortalMessage(bearer(req.get("authorization")), req.body)),
);
publicClientPortalApi.get("/documents/:id", (req, res) =>
  res.json(portalPreview(bearer(req.get("authorization")), req.params.id)),
);
publicClientPortalApi.get("/documents/:id/docx", async (req, res) => {
  const file = await portalFile(
    bearer(req.get("authorization")),
    req.params.id,
  );
  res.attachment("document.docx").send(file);
});
