import { PublicError } from "./public-error";
import { dayInParis } from "../shared/prebilling";
import { Router } from "express";
import { z } from "zod";
import type { Piece } from "../src/types";
import {
  remainingCents,
  replyStatuses,
  type LitigationState,
  type Obligation,
  type PleadingSet,
} from "../shared/litigation";
import type { PiecePassage } from "../shared/matter-notes";
import { currentAccess } from "./access";
import { db, get } from "./store";

db.exec(`CREATE TABLE IF NOT EXISTS matter_litigation (
  matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, content TEXT NOT NULL,
  PRIMARY KEY(matter_id,kind,id)
)`);
const short = z.string().trim().min(1).max(400);
const passage = z.object({
  kind: z.literal("piece"),
  pieceId: z.uuid(),
  page: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  quote: z
    .string()
    .min(1)
    .max(4000)
    .refine((s) => !!s.trim()),
});
const expected = z.number().int().nonnegative();
const cents = z.number().int().positive().max(99999999999).nullable();
const point = z
  .object({
    id: z.uuid(),
    title: short,
    source: passage,
    reply: z.string().trim().max(8000),
    evidenceId: z.uuid().nullable(),
    evidenceSource: passage.nullable().optional(),
    status: z.enum(replyStatuses),
  })
  .refine((p) => p.status !== "Répondu" || !!p.reply);
const performance = z.object({
  id: z.uuid(),
  date: z.iso.date(),
  note: short,
  proofId: z.uuid().nullable(),
  cents,
  completed: z.boolean(),
});
const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    id: z.uuid(),
    title: short,
    date: z.iso.date(),
    pieceId: z.uuid(),
    previousId: z.uuid().nullable(),
    expected,
  }),
  z.object({ action: z.literal("point"), id: z.uuid(), expected, point }),
  z.object({
    action: z.literal("removePoint"),
    id: z.uuid(),
    expected,
    pointId: z.uuid(),
  }),
  z.object({
    action: z.literal("obligation"),
    id: z.uuid(),
    expected,
    title: short,
    source: passage,
    debtor: short,
    beneficiary: short,
    cents,
  }),
  z.object({
    action: z.literal("performance"),
    id: z.uuid(),
    expected,
    performance,
  }),
  z.object({
    action: z.literal("removePerformance"),
    id: z.uuid(),
    expected,
    performanceId: z.uuid(),
  }),
]);

function fail(message: string, status = 400): never {
  throw new PublicError(message, status);
}
function requireMatter(matterId: string, write = false) {
  currentAccess(write);
  if (!get("matters", matterId)) fail("Dossier introuvable.", 404);
}
function requirePiece(matterId: string, pieceId: string) {
  const piece = get<Piece>("pieces", pieceId);
  if (!piece || piece.matterId !== matterId)
    fail("Pièce introuvable dans ce dossier.", 404);
  return piece;
}
function verifyPassage(matterId: string, passage: PiecePassage) {
  const page = requirePiece(matterId, passage.pieceId).pages.find(
    (p) => p.number === passage.page,
  );
  if (
    !page ||
    page.text.slice(passage.offset, passage.offset + passage.quote.length) !==
      passage.quote
  )
    fail(
      "Le passage sélectionné ne correspond plus au texte de la pièce.",
      409,
    );
}
export function litigationState(matterId: string): LitigationState {
  requireMatter(matterId);
  const state: LitigationState = { sets: [], obligations: [] };
  for (const row of db
    .prepare(
      "SELECT kind,content FROM matter_litigation WHERE matter_id=? ORDER BY rowid",
    )
    .all(matterId)) {
    if (row.kind === "set") state.sets.push(JSON.parse(String(row.content)));
    else state.obligations.push(JSON.parse(String(row.content)));
  }
  return state;
}
function conflict(): never {
  return fail(
    "Ce suivi a changé. Rechargez le dossier pour reprendre votre modification.",
    409,
  );
}
function store(
  matterId: string,
  kind: "set" | "obligation",
  expected: number,
  old: PleadingSet | Obligation | undefined,
  next: PleadingSet | Obligation,
) {
  const revision = old?.revision ?? 0;
  next.revision = revision;
  if (
    old &&
    JSON.stringify(old) === JSON.stringify(next) &&
    (expected === revision || expected + 1 === revision)
  )
    return;
  if (expected !== revision) conflict();
  next.revision++;
  db.prepare(
    `INSERT INTO matter_litigation VALUES (?,?,?,?,?) ON CONFLICT(matter_id,kind,id) DO UPDATE SET revision=excluded.revision,content=excluded.content`,
  ).run(matterId, kind, next.id, next.revision, JSON.stringify(next));
}
function replaceItem<T extends { id: string }>(items: T[], next: T) {
  return items.some((item) => item.id === next.id)
    ? items.map((item) => (item.id === next.id ? next : item))
    : [...items, next];
}

