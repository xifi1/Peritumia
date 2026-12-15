import { isInternalDocument } from "./internal-documents";
import { inspectCommunication, requireCleanWord } from "./word-communication";
import { PublicError } from "./public-error";
import { requireMatterExport } from "./matter-policy";
import { Router } from "express";
import multer from "multer";
import { admitDocumentUpload, documentRequestSignal } from "./document-upload";
import { screenDocument } from "./document-security";
import { z } from "zod";
import { areasSchema } from "./pdf-redaction";
import { redactedCopy, redactionPage } from "./documents";
import { createHash } from "node:crypto";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import JSZip from "jszip";
import { currentAccess } from "./access";
import { canReadDraftVersion, db, get, getDraftVersion } from "./store";
import { htmlToWord } from "./office";
import "./exhibit-api";
import "./version-approvals";
import type { Draft, Matter, Piece } from "../src/types";
import {
  safeFilePart,
  communicationLabel,
  communicationName,
  teleName,
  teleIssues,
  type DeliverySource,
  type Handover,
} from "../shared/matter-delivery";

db.exec(`
  CREATE TABLE IF NOT EXISTS piece_originals (
    piece_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
    bytes BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS matter_handovers (
    matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    id TEXT NOT NULL, request_hash TEXT NOT NULL, details TEXT NOT NULL, archive BLOB NOT NULL,
    receipt_bytes BLOB, PRIMARY KEY (matter_id,id)
  );
`);
const MiB = 1024 * 1024;
const batchLimit = 128 * MiB;
const digest = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");
const fail = (message: string, status = 400) =>
  new PublicError(message, status);
const receive = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * MiB, files: 1, fields: 1, fieldSize: 64, parts: 3 },
}).single("file");
const itemSchema = z.object({
  id: z.uuid(),
  revision: z.string().max(200),
  label: z.string().trim().min(1).max(512),
  number: z.number().int().min(1).max(999999),
  redaction: z
    .object({
      areas: areasSchema,
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      recipient: z.string().trim().min(1).max(240),
      kind: z.enum(["client", "successor"]),
    })
    .optional(),
});
const itemsSchema = z
  .array(itemSchema)
  .max(500)
  .refine(
    (items) => new Set(items.map((i) => i.id)).size === items.length,
    "Un fichier est sélectionné plusieurs fois.",
  );
const handoverSchema = z
  .object({
    id: z.uuid(),
    date: z.iso.date(),
    kind: z.enum(["client", "successor"]),
    recipient: z.string().trim().min(1).max(240),
    items: itemsSchema,
    paper: z.array(z.string().trim().min(1).max(400)).max(100),
  })
  .refine(
    (data) => data.items.length > 0 || data.paper.length > 0,
    "Sélectionnez un document ou indiquez un original papier.",
  );

function matter(id: string, write = false) {
  currentAccess(write);
  const record = get<Matter>("matters", z.uuid().parse(id));
  if (!record) throw fail("Dossier introuvable.", 404);
  return record;
}

