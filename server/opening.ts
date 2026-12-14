import { PublicError } from "./public-error";
import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { currentAccess } from "./access";
import { db, saveImportedPiece } from "./store";
import { saveOpening } from "./intake";
import { transferOnOpening } from "./questionnaires";
import { saveRequest } from "./client-followup";
import { saveDeadline } from "./deadlines";
import { admitDocumentUpload, documentRequestSignal } from "./document-upload";
import { extractDocument } from "./documents";
import type { Piece, Matter } from "../src/types";
import { datesFrom } from "../shared/office-intake";

const details = z.object({
  title: z.string().trim().min(1).max(200),
  client: z.string().trim().min(1).max(200),
  area: z.string().max(100),
  visibility: z.enum(["private", "team"]).default("private"),
  docket: z.string().trim().max(45).optional(),
  court: z.string().trim().max(200).optional(),
  contacts: z.string().trim().max(1000).optional(),
});
const extras = z.object({
  hash: z.string().length(64),
  dates: z
    .array(
      z.object({
        date: z.iso.date(),
        page: z.number().int().positive(),
        label: z.string().trim().min(1).max(240),
      }),
    )
    .max(40),
  requests: z.array(z.string().trim().min(1).max(180)).max(30),
});
export function createMatter(body: unknown, source?: Piece) {
  const actor = currentAccess(true);
  const b = details.parse(body);
  if (source)
    z.object({
      intake: z.object({
        reviewed: z.array(z.string()),
        parties: z.array(z.unknown()).min(1),
      }),
    }).parse(body);
  const { intake, confirmed } = z
    .object({
      intake: z.unknown().optional(),
      confirmed: z.unknown().optional(),
    })
    .parse(body);
  const prefix = "DOS-" + new Date().getFullYear() + "-";
  const sequence =
    1 +
    Number(
      db
        .prepare(
          `SELECT max(CAST(substr(json_extract(data,'$.reference'),?) AS INTEGER)) AS n
 FROM records WHERE kind='matters' AND workspace_id=? AND json_extract(data,'$.reference') LIKE ?`,
        )
        .get(prefix.length + 1, actor.workspaceId, prefix + "%")?.n ?? 0,
    );
  const now = new Date().toISOString();
  const data: Matter = {
    ...b,
    id: randomUUID(),
    reference: prefix + String(sequence).padStart(3, "0"),
    createdAt: now,
    updatedAt: now,
  };
  return saveOpening(data, intake, () => {
    transferOnOpening(data.id, intake);
    if (!source) return;
    const opts = extras.parse(confirmed);
    const candidates = datesFrom(source.pages);
    if (
      opts.hash !== source.contentHash ||
      opts.dates.some(
        (d) => !candidates.some((c) => c.page === d.page && c.date === d.date),
      )
    )
      throw new PublicError(
        "Le document a changé. Vérifiez à nouveau les dates.",
        409,
      );
    const piece = saveImportedPiece({ ...source, matterId: data.id });
    for (const d of opts.dates)
      saveDeadline(data.id, {
        id: randomUUID(),
        expected: 0,
        content: {
          title: d.label,
          dueDate: d.date,
          page: d.page,
          pieceId: piece.id,
          assigneeId: actor.userId,
          reminderDays: 1,
          completed: false,
        },
      });
    for (const label of opts.requests)
      saveRequest(data.id, {
        id: randomUUID(),
        expected: 0,
        label,
        provider: "Client",
        received: false,
        pieceId: null,
      });
  });
}
const receive = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024,
    files: 1,
    fields: 1,
    fieldSize: 128 * 1024,
    parts: 3,
  },
}).single("file");
export const openingApi = Router();
openingApi.post(
  "/from-document",
  (_req, _res, next) => {
    currentAccess(true);
    next();
  },
  admitDocumentUpload,
  receive,
  async (req, res) => {
    if (!req.file) throw new PublicError("Choisissez une pièce.");
    const { buffer, originalname, size } = req.file;
    const name = Buffer.from(originalname, "latin1").toString("utf8");
    const payload = z
      .string()
      .transform((s, ctx) => {
        try {
          return JSON.parse(s);
        } catch {
          ctx.addIssue({ code: "custom", message: "Données incorrectes" });
          return z.NEVER;
        }
      })
      .parse(req.body.payload);
    const pages = await extractDocument(
      buffer,
      name,
      [],
      documentRequestSignal(res),
    );
    if (!pages.some((p) => p.text.trim()))
      throw new PublicError("Aucun texte exploitable détecté.");
    const piece: Piece = {
      id: randomUUID(),
      matterId: "",
      name,
      size,
      pages,
      createdAt: new Date().toISOString(),
      contentHash: createHash("sha256").update(buffer).digest("hex"),
    };
    res.status(201).json(createMatter(payload, piece));
  },
);
