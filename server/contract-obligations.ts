import "./signed-contract-schema";
import { createHash } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { currentAccess } from "./access";
import { db, get, canReadDraftVersion } from "./store";
import { deadlineMembers } from "./deadlines";
import { extractDocument, pdfPageCount, previewPdfPage } from "./documents";
import { screenDocument } from "./document-security";
import { documentRequestSignal, uploadAdmission } from "./document-upload";
import { requireMatterExport } from "./matter-policy";
import { PublicError } from "./public-error";
import { safeFilePart } from "../shared/matter-delivery";
import { contractToday } from "../shared/signed-contracts";
import { reminderDate } from "../shared/deadlines";
import type {
  ContractDocument,
  ContractObligation,
  ContractPage,
  ContractPerformance,
  ContractTracking,
} from "../shared/contract-obligations";
import type { Matter } from "../src/types";

const fail = (message: string, status = 400) =>
  new PublicError(message, status);
// A signed PDF attached from a portal keeps its original export controls
// across both download routes, including after a change of policy.
export function requireContractExport(mid: string, id: string, source: string) {
  if (
    source !== "signed" ||
    !db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE name='portal_signatures' AND type='table'",
      )
      .get()
  )
    return requireMatterExport(mid);
  const archived = db
    .prepare(
      `SELECT s.version_id, json_extract(v.data,'$.draftId') draft, s.pdf=c.signed_bytes matches
    FROM portal_signatures s JOIN client_deposit_links l ON l.id=s.link_id
    JOIN signed_contracts c ON c.matter_id=l.matter_id AND c.id=s.id
    LEFT JOIN records v ON v.id=s.version_id AND v.kind='draftVersions'
    WHERE l.matter_id=? AND s.id=? AND s.signed_at IS NOT NULL`,
    )
    .get(mid, id);
  if (!archived) return requireMatterExport(mid);
  const version = String(archived.version_id);
  currentAccess(true);
  if (
    !archived.matches ||
    !archived.draft ||
    !canReadDraftVersion(String(archived.draft), version) ||
    db
      .prepare(
        "SELECT 1 FROM version_approvals WHERE versionId=? AND state IN ('pending','corrections')",
      )
      .get(version)
  )
    throw fail(
      "Vérifiez la version signée et ses visas dans l’espace client.",
      403,
    );
  requireMatterExport(mid, version);
}
const docId = z.union([z.literal("signed"), z.uuid()]);
const date = z.iso.date().refine((value) => value >= "1000-01-01");
const text = (limit: number) => z.string().trim().min(1).max(limit);
const signature = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
function transaction<T>(work: () => T) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
function requireMatter(mid: string, write = false) {
  currentAccess(write);
  const matter = get<Matter>("matters", z.uuid().parse(mid));
  if (!matter) throw fail("Dossier introuvable.", 404);
  if (write && matter.closedAt)
    throw fail("Rouvrez le dossier pour modifier le suivi.", 409);
  return matter;
}
function requireContract(mid: string, cid: string, write = false) {
  requireMatter(mid, write);
  const row = db
    .prepare(
      "SELECT signed_name AS name,signed_pages AS pages FROM signed_contracts WHERE matter_id=? AND id=?",
    )
    .get(mid, z.uuid().parse(cid));
  if (!row) throw fail("Contrat introuvable dans ce dossier.", 404);
  return {
    id: "signed",
    name: String(row.name),
    pages: Number(row.pages),
    date: null,
  };
}
function findDocument(mid: string, cid: string, documentId: string) {
  requireContract(mid, cid);
  const row =
    docId.parse(documentId) === "signed"
      ? db
          .prepare(
            "SELECT signed_name name,signed_bytes bytes FROM signed_contracts WHERE matter_id=? AND id=?",
          )
          .get(mid, cid)
      : db
          .prepare(
            "SELECT name,bytes FROM contract_amendments WHERE matter_id=? AND contract_id=? AND id=?",
          )
          .get(mid, cid, documentId);
  if (!row) throw fail("Acte introuvable.", 404);
  return {
    name: String(row.name),
    bytes: Buffer.from(row.bytes as Uint8Array),
  };
}
function cachedPages(
  mid: string,
  cid: string,
  id: string,
): ContractPage[] | undefined {
  const row = db
    .prepare(
      "SELECT pages FROM contract_page_text WHERE matter_id=? AND contract_id=? AND document_id=?",
    )
    .get(mid, cid, id);
  if (row) return JSON.parse(String(row.pages));
}
export async function contractPages(
  mid: string,
  cid: string,
  id: string,
  signal?: AbortSignal,
): Promise<ContractPage[]> {
  requireContract(mid, cid);
  docId.parse(id);
  const previous = cachedPages(mid, cid, id);
  if (previous) return previous;
  const file = findDocument(mid, cid, id);
  const pages = await extractDocument(file.bytes, "source.pdf", [], signal);
  requireContract(mid, cid);
  db.prepare("INSERT OR IGNORE INTO contract_page_text VALUES(?,?,?,?)").run(
    mid,
    cid,
    id,
    JSON.stringify(pages),
  );
  return cachedPages(mid, cid, id)!;
}

