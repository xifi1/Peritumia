import { createHash, randomUUID, createPublicKey, verify } from "node:crypto";
import type { Router } from "express";
import { z } from "zod";
import type { PortalEvent, PortalPublication } from "../shared/client-portal";
import {
  signedPayload,
  readSignatureProof,
  type SignatureRequest,
  type SignatureProof,
  type SignatureState,
} from "../shared/signature";
import { db, canReadDraftVersion } from "./store";
import { PublicError } from "./public-error";
import { requireMatterExport, auditMatter } from "./matter-policy";
import { signaturePdf } from "./signature-pdf";
import { preflightWord } from "./documents";
import { screenDocument } from "./document-security";
import { saveSignedContract } from "./signed-contracts";
import { currentAccess } from "./access";

db.exec(`
CREATE TABLE IF NOT EXISTS portal_signatures (
  link_id TEXT NOT NULL REFERENCES client_portals(link_id) ON DELETE CASCADE,
  version_id TEXT NOT NULL, id TEXT NOT NULL UNIQUE,
  request TEXT NOT NULL, pdf BLOB NOT NULL,
  downloaded INTEGER NOT NULL DEFAULT 0,
  signer TEXT, signed_at TEXT, refused_at TEXT, proof TEXT,
  PRIMARY KEY(link_id, version_id)
);
CREATE INDEX IF NOT EXISTS portal_signed_versions
  ON portal_signatures(version_id) WHERE signed_at IS NOT NULL;
`);

type Portal = {
  limitDownloads: (id: string) => void;
  clientPortalApi: Router;
  publicClientPortalApi: Router;
  bearer: (value: string | undefined) => string;
  grant: (token: string) => {
    link: { id: string; matterId: string; workspaceId: string };
    publication: PortalPublication;
  };
  publicPortal: (token: string, recordVisit?: boolean) => PortalPublication;
  access: (id: string, write?: boolean) => { closedAt?: string | null };
  ready: (id: string, version: string) => boolean;
  versionRow: (
    id: string,
    version: string,
    withContent?: boolean,
  ) => Record<string, unknown> | undefined;
  atomic: <T>(fn: () => T) => T;
  event: (
    id: string,
    kind: PortalEvent["kind"],
    text?: string,
    document?: string,
  ) => void;
};
const now = () => new Date().toISOString();
const unavailable = () =>
  new PublicError("Demande de signature indisponible.", 404);
const changed = () =>
  new PublicError(
    "Cette demande a changé. Actualisez l’espace avant de continuer.",
    409,
  );
const digest = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");
const approval = z.strictObject({
  request: z.uuid(),
  consent: z.literal(true),
  signer: z
    .string()
    .trim()
    .min(2)
    .max(130)
    .regex(/^[^\p{C}\r\n]+$/u),
  publicKey: z
    .string()
    .max(180)
    .regex(/^[\w+/]+=*$/),
  signature: z
    .string()
    .max(90)
    .regex(/^[\w+/]+=*$/),
});

export function verifySignature(
  pdf: Buffer,
  proof: SignatureProof,
  expected?: string,
) {
  try {
    if (expected !== undefined && expected !== proof.payload) return false;
    if (
      pdf.subarray(0, 5).toString() !== "%PDF-" ||
      readSignatureProof(proof).pdfHash !== digest(pdf)
    )
      return false;
    const key = createPublicKey({
      type: "spki",
      format: "der",
      key: Buffer.from(proof.publicKey, "base64"),
    });
    return (
      key.asymmetricKeyType === "ec" &&
      key.asymmetricKeyDetails?.namedCurve === "prime256v1" &&
      verify(
        "sha256",
        Buffer.from(proof.payload),
        { key, dsaEncoding: "ieee-p1363" },
        Buffer.from(proof.signature, "base64"),
      )
    );
  } catch {
    return false;
  }
}