export function deliverySources(matterId: string): DeliverySource[] {
  matter(matterId);
  const ws = currentAccess().workspaceId;
  // Read only the metadata when opening the selection, including for large originals.
  const pieces = db
    .prepare(
      `SELECT p.id, json_extract(p.data,'$.name') name, json_extract(p.data,'$.label') label,
    json_type(p.data,'$.communicationLabel') label_type,
    json_extract(p.data,'$.communicationLabel') communication_label,
    json_type(p.data,'$.folderImport') imported,
    json_extract(p.data,'$.number') number, json_extract(p.data,'$.opponentNumber') opponent,
    json_extract(p.data,'$.contentHash') hash, json_extract(p.data,'$.size') size,
    CASE WHEN o.piece_id IS NOT NULL THEN 'attached' WHEN b.hash IS NOT NULL THEN 'barreau'
      WHEN json_extract(p.data,'$.contentHash') IS NULL THEN 'legacy' ELSE 'missing' END state
    FROM records p LEFT JOIN piece_originals o ON o.piece_id=p.id
    LEFT JOIN barreau_files b ON b.matter_id=? AND b.hash=json_extract(p.data,'$.contentHash')
    WHERE p.workspace_id=? AND p.kind='pieces' AND json_extract(p.data,'$.matterId')=? ORDER BY number,p.rowid`,
    )
    .all(matterId, ws, matterId);
  const drafts = db
    .prepare(
      `SELECT d.id, json_extract(d.data,'$.title') title, json_extract(d.data,'$.updatedAt') updated,
    (SELECT v.id FROM records v WHERE v.workspace_id=d.workspace_id AND v.kind='draftVersions'
      AND json_extract(v.data,'$.draftId')=d.id ORDER BY v.rowid DESC LIMIT 1) version
    FROM records d WHERE d.workspace_id=? AND d.kind='drafts' AND json_extract(d.data,'$.matterId')=? ORDER BY title`,
    )
    .all(ws, matterId);
  return [
    ...pieces.flatMap((p) => {
      const exportLabel = communicationLabel({
        name: String(p.name),
        number: Number(p.number),
        label: String(p.label || ""),
        folderImport: p.imported,
        communicationLabel: p.label_type
          ? (p.communication_label as string | null)
          : undefined,
      });
      if (!exportLabel) return [];
      return [
        {
          exportLabel,
          exportName: communicationName(exportLabel, String(p.name)),
          id: String(p.id),
          kind: "piece" as const,
          label: String(p.label || p.name),
          name: String(p.name),
          number: Number(p.number),
          ...(p.opponent ? { opponentNumber: Number(p.opponent) } : {}),
          size: Number(p.size),
          state: p.state as DeliverySource["state"],
          revision: digest(
            JSON.stringify([
              p.hash,
              p.number,
              p.opponent,
              p.label,
              p.name,
              exportLabel,
              p.label_type,
            ]),
          ),
        },
      ];
    }),
    ...drafts
      .filter((d) => !isInternalDocument(String(d.id)))
      .map((d) => ({
        id: String(d.id),
        kind: "document" as const,
        label: String(d.title),
        name: (safeFilePart(String(d.title)) || "Document") + ".docx",
        size: 0,
        state: "word" as const,
        revision:
          d.version && canReadDraftVersion(String(d.id), String(d.version))
            ? String(d.version)
            : "legacy-" + d.updated,
      })),
  ];
}

export function attachOriginal(
  matterId: string,
  pieceId: string,
  buffer: Buffer,
) {
  matter(matterId, true);
  const piece = get<Piece>("pieces", z.uuid().parse(pieceId));
  if (!piece || piece.matterId !== matterId)
    throw fail("Pièce introuvable.", 404);
  if (!piece.contentHash)
    throw fail(
      "Cette ancienne pièce ne possède pas d’empreinte. Réimportez le fichier pour identifier son original.",
    );
  if (digest(buffer) !== piece.contentHash)
    throw fail(
      "L’empreinte de ce fichier diffère de celle de la pièce importée.",
      409,
    );
  db.prepare(
    "INSERT OR IGNORE INTO piece_originals(piece_id, bytes) VALUES(?,?)",
  ).run(piece.id, buffer);
}

export async function sourceBytes(
  matterId: string,
  file: DeliverySource,
  signal?: AbortSignal,
) {
  const buffer = await originalBytes(matterId, file);
  await screenDocument(buffer, signal);
  matter(matterId);
  return buffer;
}

async function originalBytes(matterId: string, file: DeliverySource) {
  if (file.kind === "piece") {
    const piece = get<Piece>("pieces", file.id);
    if (!piece || piece.matterId !== matterId)
      throw fail("Pièce introuvable.", 404);
    const row = db
      .prepare(
        `SELECT bytes FROM piece_originals WHERE piece_id=?
      UNION ALL SELECT bytes FROM barreau_files WHERE matter_id=? AND hash=? LIMIT 1`,
      )
      .get(file.id, matterId, piece.contentHash || "");
    if (!row) throw fail(file.label + " · rattachez le fichier original.", 409);
    return Buffer.from(row.bytes as Uint8Array);
  }
  const draft = get<Draft>("drafts", file.id);
  if (!draft || draft.matterId !== matterId)
    throw fail("Document introuvable.", 404);
  const version = getDraftVersion(file.id, file.revision);
  if (version)
    return version.base64
      ? Buffer.from(version.base64, "base64")
      : htmlToWord(version.draft.html);
  if (file.revision !== "legacy-" + draft.updatedAt)
    throw fail("La version du document a changé.", 409);
  const office = get<{ base64: string; matterId?: string }>(
    "office",
    "office:" + file.id,
  );
  return office?.base64 && office.matterId === matterId
    ? Buffer.from(office.base64, "base64")
    : htmlToWord(draft.html);
}