export function saveLitigation(matterId: string, body: unknown) {
  requireMatter(matterId, true);
  const input = command.parse(body);
  // The strategy view can save a response and its reviewed sources atomically.
  db.exec("SAVEPOINT save_litigation");
  try {
    const state = litigationState(matterId);
    const latest = state.sets.at(-1);
    if (input.action === "start") {
      const existing = state.sets.find((s) => s.id === input.id);
      if (existing) {
        const index = state.sets.indexOf(existing);
        if (
          existing.title !== input.title ||
          existing.date !== input.date ||
          existing.pieceId !== input.pieceId ||
          (state.sets[index - 1]?.id ?? null) !== input.previousId
        )
          conflict();
      } else {
        if (
          (latest?.id ?? null) !== input.previousId ||
          (latest?.revision ?? 0) !== input.expected
        )
          conflict();
        requirePiece(matterId, input.pieceId);
        const points =
          latest?.points.map((p) => ({
            ...p,
            source: null,
            status: "À traiter" as const,
          })) ?? [];
        store(matterId, "set", 0, undefined, {
          id: input.id,
          revision: 0,
          title: input.title,
          date: input.date,
          pieceId: input.pieceId,
          points,
        });
      }
    } else if (input.action === "point" || input.action === "removePoint") {
      if (!latest || latest.id !== input.id) conflict();
      let points = latest.points;
      if (input.action === "point") {
        const item = input.point;
        const old = points.find((p) => p.id === item.id);
        if (item.source.pieceId !== latest.pieceId)
          fail("Sélectionnez un passage des conclusions de ce jeu.");
        if (JSON.stringify(item.source) !== JSON.stringify(old?.source))
          verifyPassage(matterId, item.source);
        if (item.evidenceId && item.evidenceId !== old?.evidenceId)
          requirePiece(matterId, item.evidenceId);
        if (item.evidenceSource) {
          if (item.evidenceSource.pieceId !== item.evidenceId)
            fail("Le passage cité doit appartenir à la pièce d’appui.");
          if (
            JSON.stringify(item.evidenceSource) !==
            JSON.stringify(old?.evidenceSource)
          )
            verifyPassage(matterId, item.evidenceSource);
        }
        points = replaceItem(points, item);
      } else {
        points = points.filter((p) => p.id !== input.pointId);
      }
      store(matterId, "set", input.expected, latest, { ...latest, points });
    } else {
      const old = state.obligations.find((o) => o.id === input.id);
      let next: Obligation;
      if (input.action === "obligation") {
        if (
          old?.performances.length &&
          (input.cents === null) !== (old.cents === null)
        )
          fail(
            "La nature de l’obligation doit correspondre aux opérations enregistrées.",
          );
        if (JSON.stringify(input.source) !== JSON.stringify(old?.source))
          verifyPassage(matterId, input.source);
        next = {
          id: input.id,
          revision: 0,
          title: input.title,
          source: input.source,
          debtor: input.debtor,
          beneficiary: input.beneficiary,
          cents: input.cents,
          performances: old?.performances ?? [],
        };
      } else {
        if (!old) fail("Obligation introuvable.", 404);
        let performances = old.performances;
        if (input.action === "performance") {
          const item = input.performance;
          if (
            (item.cents !== null || item.completed) &&
            item.date > dayInParis()
          )
            fail(
              "Un versement ou une exécution accomplie ne peut pas être daté dans le futur.",
            );
          if (
            (old.cents === null) !== (item.cents === null) ||
            (old.cents !== null && item.completed)
          )
            fail(
              "Cette opération ne correspond pas à la nature de l’obligation.",
            );
          if (
            item.proofId &&
            item.proofId !== performances.find((p) => p.id === item.id)?.proofId
          )
            requirePiece(matterId, item.proofId);
          performances = replaceItem(performances, item);
        } else {
          performances = performances.filter(
            (p) => p.id !== input.performanceId,
          );
        }
        next = { ...old, performances };
      }
      // Inclure les anciennes lignes à date future dans le plafond de saisie.
      if ((remainingCents(next, "9999-12-31") ?? 0) < 0)
        fail("Le total des versements dépasse le montant de l’obligation.");
      store(matterId, "obligation", input.expected, old, next);
    }
    const result = litigationState(matterId);
    db.exec("RELEASE save_litigation");
    return result;
  } catch (error) {
    db.exec("ROLLBACK TO save_litigation; RELEASE save_litigation");
    throw error;
  }
}
export const litigationApi = Router();
litigationApi.get("/:id/litigation", (req, res) =>
  res.json(litigationState(req.params.id)),
);
litigationApi.post("/:id/litigation", (req, res) =>
  res.json(saveLitigation(req.params.id, req.body)),
);
