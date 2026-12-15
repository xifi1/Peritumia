import { PublicError } from "./public-error";
import { dayInParis } from "../shared/prebilling";
import { requireMatterExport } from "./matter-policy";
import { Router } from "express";
import { z } from "zod";
import { currentAccess } from "./access";
import { db, get, list } from "./store";
import {
  emptySheet,
  resolutionOptions,
  type AidMission,
  type AidRow,
  type SavedSheet,
} from "../shared/matter-practice";
import { invalidWordCharacter } from "../shared/workflows";
import type { Matter } from "../src/types";
import { resolutionPdf } from "./resolution-pdf";

db.exec(`CREATE TABLE IF NOT EXISTS matter_practice (
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, item_id TEXT NOT NULL, revision INTEGER NOT NULL, content TEXT NOT NULL,
  PRIMARY KEY(matter_id,kind,item_id)
)`);

const plain = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .refine((t) => !invalidWordCharacter.test(t));
const day = z.union([z.literal(""), z.iso.date()]);
const version = z.number().int().nonnegative();
const mission = z
  .object({
    title: plain(150).refine(Boolean),
    decision: plain(160),
    certificate: z.enum(["needed", "requested", "correction", "received"]),
    certificateReference: plain(160),
    correction: plain(500),
    sentOn: day,
    followUpOn: day,
    contact: plain(180),
    paidOn: day,
    paidCents: z.number().int().positive().max(99999999999).nullable(),
  })
  .refine(
    (data) => !data.paidOn || !data.sentOn || data.sentOn <= data.paidOn,
    { message: "Le paiement précède la transmission." },
  )
  .refine((data) =>
    data.paidOn
      ? !data.followUpOn || data.certificate === "correction"
      : data.paidCents === null,
  )
  .refine((data) => data.certificate !== "correction" || !!data.correction);
const kind = z.enum(["negotiation", "mediation", "conciliation", "litigation"]);
const sheet = z
  .object({
    objective: plain(320).refine(Boolean),
    options: z
      .array(
        z.object({
          kind,
          description: plain(180),
          cost: plain(80),
          duration: plain(80),
        }),
      )
      .min(1)
      .max(Object.keys(resolutionOptions).length),
    choice: z.union([z.literal(""), kind]),
    nextAction: plain(240),
    reviewOn: day,
  })
  .refine(
    (s) =>
      new Set(s.options.map((o) => o.kind)).size === s.options.length &&
      (!s.choice || s.options.some((o) => o.kind === s.choice)),
  );

function matter(id: string) {
  const record = get<Matter>("matters", id);
  if (!record) throw new PublicError("Dossier introuvable.", 404);
  return record;
}

function readRow(matterId: string, category: string, id: string) {
  return db
    .prepare(
      "SELECT content, revision FROM matter_practice WHERE matter_id=? AND kind=? AND item_id=?",
    )
    .get(matterId, category, id);
}

function save(
  matterId: string,
  category: "aid" | "options",
  itemId: string,
  expected: number,
  content: AidMission | Omit<SavedSheet, "revision">,
) {
  currentAccess(true);
  matter(matterId);
  const encoded = JSON.stringify(content);
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = readRow(matterId, category, itemId);
    const revision = Number(row?.revision || 0);
    if (
      row?.content === encoded &&
      (revision === expected || revision === expected + 1)
    ) {
      db.exec("COMMIT");
      return revision;
    }
    if (expected !== revision)
      throw new PublicError(
        "Cette fiche a été modifiée. Rechargez la version enregistrée avant de la modifier.",
        409,
      );
    db.prepare(
      `INSERT INTO matter_practice VALUES (?,?,?,?,?) ON CONFLICT(matter_id,kind,item_id) DO UPDATE SET revision=excluded.revision,content=excluded.content`,
    ).run(matterId, category, itemId, revision + 1, encoded);
    db.exec("COMMIT");
    return revision + 1;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function aidMissions(matterId?: string): AidRow[] {
  const visible = matterId ? [matter(matterId)] : list<Matter>("matters");
  const rows = db.prepare(
    "SELECT item_id, revision, content FROM matter_practice WHERE matter_id=? AND kind='aid' ORDER BY rowid",
  );
  return visible.flatMap((m) =>
    rows.all(m.id).map((r) => ({
      ...JSON.parse(String(r.content)),
      matterId: m.id,
      id: String(r.item_id),
      revision: Number(r.revision),
    })),
  );
}
export function saveAid(matterId: string, input: unknown): AidRow {
  const { id, expected, content } = z
    .object({ id: z.uuid(), expected: version, content: mission })
    .parse(input);
  const today = dayInParis();
  if (content.sentOn > today || content.paidOn > today)
    throw new PublicError(
      "La transmission et le paiement doivent avoir eu lieu.",
      400,
    );
  return {
    ...content,
    id,
    matterId,
    revision: save(matterId, "aid", id, expected, content),
  };
}
export function getResolution(matterId: string): SavedSheet {
  matter(matterId);
  const row = readRow(matterId, "options", "consultation");
  return row
    ? { ...JSON.parse(String(row.content)), revision: Number(row.revision) }
    : emptySheet();
}
export function saveResolution(matterId: string, input: unknown): SavedSheet {
  const { expected, content } = z
    .object({ expected: version, content: sheet })
    .parse(input);
  return {
    ...content,
    revision: save(matterId, "options", "consultation", expected, content),
  };
}

export const practiceApi = Router();
practiceApi.get("/legal-aid", (_req, res) => res.json(aidMissions()));
practiceApi.get("/matters/:id/legal-aid", (req, res) =>
  res.json(aidMissions(req.params.id)),
);
practiceApi.post("/matters/:id/legal-aid", (req, res) =>
  res.json(saveAid(req.params.id, req.body)),
);
practiceApi.get("/matters/:id/options", (req, res) =>
  res.json(getResolution(req.params.id)),
);
practiceApi.post("/matters/:id/options", (req, res) =>
  res.json(saveResolution(req.params.id, req.body)),
);
practiceApi.get("/matters/:id/options.pdf", (req, res) => {
  const record = matter(req.params.id);
  const saved = getResolution(record.id);
  if (!saved.revision)
    return res
      .status(404)
      .json({ error: "Aucune fiche de rendez-vous enregistrée." });
  if (String(saved.revision) !== req.query.revision)
    return res.status(409).json({
      error:
        "La fiche a changé. Actualisez-la et relisez-la avant de la télécharger.",
    });
  requireMatterExport(req.params.id);
  res.attachment("fiche-rendez-vous.pdf").send(resolutionPdf(record, saved));
});
