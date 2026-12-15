import "./signed-contract-schema";
import {
  contractObligations,
  requireContractExport,
  contractObligationsApi,
} from "./contract-obligations";
import { PublicError } from "./public-error";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { createHash } from "node:crypto";
import { db, get } from "./store";
import { currentAccess } from "./access";
import { pdfPageCount } from "./documents";
import { screenDocument } from "./document-security";
import { documentRequestSignal, uploadAdmission } from "./document-upload";
import { safeFilePart } from "../shared/matter-delivery";
import { contractToday, type SignedContract } from "../shared/signed-contracts";
import type { Matter } from "../src/types";

const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const text = (limit: number) => z.string().trim().min(1).max(limit);
const contractSchema = z
  .object({
    title: text(240),
    clause: z.string().trim().max(4000),
    page: z.number().int().min(1).max(99999),
    renewalOn: z.union([z.literal(""), z.iso.date()]),
    noticeBy: z.union([z.literal(""), z.iso.date()]),
    owner: text(160),
    decision: z.enum(["pending", "renew", "terminate"]),
    notifiedOn: z.union([z.literal(""), z.iso.date()]),
  })
  .refine(
    (v) =>
      (v.noticeBy && v.renewalOn && v.clause) ||
      (!v.noticeBy &&
        !v.renewalOn &&
        !v.clause &&
        v.decision === "pending" &&
        !v.notifiedOn),
    "Renseignez la clause et les deux dates ou désactivez le suivi de reconduction.",
  )
  .refine(
    (value) => value.noticeBy <= value.renewalOn,
    "Le préavis doit précéder ou coïncider avec la reconduction.",
  )
  .refine(
    (value) => !value.notifiedOn || value.decision !== "pending",
    "Précisez la décision notifiée.",
  );

function checkMatter(id: string, write = false) {
  currentAccess(write);
  const matter = get<Matter>("matters", z.uuid().parse(id));
  if (!matter) throw fail("Dossier introuvable.", 404);
  if (write && matter.closedAt)
    throw fail("Rouvrez le dossier pour modifier le suivi.", 409);
}

const fields = "id,matter_id,revision,terms,signed_name,proof_name";
function fromRow(row: Record<string, unknown>): SignedContract {
  return {
    ...JSON.parse(String(row.terms)),
    id: row.id,
    matterId: row.matter_id,
    revision: row.revision,
    signedName: row.signed_name,
    proofName: row.proof_name,
  };
}
export function contractPortfolio(matterId?: string): SignedContract[] {
  const access = currentAccess();
  if (matterId) checkMatter(matterId);
  return db
    .prepare(
      `SELECT signed_contracts.id,matter_id,revision,terms,signed_name,proof_name FROM signed_contracts JOIN records m ON m.id=matter_id
    WHERE m.workspace_id=? AND m.kind='matters' AND (m.owner_id=? OR json_extract(m.data,'$.visibility')='team')
    AND (?='' OR matter_id=?) ORDER BY json_extract(terms,'$.noticeBy'),json_extract(terms,'$.title'),signed_contracts.id`,
    )
    .all(access.workspaceId, access.userId, matterId || "", matterId || "")
    .filter((r) => get("matters", String(r.matter_id)))
    .map(fromRow);
}

export type ContractFile = { name: string; bytes: Buffer };
const fileLimit = 20 * 1024 * 1024;
function checkedFile(file: ContractFile | undefined) {
  if (!file) return;
  if (
    file.bytes.length > fileLimit ||
    !file.bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))
  )
    throw fail("Choisissez un document PDF de 20 Mo au maximum.");
  return {
    name: safeFilePart(file.name).slice(0, 220) || "Document.pdf",
    bytes: file.bytes,
  };
}