function resolveSources(
  items: z.infer<typeof itemsSchema>,
  sources: DeliverySource[],
) {
  const available = new Map(sources.map((s) => [s.id, s]));
  return items.map((item) => {
    const file = available.get(item.id);
    if (!file || file.revision !== item.revision)
      throw fail(
        "Un document a changé ou a été retiré. Rouvrez la préparation.",
        409,
      );
    if (file.state === "missing" || file.state === "legacy")
      throw fail(file.label + " · original indisponible.", 409);
    return file;
  });
}

function inventoryWord(
  heading: string,
  subtitle: string[],
  files: string[],
  paper: string[],
) {
  const lines = (values: string[]) => values.map((text) => new Paragraph(text));
  return Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph({ heading: HeadingLevel.TITLE, text: heading }),
            ...lines(subtitle),
            ...(files.length
              ? [
                  new Paragraph({
                    heading: HeadingLevel.HEADING_1,
                    text: "Fichiers",
                  }),
                  ...lines(files),
                ]
              : []),
            ...(paper.length
              ? [
                  new Paragraph({
                    heading: HeadingLevel.HEADING_1,
                    text: "Originaux papier remis",
                  }),
                  ...lines(paper),
                ]
              : []),
          ],
        },
      ],
    }),
  );
}

async function makeBatch(
  matterId: string,
  items: z.infer<typeof itemsSchema>,
  filing: boolean,
  details?: Handover,
) {
  const record = matter(matterId, !filing);
  const sources = deliverySources(matterId);
  if (filing) {
    if (!items.length) throw fail("Sélectionnez au moins une pièce.");
    const issues = teleIssues(items, sources);
    if (issues.length) throw fail(issues.join(" "));
  }
  const order = filing ? [...items].sort((a, b) => a.number - b.number) : items;
  const files = resolveSources(order, sources);
  if (files.reduce((sum, f) => sum + f.size, 0) > batchLimit)
    throw fail(
      "Le lot dépasse 128 Mo. Répartissez les fichiers en plusieurs lots.",
    );
  const zip = new JSZip();
  const names: string[] = [];
  let size = 0;
  for (const [index, file] of files.entries()) {
    const item = order[index];
    let buffer = await sourceBytes(matterId, file);
    if (file.kind === "document" || /\.docx$/i.test(file.name))
      requireCleanWord(await inspectCommunication(buffer));
    if (item.redaction) {
      if (
        filing ||
        !details ||
        item.redaction.recipient !== details.recipient ||
        item.redaction.kind !== details.kind
      )
        throw fail("Vérifiez la copie expurgée pour ce destinataire.", 409);
      requireRedactable(file);
      buffer = await redactedCopy(buffer, item.redaction.areas);
      if (digest(buffer) !== item.redaction.sha256)
        throw fail(
          "La copie diffère du PDF relu. Générez-la et vérifiez-la à nouveau.",
          409,
        );
    }
    size += buffer.length;
    if (size > batchLimit)
      throw fail(
        "Le lot dépasse 128 Mo. Répartissez les fichiers en plusieurs lots.",
      );
    const filingLabel =
      item.label === file.name || item.label === file.label
        ? file.exportLabel || item.label
        : item.label;
    const name = filing
      ? teleName(item.number, filingLabel, file.name).name
      : String(index + 1).padStart(3, "0") +
        " " +
        (item.redaction
          ? `Pièce ${file.number} - copie expurgée.pdf`
          : file.exportName ||
            safeFilePart(file.name).slice(-180) ||
            "Document");
    zip.file("Fichiers/" + name, buffer);
    names.push(name);
  }
  const heading = filing ? "Inventaire des pièces" : "Inventaire de remise";
  const subtitle = [record.reference, record.title];
  if (details)
    subtitle.push(
      (details.kind === "client" ? "Client" : "Confrère successeur") +
        " · " +
        details.recipient,
      details.date.split("-").reverse().join("/"),
    );
  zip.file(
    "Inventaire.docx",
    await inventoryWord(heading, subtitle, names, details?.paper || []),
  );
  const bytes = await zip.generateAsync({ type: "nodebuffer" });
  matter(matterId, !filing);
  resolveSources(order, deliverySources(matterId));
  const versions = files
    .filter((f) => f.kind === "document")
    .map((f) => f.revision);
  requireMatterExport(matterId);
  for (const version of versions) {
    if (
      db
        .prepare(
          "SELECT 1 FROM version_approvals WHERE versionId=? AND state IN ('pending','corrections')",
        )
        .get(version)
    )
      throw fail(
        "Une version Word attend un visa ou des corrections. Vérifiez son historique.",
        409,
      );
    requireMatterExport(matterId, version);
  }
  if (details) details.versions = versions;
  return { bytes, names };
}