const obligationSelect = `SELECT o.*,json_extract(c.terms,'$.title') AS contract_title
  FROM contract_obligations o JOIN signed_contracts c ON c.matter_id=o.matter_id AND c.id=o.contract_id`;
function obligation(row: Record<string, unknown>): ContractObligation {
  const terms = JSON.parse(String(row.terms));
  return {
    ...terms,
    source: JSON.parse(String(row.source)),
    id: String(row.id),
    contractId: String(row.contract_id),
    matterId: String(row.matter_id),
    contractTitle: String(row.contract_title),
    revision: Number(row.revision),
    status: row.status as ContractObligation["status"],
    supersedes: row.supersedes as string | null,
  };
}
export function contractObligations(matterId?: string): ContractObligation[] {
  const access = currentAccess();
  if (matterId) requireMatter(matterId);
  const rows = db
    .prepare(
      obligationSelect +
        ` JOIN records m ON m.id=o.matter_id AND m.kind='matters'
    WHERE m.workspace_id=? AND (?='' OR o.matter_id=?) ORDER BY json_extract(o.terms,'$.dueDate') NULLS LAST, o.id`,
    )
    .all(access.workspaceId, matterId ?? "", matterId ?? "");
  const visible = new Map<string, boolean>();
  return rows
    .filter((row) => {
      const id = String(row.matter_id);
      if (!visible.has(id))
        visible.set(id, Boolean(get<Matter>("matters", id)));
      return visible.get(id);
    })
    .map(obligation);
}
function storedObligation(mid: string, cid: string, id: string) {
  const row = db
    .prepare(
      obligationSelect + " WHERE o.matter_id=? AND o.contract_id=? AND o.id=?",
    )
    .get(mid, cid, id);
  return row
    ? { value: obligation(row), last: String(row.last_request) }
    : undefined;
}
export function contractTracking(mid: string, cid: string): ContractTracking {
  const original = requireContract(mid, cid);
  const documents = db
    .prepare(
      "SELECT id,name,signed_on AS date,pages FROM contract_amendments WHERE matter_id=? AND contract_id=? ORDER BY signed_on,id",
    )
    .all(mid, cid) as ContractDocument[];
  const performances = db
    .prepare(
      "SELECT id,obligation_id,terms,proof_name FROM contract_performances WHERE matter_id=? AND contract_id=? ORDER BY json_extract(terms,'$.date'),rowid",
    )
    .all(mid, cid)
    .map(
      (row) =>
        ({
          ...JSON.parse(String(row.terms)),
          id: row.id,
          obligationId: row.obligation_id,
          proofName: row.proof_name,
        }) as ContractPerformance,
    );
  return {
    documents: [original, ...documents],
    interpretations: db
      .prepare(
        `SELECT decision FROM contract_interpretations
        WHERE matter_id=? AND contract_id=? ORDER BY revision DESC`,
      )
      .all(mid, cid)
      .map((row) => JSON.parse(String(row.decision))),
    obligations: db
      .prepare(
        obligationSelect +
          " WHERE o.matter_id=? AND o.contract_id=? ORDER BY json_extract(o.terms,'$.dueDate') NULLS LAST,o.id",
      )
      .all(mid, cid)
      .map(obligation),
    performances,
    ...deadlineMembers(mid),
  };
}

