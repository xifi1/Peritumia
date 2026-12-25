import { PublicError } from "./public-error";
import { createHash, randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { Piece } from "../src/types";
import type {
  InpiDocument,
  InpiEnvironment,
  InpiImportResult,
  InpiDocumentsResult,
  InpiImportedPiece,
} from "../shared/inpi";
import { currentAccess, requireAdmin } from "./access";
import {
  admitDocumentUpload,
  documentRequestSignal,
  uploadAdmission,
} from "./document-upload";
import { extractDocument, pdfPageCount } from "./documents";
import { scannerRefusalMessage, screenDocument } from "./document-security";
import { pdfPageLimit, pdfPageLimitMessage } from "./document-zip";
import { inpiPieces, recordInpiSource } from "./inpi-pieces";
import {
  configureInpi,
  inpiEnvironment,
  inpiId,
  inpiSiren,
  inpiSource,
  inpiStatus,
  removeInpi,
} from "./inpi-source";
import { requireMatterCompany } from "./matter-companies";
import { attachOriginal } from "./matter-delivery";
import { auditMatter, mayExport, requireMatterExport } from "./matter-policy";
import { db, get, saveImportedPiece } from "./store";

const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const hash = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const listing = z.strictObject({
  consent: z.literal(true),
  environment: inpiEnvironment,
});
const selection = listing.extend({
  kind: z.enum(["act", "accounts"]),
  id: inpiId,
});

function linked(req: Request, write = false) {
  const matterId = z.uuid().parse(req.params.matterId);
  const siren = inpiSiren.parse(req.params.siren);
  const { id } = requireMatterCompany(matterId, siren, write);
  function authorize() {
    if (requireMatterCompany(matterId, siren, write).id !== id)
      throw fail(
        "Le rattachement de l’entreprise a changé. Actualisez le dossier.",
        409,
      );
  }
  return { matterId, siren, authorize };
}

function pdfResponse(res: Response, bytes: Buffer) {
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": 'inline; filename="document-inpi.pdf"',
    "Content-Security-Policy": "sandbox; default-src 'none'",
    "X-Content-Type-Options": "nosniff",
  });
  res.send(bytes);
}
function filename(source: InpiDocument, environment: InpiEnvironment) {
  return (
    [
      environment === "sandbox" ? "INPI-ESSAI" : "INPI",
      source.siren,
      source.kind === "act" ? "acte" : "comptes",
      source.date,
      source.id,
    ]
      .filter(Boolean)
      .join("-") + ".pdf"
  );
}
async function inspectPdf<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PublicError) {
      // Both parser transports retain only the public status and message.
      // An isolated parser may also return 422 for an unreadable PDF.
      const { status, message } = error;
      if (
        status === 503 ||
        (status === 422 && message === scannerRefusalMessage)
      )
        throw error;
      if (status === 400 && message === pdfPageLimitMessage)
        throw fail(
          `Ce PDF INPI dépasse la limite de ${pdfPageLimit} pages. Aucun fichier n’a été importé.`,
          422,
        );
      if (status === 408 || status === 429)
        throw fail(
          "Le traitement local du PDF est interrompu ou saturé. Réessayez.",
          status,
        );
      if (status === 413)
        throw fail("Le PDF dépasse les capacités du traitement local.", 413);
    }
    throw fail(
      "PDF INPI illisible ou chiffré. Aucun fichier n’a été importé.",
      422,
    );
  }
}

function storePiece(
  candidate: Piece,
  bytes: Buffer,
  source: InpiDocument,
  environment: InpiEnvironment,
  check: () => void,
): InpiImportResult {
  db.exec("SAVEPOINT import_inpi");
  try {
    check();
    // Recheck duplicates inside the transaction, including concurrent imports
    // and ordinary uploads. An opposing party's numbering stays independent.
    const row = db
      .prepare(
        "SELECT id FROM records WHERE kind='pieces' AND workspace_id=? AND json_extract(data,'$.matterId')=? AND json_extract(data,'$.contentHash')=? AND json_extract(data,'$.opponentNumber') IS NULL LIMIT 1",
      )
      .get(
        currentAccess(true).workspaceId,
        candidate.matterId,
        candidate.contentHash!,
      );
    const previous = row ? get<Piece>("pieces", String(row.id)) : undefined;
    const piece = previous ?? saveImportedPiece(candidate);
    attachOriginal(candidate.matterId, piece.id, bytes);
    recordInpiSource(piece, source, environment);
    auditMatter(
      candidate.matterId,
      (environment === "sandbox" ? "INPI · essai · " : "INPI · ") +
        (previous
          ? "original rattaché à la pièce n° "
          : "import de la pièce n° ") +
        piece.number,
    );
    db.exec("RELEASE import_inpi");
    return { piece, duplicate: !!previous };
  } catch (error) {
    db.exec("ROLLBACK TO import_inpi; RELEASE import_inpi");
    throw error;
  }
}