export function createPortalSignatures(p: Portal) {
  function archivedHash(row: Record<string, unknown>) {
    try {
      const proof: SignatureProof = JSON.parse(String(row.proof));
      const data = readSignatureProof(proof);
      if (
        row.refused_at ||
        row.signed_at !== proof.receivedAt ||
        data.request !== row.id ||
        data.version !== row.version_id ||
        signedPayload(JSON.parse(String(row.request)), String(row.signer)) !==
          proof.payload
      )
        return undefined;
      return digest(JSON.stringify(proof, null, 2));
    } catch {
      return undefined;
    }
  }
  function states(link: string, cabinet = false): SignatureState[] {
    return db
      .prepare(
        `SELECT id,version_id,request,signer,signed_at,refused_at,proof,
      EXISTS(SELECT 1 FROM signed_contracts sc JOIN client_deposit_links l ON l.matter_id=sc.matter_id
        WHERE l.id=s.link_id AND sc.id=s.id AND sc.signed_bytes=s.pdf) tracked
      FROM portal_signatures s WHERE link_id=?`,
      )
      .all(link)
      .map((r) => ({
        ...JSON.parse(String(r.request)),
        ...(r.signed_at
          ? {
              signedAt: String(r.signed_at),
              signer: String(r.signer),
              proofHash: archivedHash(r),
            }
          : {}),
        ...(r.refused_at ? { refusedAt: String(r.refused_at) } : {}),
        ...(cabinet ? { tracked: !!r.tracked } : {}),
      }));
  }
  function cabinet(
    mid: string,
    link: string,
    version: string,
    write = false,
    active = false,
  ) {
    // Both publishing and retrieving a proof require an editor. The latter
    // remains available after closure, subject to the current export policy.
    const matter = p.access(mid, true);
    const item = db
      .prepare(
        `SELECT l.revoked,l.expires_at,p.publication FROM client_deposit_links l JOIN client_portals p ON p.link_id=l.id
      WHERE l.matter_id=? AND l.id=?`,
      )
      .get(mid, link);
    if (
      !item ||
      (write && matter.closedAt) ||
      (active && (item.revoked || String(item.expires_at) <= now()))
    )
      throw unavailable();
    const publication: PortalPublication = JSON.parse(String(item.publication));
    const doc = publication.documents.find((d) => d.id === version && d.final);
    const row = p.versionRow(mid, version, true);
    if (
      !doc ||
      !row ||
      !p.ready(mid, version) ||
      !canReadDraftVersion(String(row.parent), version)
    )
      throw unavailable();
    const { draft, base64 } = JSON.parse(String(row.content));
    const native = base64 ? Buffer.from(base64, "base64") : undefined;
    const sourceHash = digest(native ?? String(draft.html));
    const saved = db
      .prepare(
        "SELECT sha256,generated FROM client_portal_word_checks WHERE link_id=? AND version_id=?",
      )
      .get(link, version);
    const word =
      native ??
      (saved?.generated
        ? Buffer.from(saved.generated as Uint8Array)
        : undefined);
    // Compare the exact Word delivered to the recipient, including documents
    // generated from HTML. Older signed archives remain recoverable.
    if (active && (!word || (saved && digest(word) !== saved.sha256)))
      throw changed();
    return { html: String(draft.html), sourceHash, doc, word };
  }
  async function prepare(
    mid: string,
    link: string,
    version: string,
    publish?: unknown,
  ) {
    const before = cabinet(mid, link, version, true, true);
    requireMatterExport(mid, version);
    const check = before.word ? await preflightWord(before.word) : undefined;
    if (
      check?.changes ||
      check?.hidden ||
      check?.comments ||
      check?.placeholders
    )
      throw new PublicError(
        "Résolvez les révisions, commentaires, champs et textes masqués du Word avant de publier une nouvelle version définitive.",
        422,
      );
    const pdf = await signaturePdf(before.html, before.doc.number, check?.text);
    await screenDocument(pdf);
    const pdfHash = digest(pdf);
    return p.atomic(() => {
      const { doc, sourceHash } = cabinet(mid, link, version, true, true);
      if (sourceHash !== before.sourceHash) throw changed();
      requireMatterExport(mid, version);
      if (publish !== undefined) {
        const input = z
          .strictObject({
            pdfHash: z.string().length(64),
            confirmed: z.literal(true),
          })
          .parse(publish);
        if (input.pdfHash !== pdfHash) throw changed();
        const request: SignatureRequest = {
          id: randomUUID(),
          version,
          number: doc.number,
          title: doc.title,
          sourceHash,
          pdfHash,
          requestedAt: now(),
        };
        if (
          !db
            .prepare(
              "INSERT OR IGNORE INTO portal_signatures(link_id,version_id,id,request,pdf) VALUES(?,?,?,?,?)",
            )
            .run(link, version, request.id, JSON.stringify(request), pdf)
            .changes
        )
          throw changed();
        p.event(link, "signature", "", version);
        auditMatter(mid, "Signature demandée · " + request.id);
      }
      return { pdf, pdfHash };
    });
  }
  function entry(link: string, version: string) {
    const row = db
      .prepare(
        "SELECT * FROM portal_signatures WHERE link_id=? AND version_id=?",
      )
      .get(link, version);
    if (!row) throw unavailable();
    const request: SignatureRequest = JSON.parse(String(row.request));
    const pdf = Buffer.from(row.pdf as Uint8Array);
    const proof: SignatureProof | undefined = row.proof
      ? JSON.parse(String(row.proof))
      : undefined;
    if (
      request.version !== version ||
      request.id !== row.id ||
      request.pdfHash !== digest(pdf) ||
      !!proof !== !!row.signed_at ||
      (row.signed_at &&
        (!proof ||
          proof.receivedAt !== row.signed_at ||
          row.refused_at ||
          !verifySignature(
            pdf,
            proof,
            signedPayload(request, String(row.signer)),
          )))
    )
      throw new PublicError(
        "Les fichiers de cette demande ne concordent plus.",
        409,
      );
    return { pdf, proof, request, row };
  }
  function permitted(token: string, version: string) {
    const { link, publication } = p.grant(token);
    if (
      !publication.documents.some((v) => v.id === version && v.final) ||
      !p.ready(link.matterId, version) ||
      !p.versionRow(link.matterId, version)
    )
      throw unavailable();
    return link;
  }
  function respond(token: string, version: string, input: unknown) {
    return p.atomic(() => {
      const link = permitted(token, version);
      const { request, pdf, row } = entry(link.id, version);
      if (row.signed_at || row.refused_at) throw changed();
      const refusal = z
        .strictObject({ request: z.uuid(), refuse: z.literal(true) })
        .safeParse(input);
      if (refusal.success) {
        if (refusal.data.request !== request.id) throw changed();
        db.prepare("UPDATE portal_signatures SET refused_at=? WHERE id=?").run(
          now(),
          request.id,
        );
        p.event(link.id, "refused", "", version);
        return;
      }
      const {
        request: id,
        signer,
        publicKey,
        signature,
      } = approval.parse(input);
      if (id !== request.id || !row.downloaded) throw changed();
      const payload = signedPayload(request, signer);
      const proof = { payload, publicKey, signature, receivedAt: now() };
      if (!verifySignature(pdf, proof, payload))
        throw new PublicError(
          "Signature invalide. Téléchargez à nouveau le PDF.",
          400,
        );
      db.prepare(
        "UPDATE portal_signatures SET signed_at=?,signer=?,proof=? WHERE id=?",
      ).run(proof.receivedAt, signer, JSON.stringify(proof), id);
      p.event(link.id, "signed", signer, version);
    });
  }
  async function publicFile(token: string, version: string, kind: string) {
    const link = permitted(token, version);
    p.limitDownloads(link.id);
    const { request, pdf, proof, row } = entry(link.id, version);
    if (row.refused_at) throw unavailable();
    if (kind === "proof" && proof) {
      p.event(link.id, "download", "Preuve de signature", version);
      return Buffer.from(JSON.stringify(proof, null, 2));
    }
    if (kind !== "pdf") throw unavailable();
    await screenDocument(pdf, undefined, link.workspaceId);
    permitted(token, version);
    if (
      !db
        .prepare(
          "UPDATE portal_signatures SET downloaded=1 WHERE id=? AND refused_at IS NULL",
        )
        .run(request.id).changes
    )
      throw unavailable();
    p.limitDownloads(link.id);
    p.event(link.id, "download", proof ? "PDF signé" : "PDF à signer", version);
    return pdf;
  }
  async function cabinetFile(
    mid: string,
    link: string,
    version: string,
    kind: string,
  ) {
    const { sourceHash } = cabinet(mid, link, version);
    const { request, pdf, proof } = entry(link, version);
    if (request.sourceHash !== sourceHash) throw changed();
    if (kind === "pdf") await screenDocument(pdf);
    cabinet(mid, link, version);
    requireMatterExport(mid, version);
    if (kind === "pdf") return pdf;
    if (kind === "proof" && proof)
      return Buffer.from(JSON.stringify(proof, null, 2));
    throw unavailable();
  }
  async function track(mid: string, link: string, version: string) {
    const { sourceHash } = cabinet(mid, link, version, true);
    const { request, proof, pdf } = entry(link, version);
    if (!proof || request.sourceHash !== sourceHash) throw changed();
    requireMatterExport(mid, version);
    const user = db
      .prepare("SELECT name FROM users WHERE id=?")
      .get(currentAccess().userId);
    return saveSignedContract(
      mid,
      request.id,
      0,
      {
        title: request.title,
        clause: "",
        page: 1,
        renewalOn: "",
        noticeBy: "",
        decision: "pending",
        notifiedOn: "",
        owner: String(user?.name || "Cabinet").slice(0, 160),
      },
      { name: "contrat-v" + request.number + ".pdf", bytes: pdf },
    );
  }
  const route = "/:id/client/portal/:link/signatures/:version";
  p.clientPortalApi.get(`${route}/preview`, async (req, res) => {
    const { id, link, version } = req.params;
    const { pdf } = await prepare(id, link, version);
    res.attachment("a-verifier.pdf").send(pdf);
  });
  p.clientPortalApi.post(route, async (req, res) => {
    const { id, link, version } = req.params;
    await prepare(id, link, version, req.body ?? {});
    res.json({ ok: true });
  });
  p.clientPortalApi.get(`${route}/:kind`, async (req, res) => {
    const { id, link, version, kind } = req.params;
    const bytes = await cabinetFile(id, link, version, kind);
    res
      .attachment(kind === "proof" ? "preuve.json" : "document.pdf")
      .send(bytes);
  });
  p.clientPortalApi.post(`${route}/track`, async (req, res) => {
    const { id, link, version } = req.params;
    res.json(await track(id, link, version));
  });
  p.publicClientPortalApi.get(
    "/signatures/:version/:kind",
    async (req, res) => {
      const { version, kind } = req.params;
      const bytes = await publicFile(
        p.bearer(req.get("authorization")),
        version,
        kind,
      );
      res
        .attachment(kind === "proof" ? "preuve.json" : "document.pdf")
        .send(bytes);
    },
  );
  p.publicClientPortalApi.post("/signatures/:version", (req, res) => {
    const token = p.bearer(req.get("authorization"));
    respond(token, req.params.version, req.body);
    res.json(p.publicPortal(token, false));
  });
  return { states, prepare, respond, publicFile, cabinetFile, track };
}