const input = z.object({
  id: z.uuid(),
  expected: z.int().nonnegative(),
  confirmed: z.literal(true),
  kind: z.enum(["obligation", "deliverable", "deadline"]),
  title: text(240),
  assigneeId: z.uuid(),
  dueDate: date.nullable(),
  reminderDays: z.int().min(0).max(365).nullable(),
  source: z.object({
    documentId: docId,
    page: z.int().positive(),
    offset: z.int().nonnegative(),
    quote: z.string().min(1).max(4000),
  }),
  replaces: z
    .object({ id: z.uuid(), revision: z.int().positive() })
    .nullable()
    .default(null),
});
const interpretation = z.strictObject({
  criterion: z.union([
    z.uuid(),
    z.enum([
      "duration",
      "notice",
      "liability",
      "amount",
      "renewal",
      "termination",
      "confidentiality",
      "assignment",
    ]),
  ]),
  documents: z.array(docId).min(1),
  expected: z.int().nonnegative(),
  source: input.shape.source.nullable(),
});
export function chooseContractPassage(mid: string, cid: string, body: unknown) {
  const { criterion, documents, expected, source } = interpretation.parse(body);
  return transaction(() => {
    requireContract(mid, cid, true);
    const tracking = contractTracking(mid, cid);
    const previous = tracking.interpretations?.find(
      (i) => i.criterion === criterion,
    );
    if (
      (previous?.revision ?? 0) !== expected ||
      signature(documents) !== signature(tracking.documents.map((d) => d.id))
    )
      throw fail(
        "Les actes ou la sélection ont changé. Relancez l’analyse.",
        409,
      );
    if (source) {
      const { documentId, page, offset, quote } = source;
      const current = cachedPages(mid, cid, documentId)?.find(
        (p) => p.number === page,
      );
      if (
        !documents.includes(documentId) ||
        !quote.trim() ||
        current?.text.slice(offset, offset + quote.length) !== quote ||
        tracking.obligations.some(
          (o) =>
            o.status === "superseded" &&
            signature(o.source) === signature(source),
        )
      )
        throw fail("Sélectionnez un passage actuel des actes du contrat.", 409);
    }
    const author =
      tracking.members.find((m) => m.id === tracking.currentUserId)?.name ??
      "Cabinet";
    const decision = {
      criterion,
      documents,
      source,
      revision: expected + 1,
      author,
      at: new Date().toISOString(),
    };
    db.prepare("INSERT INTO contract_interpretations VALUES(?,?,?,?,?)").run(
      mid,
      cid,
      criterion,
      decision.revision,
      JSON.stringify(decision),
    );
    return decision;
  });
}
export function validateContractObligation(
  mid: string,
  cid: string,
  body: unknown,
) {
  requireContract(mid, cid, true);
  const form = input.parse(body);
  if (form.reminderDays !== null && !form.dueDate)
    throw fail("Précisez une échéance pour programmer le rappel.");
  if (form.kind === "deadline" && !form.dueDate)
    throw fail("Précisez la date de cette échéance.");
  const hash = signature(form);
  return transaction(() => {
    const old = storedObligation(mid, cid, form.id);
    if (old?.last === hash) return old.value;
    if (
      (old?.value.revision ?? 0) !== form.expected ||
      (old && old.value.status !== "active")
    )
      throw fail("Cette obligation a changé. Rechargez le suivi.", 409);
    const source = JSON.stringify(form.source);
    const { documentId, page, offset, quote } = form.source;
    const passage = cachedPages(mid, cid, documentId)?.find(
      (p) => p.number === page,
    );
    if (
      !quote.trim() ||
      passage?.text.slice(offset, offset + quote.length) !== quote
    )
      throw fail("Sélectionnez un passage exact du contrat ou d’un avenant.");
    if (old && (JSON.stringify(old.value.source) !== source || form.replaces))
      throw fail(
        "La source d’une obligation validée est conservée. Utilisez un avenant pour la remplacer.",
      );
    const taken = db
      .prepare(
        "SELECT id FROM contract_obligations WHERE matter_id=? AND contract_id=? AND source=?",
      )
      .get(mid, cid, source);
    if (taken && taken.id !== form.id)
      throw fail("Ce passage fait déjà l’objet d’un suivi.", 409);
    const assignee = deadlineMembers(mid).members.find(
      (m) => m.id === form.assigneeId,
    );
    if (!assignee)
      throw fail("Choisissez un membre habilité à modifier le dossier.");
    if (form.replaces) {
      const previous = storedObligation(mid, cid, form.replaces.id)?.value;
      if (
        !previous ||
        previous.status !== "active" ||
        previous.revision !== form.replaces.revision ||
        previous.source.documentId === documentId ||
        documentId === "signed"
      )
        throw fail(
          "Choisissez une obligation active issue d’un acte antérieur.",
          409,
        );
      const dates = contractTracking(mid, cid).documents;
      const after = dates.find((d) => d.id === documentId)?.date;
      const before = dates.find(
        (d) => d.id === previous.source.documentId,
      )?.date;
      if (!after || (before && after < before))
        throw fail("L’avenant précède la source de l’obligation remplacée.");
      db.prepare(
        "UPDATE contract_obligations SET status='superseded',revision=revision+1,last_request='' WHERE matter_id=? AND contract_id=? AND id=?",
      ).run(mid, cid, previous.id);
    }
    const terms = JSON.stringify({
      title: form.title,
      kind: form.kind,
      assigneeId: assignee.id,
      assigneeName: assignee.name,
      dueDate: form.dueDate,
      reminderDays: form.reminderDays,
      remindOn: form.dueDate
        ? reminderDate(form.dueDate, form.reminderDays)
        : null,
    });
    db.prepare(
      `INSERT INTO contract_obligations VALUES(?,?,?,?,?,?,'active',?,?)
      ON CONFLICT(matter_id,contract_id,id) DO UPDATE SET revision=excluded.revision,terms=excluded.terms,last_request=excluded.last_request`,
    ).run(
      mid,
      cid,
      form.id,
      form.expected + 1,
      terms,
      source,
      form.replaces?.id ?? null,
      hash,
    );
    return storedObligation(mid, cid, form.id)!.value;
  });
}