const settings = Router();
const documents = Router({ mergeParams: true });
for (const router of [settings, documents])
  router.use((_req, res, next) => {
    currentAccess();
    res.set("Cache-Control", "private, no-store");
    next();
  });
settings.get("/status", (_req, res) => res.json(inpiStatus()));
settings.post("/settings", (req, res) => res.json(configureInpi(req.body)));
settings.delete("/settings", (_req, res) => res.json(removeInpi()));
settings.post("/test", async (_req, res) => {
  const client = inpiSource(undefined, requireAdmin);
  const result = await client.test();
  client.check();
  res.json(result);
});
documents.get("/pieces", (req, res) => {
  const { matterId, siren } = linked(req);
  res.json(inpiPieces(matterId, siren));
});
documents.get("/pieces/:pieceId", async (req, res) => {
  const { matterId, siren, authorize } = linked(req);
  const pieceId = z.uuid().parse(req.params.pieceId);
  if (!inpiPieces(matterId, siren).some((source) => source.pieceId === pieceId))
    throw fail("Cette pièce INPI est introuvable.", 404);
  if (!mayExport(matterId))
    throw fail(
      "Seul le responsable des exports peut consulter le PDF dans ce dossier.",
      403,
    );
  const piece = get<Piece>("pieces", pieceId);
  const stored = db
    .prepare("SELECT bytes FROM piece_originals WHERE piece_id=?")
    .get(pieceId);
  if (!stored || !piece || piece.matterId !== matterId)
    throw fail("Original INPI indisponible.", 404);
  const bytes = Buffer.from(stored.bytes as Uint8Array);
  if (piece.contentHash !== hash(bytes))
    throw fail("L’empreinte de l’original a changé.", 409);
  await screenDocument(bytes);
  authorize();
  if (!get<Piece>("pieces", pieceId))
    throw fail("Original INPI indisponible.", 404);
  requireMatterExport(matterId);
  pdfResponse(res, bytes);
});
documents.post(
  "/documents",
  uploadAdmission(4, 60_000, 2048),
  async (req, res) => {
    const { matterId, siren, authorize } = linked(req);
    const { environment } = listing.parse(req.body);
    const client = inpiSource(
      environment,
      authorize,
      documentRequestSignal(res),
    );
    const entries = await client.documents(siren);
    client.check();
    const known = new Map<string, InpiImportedPiece>();
    for (const piece of inpiPieces(matterId, siren)) {
      if (piece.environment !== environment) continue;
      const key = piece.kind + "/" + piece.id;
      if (!known.has(key)) known.set(key, piece);
    }
    const result: InpiDocumentsResult = {
      environment,
      documents: entries.map((doc) => {
        const stored = known.get(doc.kind + "/" + doc.id);
        if (!stored) return doc;
        // A provider can update a PDF in place. Offer the current edition without
        // hiding or replacing the bytes of a previously retained original.
        if (
          doc.updatedAt &&
          Date.parse(doc.updatedAt) >
            Date.parse(stored.updatedAt ?? stored.importedAt)
        )
          return doc;
        if (doc.date && stored.date && doc.date !== stored.date) return doc;
        return { ...doc, pieceId: stored.pieceId };
      }),
    };
    res.json(result);
  },
);
documents.post("/preview", admitDocumentUpload, async (req, res) => {
  const { matterId, siren, authorize } = linked(req);
  const { environment, id, kind } = selection.parse(req.body);
  const signal = documentRequestSignal(res);
  const client = inpiSource(
    environment,
    () => {
      authorize();
      if (!mayExport(matterId))
        throw fail(
          "Seul le responsable des exports peut consulter le PDF dans ce dossier.",
          403,
        );
    },
    signal,
  );
  const { bytes } = await client.file(siren, kind, id);
  client.check();
  await inspectPdf(() => pdfPageCount(bytes, signal));
  client.check();
  requireMatterExport(matterId);
  pdfResponse(res, bytes);
});
documents.post("/import", admitDocumentUpload, async (req, res) => {
  const { matterId, siren, authorize } = linked(req, true);
  const { environment, id, kind } = selection.parse(req.body);
  const signal = documentRequestSignal(res);
  const client = inpiSource(environment, authorize, signal);
  const { bytes, source } = await client.file(siren, kind, id);
  client.check();
  const name = filename(source, environment);
  const pages = await inspectPdf(() =>
    extractDocument(bytes, name, [], signal),
  );
  const piece: Piece = {
    id: randomUUID(),
    matterId,
    name,
    pages,
    date: source.date,
    createdAt: new Date().toISOString(),
    size: bytes.length,
    contentHash: hash(bytes),
    label:
      (environment === "sandbox" ? "INPI · essai · " : "INPI · ") +
      source.title,
  };
  res.json(storePiece(piece, bytes, source, environment, client.check));
});

export const inpiApi = Router();
inpiApi.use("/inpi", settings);
inpiApi.use("/matters/:matterId/companies/:siren/inpi", documents);
