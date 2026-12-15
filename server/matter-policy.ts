import { PublicError } from "./public-error";
import { recordSecurity } from "./security-log";
import { Router } from "express";
import { z } from "zod";
import type { Matter, Draft } from "../src/types";
import { providerIds, type Provider } from "../shared/providers";
import type { MatterPolicy, PolicyView } from "../shared/matter-policy";
import { currentAccess, revokeMatterAccess } from "./access";
import {
  db,
  get,
  policyFor,
  canReadDraftVersion,
  assertMatterTransfer,
  isInternalDocument,
} from "./store";

const fail = (message: string, status = 403) =>
  new PublicError(message, status);
function matter(id: string) {
  const record = get<Matter & { ownerId: string }>("matters", id);
  if (!record) throw fail("Dossier introuvable.", 404);
  return record;
}
function canManage(m: Matter & { ownerId: string }) {
  const a = currentAccess();
  return (
    a.role === "admin" ||
    (m.visibility !== "team" && a.role === "editor" && a.userId === m.ownerId)
  );
}
function roster(m: Matter & { ownerId: string }) {
  return db
    .prepare(
      `SELECT u.name,u.id,m.role FROM memberships m JOIN users u ON u.id=m.user_id
 WHERE m.workspace_id=? AND (? OR u.id=?) ORDER BY u.name,u.id`,
    )
    .all(
      currentAccess().workspaceId,
      Number(m.visibility === "team"),
      m.ownerId,
    ) as PolicyView["members"];
}
export function auditMatter(id: string, event: string) {
  if (!id) return;
  const { userId } = currentAccess();
  matter(id);
  db.prepare(
    "INSERT INTO matter_events(matter_id,at,who,event) VALUES (?,?,?,?)",
  ).run(id, new Date().toISOString(), userId, event);
}
export function policyView(id: string): PolicyView {
  const m = matter(id),
    editable = canManage(m);
  const policy = policyFor(id);
  return {
    policy,
    ownerId: m.ownerId,
    editable,
    members: roster(m).filter(
      (r) => editable || !policy.members || policy.members.includes(r.id),
    ),
    audit: editable
      ? (db
          .prepare(
            `SELECT e.id,e.at,coalesce(u.name,'Ancien membre') who,e.event FROM matter_events e LEFT JOIN users u ON u.id=e.who
 WHERE e.matter_id=? ORDER BY e.id DESC LIMIT 100`,
          )
          .all(id) as PolicyView["audit"])
      : [],
  };
}
const schema = z.object({
  revision: z.number().int().nonnegative(),
  members: z.array(z.uuid()).max(500).nullable(),
  ai: z.enum(["allowed", "none", "local"]),
  providers: z.array(z.enum(providerIds)).max(providerIds.length),
  maskClient: z.boolean(),
  confidential: z.boolean().optional(),
  exporter: z.uuid().nullable(),
  doubleApproval: z.boolean(),
});
export function changePolicy(id: string, body: unknown) {
  currentAccess(true);
  const m = matter(id);
  if (!canManage(m))
    throw fail(
      "Seul un administrateur autorisé ou le titulaire d’un dossier privé peut modifier ces règles.",
    );
  const next = schema.parse(body);
  const old = policyFor(id);
  if (old.confidential && next.confidential === undefined)
    throw fail(
      "Confirmez explicitement la modification du mode confidentiel.",
      409,
    );
  if (next.confidential) {
    if (next.ai === "allowed")
      throw fail("Le mode confidentiel interdit les fournisseurs externes.");
    next.maskClient = true;
  }
  if (next.revision !== old.revision)
    throw fail("Les règles ont changé. Actualisez le dossier.", 409);
  if (m.visibility !== "team" && (next.members || next.doubleApproval))
    throw fail(
      "Les équipes et le double visa nécessitent un dossier partagé.",
      400,
    );
  const all = roster(m);
  if (next.members) {
    if (
      next.members.some(
        (uid) => !all.some((r) => r.id === uid) && !old.members?.includes(uid),
      )
    )
      throw fail("Membre inconnu.", 400);
    next.members = [...new Set([...next.members, m.ownerId])].filter((uid) =>
      all.some((r) => r.id === uid),
    );
  }
  const enabled = all.filter(
    (r) => !next.members || next.members.includes(r.id),
  );
  const writers = enabled.filter((r) => r.role !== "reader");
  if (
    !writers.length ||
    (m.visibility === "team" &&
      !enabled.some((r) => r.id === currentAccess().userId))
  )
    throw fail("Conservez votre accès et au moins un rédacteur.", 400);
  if (next.exporter && !writers.some((r) => r.id === next.exporter))
    throw fail("Choisissez un responsable autorisé à rédiger.", 400);
  if (next.doubleApproval && writers.length < 3)
    throw fail(
      "Le double visa nécessite un demandeur et deux autres rédacteurs.",
      400,
    );
  next.providers = [...new Set(next.providers)];
  if (next.ai === "allowed" && !next.providers.length)
    throw fail("Choisissez un fournisseur ou interdisez l’IA.", 400);
  if (next.ai === "local") next.providers = ["ollama"];
  const removed = all.filter(
    (r) =>
      (!old.members || old.members.includes(r.id)) &&
      next.members &&
      !next.members.includes(r.id),
  );
  const a = currentAccess();
  next.revision++;
  db.exec("SAVEPOINT change_policy");
  try {
    db.prepare(
      `INSERT INTO matter_policies VALUES(?,?) ON CONFLICT(matter_id) DO UPDATE SET policy=excluded.policy`,
    ).run(id, JSON.stringify(next));
    if (
      removed.length &&
      db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='version_approvals'",
        )
        .get()
    ) {
      db.prepare(
        `UPDATE version_approvals SET state='cancelled',decidedAt=?,comment='Accès modifié' WHERE state='pending' AND draftId IN
 (SELECT id FROM records WHERE kind='drafts' AND json_extract(data,'$.matterId')=?) AND (reviewerId IN (SELECT value FROM json_each(?)) OR requesterId IN (SELECT value FROM json_each(?)))`,
      ).run(
        new Date().toISOString(),
        id,
        JSON.stringify(removed.map((r) => r.id)),
        JSON.stringify(removed.map((r) => r.id)),
      );
    }
    if (
      next.confidential &&
      !old.confidential &&
      db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE name=\'client_deposit_links\'",
        )
        .get()
    )
      db.prepare(
        "UPDATE client_deposit_links SET revoked=1 WHERE matter_id=? AND revoked=0",
      ).run(id);
    recordSecurity("policy", a, "success", { reference: id });
    auditMatter(id, "Règles modifiées · révision " + next.revision);
    db.exec("RELEASE change_policy");
  } catch (e) {
    db.exec("ROLLBACK TO change_policy; RELEASE change_policy");
    throw e;
  }
  for (const r of removed) revokeMatterAccess(a.workspaceId, r.id);
  return policyView(id);
}
// A restricted team dossier must remain administrable without implicitly extending access.
export function checkAdminTransfer(workspaceId: string, departing: string) {
  const blocked = db
    .prepare(
      `SELECT 1 FROM matter_policies p JOIN records r ON r.id=p.matter_id
 WHERE r.workspace_id=? AND json_extract(r.data,'$.visibility')='team'
 AND EXISTS(SELECT 1 FROM json_each(p.policy,'$.members') WHERE value=?)
 AND NOT EXISTS(SELECT 1 FROM memberships m JOIN json_each(p.policy,'$.members') j ON m.user_id=j.value
 WHERE m.workspace_id=r.workspace_id AND m.user_id<>? AND m.role='admin') LIMIT 1`,
    )
    .get(workspaceId, departing, departing);
  if (blocked)
    throw fail(
      "Un dossier restreint perdrait son dernier administrateur. Confiez d’abord son administration à un membre autorisé.",
      409,
    );
}
export function approvalCount(versionId: string) {
  return Number(
    db
      .prepare(
        "SELECT count(DISTINCT reviewerId) AS n FROM version_approvals WHERE versionId=? AND state='approved'",
      )
      .get(versionId)?.n ?? 0,
  );
}
export function mayExport(id: string) {
  if (!id) return true;
  matter(id);
  const { exporter } = policyFor(id);
  const actor = currentAccess();
  return !exporter || (exporter === actor.userId && actor.role !== "reader");
}
export function requireMatterExport(id: string, versionId?: string) {
  if (!id) return;
  if (!mayExport(id))
    throw fail(
      "Seul le responsable désigné peut exporter les fichiers de ce dossier.",
    );
  if (versionId !== undefined) {
    const draftId = db
      .prepare(
        "SELECT json_extract(data,'$.draftId') AS id FROM records WHERE kind='draftVersions' AND id=?",
      )
      .get(versionId)?.id;
    if (draftId && isInternalDocument(String(draftId)))
      throw fail(
        "Document interne au cabinet. Préparez une copie revue avant toute communication.",
      );
    if (
      policyFor(id).doubleApproval &&
      (!draftId ||
        get<Draft>("drafts", String(draftId))?.matterId !== id ||
        !canReadDraftVersion(String(draftId), versionId) ||
        approvalCount(versionId) < 2)
    )
      throw fail(
        "Deux visas sont requis. Téléchargez une version approuvée depuis l’historique.",
      );
  }
  recordSecurity("export", currentAccess(), "success", { reference: id });
  auditMatter(
    id,
    versionId ? "Export autorisé · version Word" : "Export autorisé",
  );
}
export function requireDraftExport(draftId: string, versionId?: string) {
  const draft = get<Draft>("drafts", draftId);
  if (!draft) throw fail("Document introuvable.", 404);
  if (isInternalDocument(draftId))
    throw fail("Document interne au cabinet. Préparez une copie revue.");
  requireMatterExport(draft.matterId, versionId);
}
// The loopback API can still forward a named cloud model to Ollama.
export function isOllamaCloudModel(model: string) {
  return /(?:^|[:/@._-])cloud(?:$|[:/@._-])/i.test(model.trim());
}
export function aiPolicy(
  id: string,
  provider: Provider,
  origin?: string,
  model?: string,
) {
  if (!id) return;
  const m = matter(id);
  const p = policyFor(id);
  if (
    (p.confidential && p.ai !== "local") ||
    p.ai === "none" ||
    !p.providers.includes(provider)
  )
    throw fail("Ce fournisseur IA est interdit pour ce dossier.");
  if (
    p.ai === "local" &&
    (provider !== "ollama" ||
      !origin ||
      !["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname))
  )
    throw fail(
      "Ce dossier nécessite une connexion Ollama sur la machine du serveur.",
    );
  if (p.ai === "local" && (!model?.trim() || isOllamaCloudModel(model)))
    throw fail(
      "Ce dossier exige un modèle local. Sélectionnez un modèle Ollama installé sur le serveur, sans mention cloud.",
    );
  return {
    revision: p.revision,
    client: p.maskClient ? m.client : undefined,
    local: p.ai === "local",
  };
}
export function matterPolicyApi(invalidate: (draftId: string) => void) {
  const router = Router();
  router.get("/:id/policy", (req, res) => {
    if (req.query.open === "1")
      auditMatter(req.params.id, "Consultation du dossier");
    res.json(policyView(req.params.id));
  });
  router.post("/:id/temporary-export", (req, res) => {
    currentAccess(true);
    requireMatterExport(req.params.id, "");
    res.json({ ok: true });
  });
  router.post("/:id/transfer", (req, res) => {
    currentAccess(true);
    matter(req.params.id);
    assertMatterTransfer(
      req.params.id,
      z.union([z.uuid(), z.literal("")]).parse(req.body.matterId),
    );
    res.json({ ok: true });
  });
  router.post("/:id/policy", (req, res) => {
    const view = changePolicy(req.params.id, req.body);
    for (const d of db
      .prepare(
        "SELECT id FROM records WHERE kind='drafts' AND json_extract(data,'$.matterId')=?",
      )
      .all(req.params.id))
      invalidate(String(d.id));
    res.json(view);
  });
  return router;
}