export type TrackingPdf = { name: string; bytes: Buffer };
const fileLimit = 20 * 1024 * 1024;
async function checkedPdf(file: TrackingPdf, signal?: AbortSignal) {
  if (
    file.bytes.length > fileLimit ||
    !file.bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))
  )
    throw fail("Choisissez un PDF de 20 Mo au maximum.");
  const pages = await pdfPageCount(file.bytes, signal);
  return {
    name: safeFilePart(file.name).slice(0, 220) || "Document.pdf",
    bytes: file.bytes,
    pages,
    hash: createHash("sha256").update(file.bytes).digest("hex"),
  };
}
export async function addContractAmendment(
  mid: string,
  cid: string,
  id: string,
  signedOn: string,
  file: TrackingPdf,
  signal?: AbortSignal,
) {
  requireContract(mid, cid, true);
  z.uuid().parse(id);
  date.parse(signedOn);
  if (signedOn > contractToday())
    throw fail("La date de signature de l’avenant ne peut pas être future.");
  const pdf = await checkedPdf(file, signal);
  requireContract(mid, cid, true);
  return transaction(() => {
    const old = db
      .prepare(
        "SELECT id,hash,name,signed_on FROM contract_amendments WHERE matter_id=? AND contract_id=? AND (id=? OR hash=?)",
      )
      .get(mid, cid, id, pdf.hash);
    if (old) {
      if (
        old.hash !== pdf.hash ||
        old.name !== pdf.name ||
        old.signed_on !== signedOn
      )
        throw fail(
          "Cet avenant existe déjà avec une autre date ou un autre fichier.",
          409,
        );
      return { id: String(old.id) };
    }
    const original = findDocument(mid, cid, "signed");
    if (original.bytes.equals(pdf.bytes))
      throw fail("Ce PDF est déjà le contrat signé.", 409);
    db.prepare("INSERT INTO contract_amendments VALUES(?,?,?,?,?,?,?,?)").run(
      mid,
      cid,
      id,
      pdf.name,
      signedOn,
      pdf.pages,
      pdf.bytes,
      pdf.hash,
    );
    return { id };
  });
}
const performance = z.object({
  id: z.uuid(),
  expected: z.int().positive(),
  date,
  note: text(4000),
  completed: z.boolean(),
});
export async function addContractPerformance(
  mid: string,
  cid: string,
  oid: string,
  input: unknown,
  file?: TrackingPdf,
  signal?: AbortSignal,
) {
  requireContract(mid, cid, true);
  z.uuid().parse(oid);
  const event = performance.parse(input);
  if (event.date > contractToday())
    throw fail("La date d’exécution ne peut pas être future.");
  const pdf = file ? await checkedPdf(file, signal) : undefined;
  requireContract(mid, cid, true);
  const hash = signature([
    oid,
    currentAccess().userId,
    event,
    pdf?.name,
    pdf?.hash,
  ]);
  return transaction(() => {
    const duplicate = db
      .prepare(
        "SELECT signature FROM contract_performances WHERE matter_id=? AND contract_id=? AND id=?",
      )
      .get(mid, cid, event.id);
    if (duplicate) {
      if (duplicate.signature !== hash)
        throw fail("Ce justificatif a déjà été enregistré.", 409);
      return { id: event.id };
    }
    const current = storedObligation(mid, cid, oid)?.value;
    if (!current) throw fail("Obligation introuvable.", 404);
    if (current.revision !== event.expected || current.status !== "active")
      throw fail("L’obligation a changé. Rechargez le suivi.", 409);
    const author = db
      .prepare("SELECT name FROM users WHERE id=?")
      .get(currentAccess().userId)?.name;
    db.prepare("INSERT INTO contract_performances VALUES(?,?,?,?,?,?,?,?)").run(
      mid,
      cid,
      oid,
      event.id,
      JSON.stringify({
        date: event.date,
        note: event.note,
        completed: event.completed,
        author,
      }),
      pdf?.name ?? null,
      pdf?.bytes ?? null,
      hash,
    );
    db.prepare(
      "UPDATE contract_obligations SET revision=revision+1,status=?,last_request='' WHERE matter_id=? AND contract_id=? AND id=?",
    ).run(event.completed ? "completed" : "active", mid, cid, oid);
    return { id: event.id };
  });
}
const receive = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: fileLimit,
    files: 1,
    fields: 1,
    parts: 3,
    fieldSize: 24576,
  },
}).single("file");
const upload = uploadAdmission(2, 180000, fileLimit + 65536);
function meta(value: unknown) {
  if (typeof value !== "string") throw fail("Fiche absente.");
  try {
    return JSON.parse(value);
  } catch {
    throw fail("Fiche invalide.");
  }
}
function incoming(file?: Express.Multer.File) {
  if (!file) return;
  const name = Buffer.from(file.originalname, "latin1").toString("utf8");
  return {
    name: name.includes("�") ? file.originalname : name,
    bytes: file.buffer,
  };
}
export const contractObligationsApi = Router({ mergeParams: true });
const r = contractObligationsApi;
r.use((req, _res, next) => {
  const { mid, id } = req.params as Record<string, string>;
  requireContract(
    String(mid),
    String(id),
    req.method !== "GET" && req.method !== "HEAD",
  );
  next();
});
r.get("/", (req, res) => {
  const { mid, id } = req.params as Record<string, string>;
  res.json(contractTracking(String(mid), String(id)));
});
r.get("/sources/:source/pages", async (req, res) => {
  const { mid, id, source } = req.params as Record<string, string>;
  res.json(await contractPages(mid, id, source, documentRequestSignal(res)));
});
r.get("/sources/:source/preview/:page", async (req, res) => {
  const { mid, id, source, page } = req.params as Record<string, string>;
  const file = findDocument(mid, id, source);
  const result = await previewPdfPage(
    file.bytes,
    z.coerce.number().int().positive().max(150).parse(page),
    false,
    documentRequestSignal(res),
  );
  requireContract(mid, id);
  res.json({ number: result.number, image: result.image });
});
r.get("/sources/:source/file", async (req, res) => {
  const { mid, id, source } = req.params as Record<string, string>;
  const file = findDocument(mid, id, source);
  await screenDocument(file.bytes, documentRequestSignal(res));
  requireContract(mid, id);
  requireContractExport(mid, id, source);
  res.attachment(file.name).type("application/pdf").send(file.bytes);
});
r.get("/proofs/:proof", async (req, res) => {
  const { mid, id, proof } = req.params as Record<string, string>;
  requireMatterExport(mid);
  const row = db
    .prepare(
      "SELECT proof_name,proof_bytes FROM contract_performances WHERE matter_id=? AND contract_id=? AND id=?",
    )
    .get(mid, id, z.uuid().parse(proof));
  if (!row?.proof_bytes) throw fail("Justificatif introuvable.", 404);
  const bytes = Buffer.from(row.proof_bytes as Uint8Array);
  await screenDocument(bytes, documentRequestSignal(res));
  requireContract(mid, id);
  requireMatterExport(mid);
  res.attachment(String(row.proof_name)).type("application/pdf").send(bytes);
});
r.post("/interpretations", (req, res) => {
  const { mid, id } = req.params as Record<string, string>;
  res.json(chooseContractPassage(mid, id, req.body));
});
r.post("/validate", (req, res) => {
  const { mid, id } = req.params as Record<string, string>;
  res.json(validateContractObligation(String(mid), String(id), req.body));
});
r.post("/amendments", upload, receive, async (req, res) => {
  const { mid, id } = req.params as Record<string, string>;
  const body = z.object({ id: z.uuid(), date }).parse(meta(req.body.meta));
  const file = incoming(req.file);
  if (!file) throw fail("Joignez l’avenant signé en PDF.");
  res.json(
    await addContractAmendment(
      String(mid),
      String(id),
      body.id,
      body.date,
      file,
      documentRequestSignal(res),
    ),
  );
});
r.post("/:obligation/performance", upload, receive, async (req, res) => {
  const { mid, id, obligation } = req.params as Record<string, string>;
  res.json(
    await addContractPerformance(
      mid,
      id,
      obligation,
      meta(req.body.meta),
      incoming(req.file),
      documentRequestSignal(res),
    ),
  );
});
