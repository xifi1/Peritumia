import { PublicError } from "./public-error";
import { requireDraftExport } from "./matter-policy";
import { Router } from "express";
import { z } from "zod";
import { Document, Packer, Paragraph } from "docx";
import { currentAccess } from "./access";
import { db, draftVersions, get } from "./store";
import { invalidWordCharacter } from "../shared/workflows";
import {
  shareableNegotiation,
  type NegotiationPoint,
  type NegotiationSelection,
} from "../shared/negotiations";

db.exec(`CREATE TABLE IF NOT EXISTS negotiation_revisions (
  draft_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  point_id TEXT NOT NULL, revision INTEGER NOT NULL,
  updated_at TEXT NOT NULL, content TEXT NOT NULL,
  PRIMARY KEY(draft_id,point_id,revision)
)`);

const fail = (message: string, status: number) =>
  new PublicError(message, status);
const conflict = () =>
  fail("Ce point a changé. Rechargez le tableau avant de poursuivre.", 409);
const plain = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .refine((t) => !invalidWordCharacter.test(t));
const inputSchema = z.object({
  id: z.uuid(),
  expected: z.number().int().nonnegative(),
  content: z.object({
    clause: plain(200).refine(Boolean),
    request: plain(4000),
    response: plain(4000),
    mandate: plain(4000),
    decision: plain(4000),
    status: z.enum(["open", "client", "agreed", "withdrawn"]),
    versionId: z.uuid(),
    referenceId: z.union([z.uuid(), z.literal("")]),
    excerpt: plain(4000),
  }),
});
function requireDraft(id: string, write = false) {
  currentAccess(write);
  if (!get("drafts", z.uuid().parse(id)))
    throw fail("Document introuvable.", 404);
}
type Row = {
  point_id: string;
  revision: number;
  updated_at: string;
  content: string;
};
function fromRow(row: Row): NegotiationPoint {
  return {
    ...JSON.parse(row.content),
    id: row.point_id,
    revision: row.revision,
    updatedAt: row.updated_at,
  };
}
function visiblePoints(rows: Row[], versions: Set<string>) {
  return rows
    .map(fromRow)
    .filter(
      (point) =>
        versions.has(point.versionId) &&
        (!point.referenceId || versions.has(point.referenceId)),
    );
}
export function negotiationPoints(draftId: string): NegotiationPoint[] {
  requireDraft(draftId);
  const rows = db
    .prepare(
      `SELECT r.* FROM negotiation_revisions r
    JOIN (SELECT point_id,MAX(revision) AS revision FROM negotiation_revisions
          WHERE draft_id=? GROUP BY point_id) latest USING(point_id,revision)
    WHERE draft_id=? ORDER BY r.updated_at DESC, r.point_id`,
    )
    .all(draftId, draftId);
  return visiblePoints(
    rows as Row[],
    new Set(draftVersions(draftId).map((v) => v.id)),
  );
}
export function negotiationHistory(draftId: string, pointId: string) {
  requireDraft(draftId);
  return visiblePoints(
    db
      .prepare(
        "SELECT * FROM negotiation_revisions WHERE draft_id=? AND point_id=? ORDER BY revision DESC",
      )
      .all(draftId, z.uuid().parse(pointId)) as Row[],
    new Set(draftVersions(draftId).map((v) => v.id)),
  );
}
export function saveNegotiation(
  draftId: string,
  input: unknown,
): NegotiationPoint {
  requireDraft(draftId, true);
  const { id, expected, content } = inputSchema.parse(input);
  const serialized = JSON.stringify(content);
  db.exec("BEGIN IMMEDIATE");
  try {
    const versions = draftVersions(draftId);
    if (
      !versions.some((v) => v.id === content.versionId) ||
      (content.referenceId &&
        (content.referenceId === content.versionId ||
          !versions.some((v) => v.id === content.referenceId)))
    )
      throw fail("La version indiquée ne correspond pas au document.", 400);
    const latest = db
      .prepare(
        "SELECT * FROM negotiation_revisions WHERE draft_id=? AND point_id=? ORDER BY revision DESC LIMIT 1",
      )
      .get(draftId, id) as Row | undefined;
    if (
      latest &&
      !visiblePoints([latest], new Set(versions.map((v) => v.id))).length
    )
      throw fail("Point de négociation introuvable.", 404);
    if (
      latest?.content === serialized &&
      (expected === latest.revision || expected + 1 === latest.revision)
    ) {
      db.exec("COMMIT");
      return fromRow(latest);
    }
    if (expected !== (latest?.revision || 0)) throw conflict();
    const updatedAt = new Date().toISOString();
    db.prepare("INSERT INTO negotiation_revisions VALUES(?,?,?,?,?)").run(
      draftId,
      id,
      expected + 1,
      updatedAt,
      serialized,
    );
    db.exec("COMMIT");
    return { ...content, id, revision: expected + 1, updatedAt };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
function selectedTexts(draftId: string, entries: NegotiationSelection[]) {
  const latest = new Map(negotiationPoints(draftId).map((p) => [p.id, p]));
  return entries.map(({ id, revision }) => {
    const point = latest.get(id);
    if (!point || point.revision !== revision) throw conflict();
    return shareableNegotiation(point);
  });
}
export async function negotiationWord(draftId: string, input: unknown) {
  const { entries } = z
    .object({
      entries: z
        .array(
          z.object({ id: z.uuid(), revision: z.number().int().positive() }),
        )
        .min(1)
        .max(500)
        .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length),
    })
    .parse(input);
  const texts = selectedTexts(draftId, entries);
  const bytes = await Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph({
              text: "Points de négociation",
              heading: "Heading1",
            }),
            ...texts.flatMap((text) =>
              text.split("\n").map(
                (line, i) =>
                  new Paragraph({
                    text: line,
                    ...(i === 0 ? { heading: "Heading2" as const } : {}),
                  }),
              ),
            ),
          ],
        },
      ],
    }),
  );
  selectedTexts(draftId, entries);
  return bytes;
}
export const negotiationApi = Router();
negotiationApi.get("/drafts/:id/negotiations", (req, res) =>
  res.json(negotiationPoints(req.params.id)),
);
negotiationApi.post("/drafts/:id/negotiations", (req, res) =>
  res.json(saveNegotiation(req.params.id, req.body)),
);
negotiationApi.get("/drafts/:id/negotiations/:pointId/history", (req, res) =>
  res.json(negotiationHistory(req.params.id, req.params.pointId)),
);
negotiationApi.post("/drafts/:id/negotiations/export", async (req, res) => {
  const file = await negotiationWord(req.params.id, req.body);
  requireDraftExport(req.params.id);
  res.attachment("points-de-negociation.docx").send(file);
});