function existing(matterId: string, id: string) {
  return db
    .prepare(
      "SELECT details,request_hash FROM matter_handovers WHERE matter_id=? AND id=?",
    )
    .get(matterId, id);
}
export function handoverHistory(matterId: string): Handover[] {
  matter(matterId);
  return db
    .prepare(
      "SELECT details FROM matter_handovers WHERE matter_id=? ORDER BY rowid DESC",
    )
    .all(matterId)
    .map((row) => JSON.parse(String(row.details)));
}

export async function saveHandover(
  matterId: string,
  input: unknown,
): Promise<Handover> {
  matter(matterId, true);
  const { id, date, kind, recipient, paper, items } =
    handoverSchema.parse(input);
  const requestHash = digest(
    JSON.stringify([date, kind, recipient, paper, items]),
  );
  const previous = () => {
    const row = existing(matterId, id);
    if (!row) return;
    if (row.request_hash !== requestHash)
      throw fail(
        "Cette remise a déjà été enregistrée avec une autre sélection.",
        409,
      );
    return JSON.parse(String(row.details)) as Handover;
  };
  const saved = previous();
  if (saved) return saved;
  const details: Handover = {
    id,
    date,
    kind,
    recipient,
    paper,
    files: [],
    receipt: null,
  };
  const { bytes, names } = await makeBatch(matterId, items, false, details);
  matter(matterId, true);
  details.files = names;
  db.prepare(
    "INSERT OR IGNORE INTO matter_handovers(matter_id,id,request_hash,details,archive) VALUES(?,?,?,?,?)",
  ).run(matterId, id, requestHash, JSON.stringify(details), bytes);
  return previous()!;
}

export function attachReceipt(
  matterId: string,
  id: string,
  date: string,
  name: string,
  bytes: Buffer,
) {
  matter(matterId, true);
  z.iso.date().parse(date);
  const row = existing(matterId, z.uuid().parse(id));
  if (!row) throw fail("Remise introuvable.", 404);
  const details: Handover = JSON.parse(String(row.details));
  if (date < details.date)
    throw fail("La réception précède la date de remise.");
  if (!bytes.length) throw fail("Le fichier de l’accusé est vide.");
  const fileName = safeFilePart(name).slice(0, 200) || "Accusé";
  if (details.receipt) {
    if (
      details.receipt.date === date &&
      details.receipt.name === fileName &&
      db
        .prepare(
          "SELECT 1 FROM matter_handovers WHERE matter_id=? AND id=? AND receipt_bytes=?",
        )
        .get(matterId, id, bytes)
    )
      return details;
    throw fail("Un accusé a déjà été rattaché à cette remise.", 409);
  }
  details.receipt = {
    date,
    name: fileName,
  };
  const update = db
    .prepare(
      "UPDATE matter_handovers SET details=?,receipt_bytes=? WHERE matter_id=? AND id=? AND receipt_bytes IS NULL",
    )
    .run(JSON.stringify(details), bytes, matterId, id);
  if (!update.changes)
    throw fail("Un accusé a déjà été rattaché à cette remise.", 409);
  return details;
}