export async function saveSignedContract(
  matterId: string,
  id: string,
  expected: number,
  input: unknown,
  original?: ContractFile,
  evidence?: ContractFile,
  signal?: AbortSignal,
): Promise<SignedContract> {
  checkMatter(matterId, true);
  z.uuid().parse(id);
  z.number().int().nonnegative().parse(expected);
  const terms = contractSchema.parse(input);
  if (terms.notifiedOn > contractToday())
    throw fail("La date de notification ne peut pas être future.");
  const signed = checkedFile(original),
    proof = checkedFile(evidence);
  const signedPages = signed
    ? await pdfPageCount(signed.bytes, signal)
    : undefined;
  if (proof) await pdfPageCount(proof.bytes, signal);
  checkMatter(matterId, true);
  const hash = createHash("sha256").update(
    JSON.stringify([expected, terms, signed?.name, proof?.name]),
  );
  for (const file of [signed, proof])
    if (file) hash.update(createHash("sha256").update(file.bytes).digest());
  const request = hash.digest("hex");
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db
      .prepare(
        `SELECT ${fields},signed_pages,last_request FROM signed_contracts WHERE matter_id=? AND id=?`,
      )
      .get(matterId, id);
    if (row?.last_request !== request) {
      if ((row?.revision ?? 0) !== expected)
        throw fail("Ce contrat a changé. Rechargez sa fiche.", 409);
      if (!row && !signed)
        throw fail("Joignez le contrat signé au format PDF.");
      if (terms.page > Number(signedPages ?? row?.signed_pages))
        throw fail(
          "La page de la clause dépasse le nombre de pages du contrat signé.",
        );
      if (row && signed)
        throw fail(
          "Le contrat signé est déjà conservé. Créez une fiche pour un nouvel acte.",
        );
      if (Boolean(terms.notifiedOn) !== Boolean(proof || row?.proof_name))
        throw fail(
          "Renseignez la date de notification et joignez son justificatif PDF.",
        );
      if (row) {
        const previous = fromRow(row);
        if (
          previous.notifiedOn &&
          (proof ||
            previous.clause !== terms.clause ||
            previous.page !== terms.page ||
            previous.noticeBy !== terms.noticeBy ||
            previous.renewalOn !== terms.renewalOn ||
            previous.decision !== terms.decision ||
            previous.notifiedOn !== terms.notifiedOn)
        )
          throw fail(
            "La notification et son justificatif ont déjà été enregistrés.",
            409,
          );
        db.prepare(
          `UPDATE signed_contracts SET terms=?,revision=revision+1,last_request=?,
          proof_name=COALESCE(?,proof_name), proof_bytes=COALESCE(?,proof_bytes) WHERE matter_id=? AND id=?`,
        ).run(
          JSON.stringify(terms),
          request,
          proof?.name ?? null,
          proof?.bytes ?? null,
          matterId,
          id,
        );
      } else {
        db.prepare(
          `INSERT INTO signed_contracts(matter_id,id,revision,terms,signed_name,signed_bytes,signed_pages,proof_name,proof_bytes,last_request)
          VALUES(?,?,1,?,?,?,?,?,?,?)`,
        ).run(
          matterId,
          id,
          JSON.stringify(terms),
          signed!.name,
          signed!.bytes,
          signedPages!,
          proof?.name || "",
          proof?.bytes ?? null,
          request,
        );
      }
    }
    const result = fromRow(
      db
        .prepare(
          `SELECT ${fields} FROM signed_contracts WHERE matter_id=? AND id=?`,
        )
        .get(matterId, id)!,
    );
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function contractFile(
  matterId: string,
  id: string,
  kind: "signed" | "proof",
) {
  checkMatter(matterId);
  z.uuid().parse(id);
  const row = db
    .prepare(
      `SELECT ${kind}_name AS name,${kind}_bytes AS bytes FROM signed_contracts WHERE matter_id=? AND id=?`,
    )
    .get(matterId, id);
  if (!row?.bytes) throw fail("Fichier indisponible.", 404);
  return {
    name: String(row.name),
    bytes: Buffer.from(row.bytes as Uint8Array),
  };
}

const receive = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: fileLimit,
    files: 2,
    fields: 2,
    parts: 5,
    fieldSize: 24576,
  },
}).fields([
  { name: "signed", maxCount: 1 },
  { name: "proof", maxCount: 1 },
]);
export const signedContractsApi = Router();
signedContractsApi.use(
  "/matters/:mid/signed-contracts/:id/tracking",
  contractObligationsApi,
);
signedContractsApi.get("/contract-obligations/reminders", (req, res) => {
  const today =
    req.query.today === undefined
      ? contractToday()
      : z.iso.date().parse(req.query.today);
  const { userId } = currentAccess();
  res.json(
    contractObligations().filter(
      (o) =>
        o.status === "active" &&
        o.assigneeId === userId &&
        o.remindOn &&
        o.remindOn <= today,
    ),
  );
});
signedContractsApi.get("/signed-contracts", (_req, res) =>
  res.json(contractPortfolio()),
);
signedContractsApi.get("/matters/:mid/signed-contracts", (req, res) =>
  res.json(contractPortfolio(req.params.mid)),
);
signedContractsApi.get(
  "/matters/:mid/signed-contracts/:id/:file",
  async (req, res) => {
    const asset = contractFile(
      req.params.mid,
      req.params.id,
      z.enum(["signed", "proof"]).parse(req.params.file),
    );
    await screenDocument(asset.bytes);
    checkMatter(req.params.mid);
    requireContractExport(req.params.mid, req.params.id, req.params.file);
    res.attachment(asset.name).type("application/pdf").send(asset.bytes);
  },
);
signedContractsApi.post(
  "/matters/:mid/signed-contracts/:id",
  (req, _res, next) => {
    checkMatter(String(req.params.mid), true);
    next();
  },
  uploadAdmission(2, 180_000, 41 * 1024 * 1024),
  receive,
  async (req, res) => {
    const files = req.files as
      Record<string, Express.Multer.File[]> | undefined;
    function asset(name: string) {
      const file = files?.[name]?.[0];
      if (!file) return;
      const decoded = Buffer.from(file.originalname, "latin1").toString("utf8");
      return {
        name: decoded.includes("�") ? file.originalname : decoded,
        bytes: file.buffer,
      };
    }
    let input: unknown;
    try {
      input = JSON.parse(req.body.terms);
    } catch {
      throw fail("Fiche de contrat invalide.");
    }
    res.json(
      await saveSignedContract(
        String(req.params.mid),
        String(req.params.id),
        z.coerce.number().int().nonnegative().parse(req.body.revision),
        input,
        asset("signed"),
        asset("proof"),
        documentRequestSignal(res),
      ),
    );
  },
);