export const matterDeliveryApi = Router();
function requireRedactable(file: DeliverySource) {
  if (file.kind !== "piece" || !/\.pdf$/i.test(file.name))
    throw fail("Choisissez une pièce au format PDF.");
}
async function redactionInput(
  matterId: string,
  pieceId: string,
  revision: string,
) {
  matter(matterId, true);
  const file = deliverySources(matterId).find((f) => f.id === pieceId);
  if (!file) throw fail("Pièce introuvable.", 404);
  requireRedactable(file);
  resolveSources(
    [{ id: pieceId, revision, label: file.label, number: file.number || 1 }],
    [file],
  );
  return sourceBytes(matterId, file);
}
matterDeliveryApi.get(
  "/:id/delivery/pieces/:pieceId/redaction/page/:page",
  async (req, res) => {
    const bytes = await redactionInput(
      req.params.id,
      req.params.pieceId,
      z.string().parse(req.query.revision),
    );
    const page = await redactionPage(
      bytes,
      z.coerce.number().int().min(1).max(150).parse(req.params.page),
    );
    matter(req.params.id, true);
    res.json(page);
  },
);
matterDeliveryApi.post(
  "/:id/delivery/pieces/:pieceId/redaction",
  async (req, res) => {
    const bytes = await redactionInput(
      req.params.id,
      req.params.pieceId,
      z.string().parse(req.body.revision),
    );
    const copy = await redactedCopy(bytes, areasSchema.parse(req.body.areas));
    matter(req.params.id, true);
    requireMatterExport(req.params.id);
    res
      .set("X-Redaction-Sha256", digest(copy))
      .attachment("Copie-expurgee.pdf")
      .type("application/pdf")
      .send(copy);
  },
);
matterDeliveryApi.get("/:id/delivery/files/:fileId", async (req, res) => {
  const mid = req.params.id;
  const fileId = z.uuid().parse(req.params.fileId);
  const file = deliverySources(mid).find((item) => item.id === fileId);
  if (!file) throw fail("Fichier du dossier introuvable.", 404);
  const selection = [
    {
      id: file.id,
      revision: z.string().parse(req.query.revision),
      label: file.label,
      number: file.number || 1,
    },
  ];
  resolveSources(selection, [file]);
  const buffer = await sourceBytes(mid, file);
  resolveSources(selection, deliverySources(mid));
  requireMatterExport(
    mid,
    file.kind === "document" ? file.revision : undefined,
  );
  res
    .attachment(file.exportName || safeFilePart(file.name) || "Document")
    .type("application/octet-stream")
    .send(buffer);
});
matterDeliveryApi.get("/:id/delivery", (req, res) =>
  res.json({
    sources: deliverySources(req.params.id),
    history: handoverHistory(req.params.id),
  }),
);
matterDeliveryApi.post(
  [
    "/:id/delivery/pieces/:pieceId/original",
    "/:id/delivery/handovers/:handoverId/receipt",
  ],
  (req, _res, next) => {
    matter(String(req.params.id), true);
    next();
  },
  admitDocumentUpload,
  receive,
  async (req, res) => {
    if (!req.file) throw fail("Choisissez un fichier.");
    await screenDocument(req.file.buffer, documentRequestSignal(res));
    const mid = z.uuid().parse(req.params.id);
    if (req.params.pieceId) {
      attachOriginal(mid, z.uuid().parse(req.params.pieceId), req.file.buffer);
      res.json({ ok: true });
    } else {
      const originalName = req.file.originalname;
      const decoded = Buffer.from(originalName, "latin1").toString("utf8");
      res.json(
        attachReceipt(
          mid,
          z.uuid().parse(req.params.handoverId),
          String(req.body.date),
          decoded.includes("\uFFFD") ? originalName : decoded,
          req.file.buffer,
        ),
      );
    }
  },
);
matterDeliveryApi.post("/:id/delivery/handovers", async (req, res) =>
  res.status(201).json(await saveHandover(req.params.id, req.body)),
);
matterDeliveryApi.get(
  "/:id/delivery/handovers/:handoverId/:asset",
  async (req, res) => {
    const mid = req.params.id;
    matter(mid);
    const id = z.uuid().parse(req.params.handoverId);
    const receipt =
      z.enum(["archive", "receipt"]).parse(req.params.asset) === "receipt";
    const row = db
      .prepare(
        "SELECT details," +
          (receipt ? "receipt_bytes" : "archive") +
          " AS data FROM matter_handovers WHERE matter_id=? AND id=?",
      )
      .get(mid, id);
    if (!row?.data) throw fail("Fichier indisponible.", 404);
    const details: Handover = JSON.parse(String(row.details));
    const data = Buffer.from(row.data as Uint8Array);
    if (receipt) {
      await screenDocument(data);
      matter(mid);
    }
    requireMatterExport(mid);
    if (!receipt)
      for (const version of details.versions ?? [""])
        requireMatterExport(mid, version);
    res
      .attachment(
        receipt ? details.receipt!.name : "Remise-" + details.date + ".zip",
      )
      .type(receipt ? "application/octet-stream" : "application/zip")
      .send(data);
  },
);
export async function teleArchive(matterId: string, input: unknown) {
  matter(matterId);
  return (await makeBatch(matterId, itemsSchema.parse(input), true)).bytes;
}
matterDeliveryApi.post("/:id/delivery/telerecours", async (req, res) => {
  const bytes = await teleArchive(req.params.id, req.body.items);
  res.attachment("Depot-Telerecours.zip").type("application/zip").send(bytes);
});
