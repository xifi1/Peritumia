import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import { createHash } from "node:crypto";
import { currentAccess } from "./access";
import { db, get } from "./store";
import { auditMatter } from "./matter-policy";
import { litigationState, saveLitigation } from "./litigation";
import { matterNotes } from "./matter-notes";
import { requestedPieces } from "./client-followup";
import { contractPortfolio } from "./signed-contracts";
import { listDeadlines } from "./deadlines";
import { matterPrecedents } from "./research";
import "./intake";
import {
  gapKey,
  gapStates,
  type FileAnalysis,
  type ArgumentPlan,
  type GapReview,
} from "../shared/case-analysis";
import type { Piece, Matter } from "../src/types";
import type { PiecePassage } from "../shared/matter-notes";
import type { PleadingPoint } from "../shared/litigation";
import type { IntakeParty } from "../shared/intake";

db.exec(
  "CREATE TABLE IF NOT EXISTS case_analysis (matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE, kind TEXT NOT NULL, item TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(matter_id,kind,item))",
);
function fail(
  message = "Le dossier a changé. Actualisez l’analyse avant de poursuivre.",
  status = 409,
): never {
  throw new PublicError(message, status);
}
const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const id = z.uuid();
const revision = z.number().int().nonnegative();
const side = z.enum(["Appui", "Objection"]);
const passage = z.strictObject({
  kind: z.literal("piece"),
  pieceId: id,
  page: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  quote: z
    .string()
    .min(1)
    .max(4000)
    .refine((t) => !!t.trim()),
});
const planSchema = z.strictObject({
  factIds: z.array(id).max(25),
  evidence: z.array(z.strictObject({ source: passage, side })).max(25),
  authorities: z
    .array(z.strictObject({ id: z.string().regex(/^[0-9a-f]{24}$/i), side }))
    .max(25),
  gap: z.string().trim().max(2000),
  counter: z.string().trim().max(4000),
});
const change = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("read"), stamp: z.string().length(64) }),
  z.strictObject({
    action: z.literal("ruling"),
    left: passage,
    right: passage,
    state: z.enum(gapStates),
    note: z.string().trim().max(800),
    expected: revision,
  }),
  z.strictObject({
    action: z.literal("plan"),
    setId: id,
    pointId: id,
    expected: revision,
    expectedSet: revision,
    reply: z.string().trim().max(8000),
    plan: planSchema,
    approved: z.boolean(),
    stamp: z.string().length(64),
  }),
  z.strictObject({ action: z.literal("draft"), stamp: z.string().length(64) }),
]);

const stored = (mid: string, kind: string, key: string, data: unknown) =>
  db
    .prepare(
      "INSERT INTO case_analysis VALUES (?,?,?,?) ON CONFLICT(matter_id,kind,item) DO UPDATE SET data=excluded.data",
    )
    .run(mid, kind, key, JSON.stringify(data));

function origin(mid: string) {
  const files = new Map<string, Piece | undefined>();
  return (key: string, s?: PiecePassage | null) => {
    if (!files.has(key)) files.set(key, get<Piece>("pieces", key));
    const file = files.get(key);
    if (!file || file.matterId !== mid) return false;
    if (s) {
      const page = file.pages.find((p) => p.number === s.page);
      if (
        !page ||
        s.pieceId !== key ||
        page.text.slice(s.offset, s.offset + s.quote.length) !== s.quote
      )
        return false;
    }
    return hash([
      file.id,
      file.name,
      file.label,
      file.number,
      file.opponentNumber,
      file.contentHash,
    ]);
  };
}
function signature(
  point: PleadingPoint,
  plan: ArgumentPlan,
  view: FileAnalysis,
  check: ReturnType<typeof origin>,
) {
  const sources = [point.source, ...plan.evidence.map((e) => e.source)];
  const primary = point.evidenceId
    ? check(point.evidenceId, point.evidenceSource)
    : null;
  if (primary === false) return;
  const facts = plan.factIds.map((fid) => view.facts.find((f) => f.id === fid));
  for (const f of facts) {
    if (!f) return;
    if (f.source) sources.push(f.source);
    for (const e of f.evidence ?? []) sources.push(e.source);
  }
  const cases = plan.authorities.map((a) =>
    view.decisions.find((d) => d.id === a.id),
  );
  const evidence = sources.map((s) => s && check(s.pieceId, s));
  if (cases.includes(undefined) || evidence.some((key) => !key)) return;
  return hash([point, plan, facts, cases, primary, evidence]);
}
function snapshot(mid: string) {
  const { workspaceId, userId } = currentAccess();
  if (!get<Matter>("matters", id.parse(mid))) fail("Dossier introuvable.", 404);
  const parties: IntakeParty[] = JSON.parse(
    String(
      db
        .prepare(
          "SELECT parties FROM intake_files WHERE matter_id=? AND workspace_id=?",
        )
        .get(mid, workspaceId)?.parties ?? "[]",
    ),
  );
  const notes = matterNotes(mid);
  const { sets, obligations } = litigationState(mid);
  const set = sets.at(-1);
  const view: FileAnalysis = {
    set,
    obligations,
    parties: parties.map((p) => ({
      name: p.name,
      role: p.role,
      aliases: [...p.aliases, ...(p.company ? [p.company.name] : [])],
      leaders: p.company?.leaders ?? [],
    })),
    facts: notes.flatMap((f) => (f.kind === "fact" ? [f] : [])),
    dates: listDeadlines(mid).filter((d) => !d.completed),
    missing: requestedPieces(mid)
      .filter((r) => !r.received)
      .map((r) => r.label + " · " + r.provider),
    contracts: contractPortfolio(mid),
    checks: notes.flatMap((n) =>
      n.kind === "check" && !n.resolved ? [n.category + " · " + n.text] : [],
    ),
    decisions: matterPrecedents(mid).filter(
      (d) => d.environment === "production",
    ),
    plans: {},
    rulings: {},
    stamp: "",
  };
  const check = origin(mid);
  for (const row of db
    .prepare(
      "SELECT item,data FROM case_analysis WHERE matter_id=? AND kind='plan' AND item LIKE ?",
    )
    .all(mid, set?.id + ":%")) {
    const key = String(row.item).split(":")[1];
    const point = set?.points.find((p) => p.id === key);
    if (!point) continue;
    const { plan, token, approved, revision, at } = JSON.parse(
      String(row.data),
    );
    const stale = signature(point, plan, view, check) !== token;
    view.plans[key] = {
      ...plan,
      revision,
      approved: approved && !stale,
      stale,
      at,
    };
  }
  for (const row of db
    .prepare(
      "SELECT item,data FROM case_analysis WHERE matter_id=? AND kind='ruling'",
    )
    .all(mid)) {
    const [l, r] = JSON.parse(String(row.item)) as PiecePassage[];
    if (check(l.pieceId, l) && check(r.pieceId, r))
      view.rulings[String(row.item)] = JSON.parse(String(row.data));
  }
  const pieces = createHash("sha256");
  for (const row of db
    .prepare(
      "SELECT data FROM records WHERE kind='pieces' AND workspace_id=? AND json_extract(data,'$.matterId')=? ORDER BY id",
    )
    .iterate(workspaceId, mid))
    pieces.update(String(row.data));
  const marks: Record<string, string> = {
    Parties: hash(view.parties),
    Pièces: pieces.digest("hex"),
    "Faits et réserves": hash(notes),
    "Écritures et réponses": hash([set, view.plans]),
    Décisions: hash(view.decisions),
    Échéances: hash(view.dates),
    Contrats: hash(view.contracts),
    Obligations: hash(obligations),
    Justificatifs: hash(view.missing),
    Écarts: hash(view.rulings),
  };
  view.stamp = hash(marks);
  const record = db
    .prepare(
      "SELECT data FROM case_analysis WHERE matter_id=? AND kind='read' AND item=?",
    )
    .get(mid, userId);
  if (record) {
    const previous = JSON.parse(String(record.data));
    view.reading = {
      at: previous.at,
      changed: Object.keys(marks).filter((k) => previous.marks[k] !== marks[k]),
    };
  }
  return { view, marks, check };
}
export function caseAnalysis(mid: string) {
  return snapshot(mid).view;
}
function word(mid: string, view: FileAnalysis) {
  // Only explicitly approved, still-current points. Internal objections and strategy stay in this file.
  const text = (s: string) =>
    s.replace(/[\n\r]+/g, " ").replace(/[\\`*_[\]<>#!|~]/g, "\\$&");
  const content: string[] = [];
  for (const p of view.set?.points ?? []) {
    const plan = view.plans[p.id];
    if (!plan?.approved || p.status !== "Répondu") continue;
    content.push("## " + text(p.title), text(p.reply));
    const refs = new Set<string>();
    const cite = (fileId: string, s?: PiecePassage | null) => {
      const file = get<Piece>("pieces", fileId);
      if (!file || file.matterId !== mid) fail();
      refs.add(
        "- " +
          text(
            [
              file.number ? "Pièce n° " + file.number : "Pièce",
              file.label || file.name,
              s ? "p. " + s.page : "",
            ]
              .filter(Boolean)
              .join(" · "),
          ),
      );
    };
    if (
      p.evidenceId &&
      !plan.evidence.some((e) => e.source.pieceId === p.evidenceId)
    )
      cite(p.evidenceId, p.evidenceSource);
    for (const e of plan.evidence)
      if (e.side === "Appui") cite(e.source.pieceId, e.source);
    for (const a of plan.authorities)
      if (a.side === "Appui") {
        const d = view.decisions.find((d) => d.id === a.id)!;
        refs.add("- " + text(d.title + " · " + d.date + " · " + d.url));
      }
    if (refs.size) content.push([...refs].join("\n"));
  }
  if (!content.length)
    fail("Aucune réponse validée et à jour dans ce jeu.", 400);
  if (content.join("\n\n").length > 250000)
    fail("Projet trop long. Abrégez les réponses avant de reprendre.", 400);
  return { text: content.join("\n\n") };
}
export function changeCaseAnalysis(mid: string, input: unknown) {
  const { userId } = currentAccess(true);
  const body = change.parse(input);
  db.exec("BEGIN IMMEDIATE");
  try {
    const { view, marks, check } = snapshot(mid);
    if ("stamp" in body && body.stamp !== view.stamp) fail();
    const at = new Date().toISOString();
    if (body.action === "draft") {
      const result = word(mid, view);
      db.exec("COMMIT");
      return result;
    }
    if (body.action === "read") {
      stored(mid, "read", userId, { at, marks });
    } else if (body.action === "ruling") {
      if (
        body.left.pieceId === body.right.pieceId ||
        !check(body.left.pieceId, body.left) ||
        !check(body.right.pieceId, body.right)
      )
        fail();
      const key = gapKey(body);
      if (body.expected !== (view.rulings[key]?.revision ?? 0)) fail();
      const next: GapReview = {
        state: body.state,
        note: body.note,
        revision: body.expected + 1,
      };
      stored(mid, "ruling", key, next);
      auditMatter(mid, "Relecture d’un écart entre deux pièces");
    } else {
      const latest = view.set,
        p = latest?.points.find((p) => p.id === body.pointId);
      if (
        !latest ||
        !p ||
        latest.id !== body.setId ||
        latest.revision !== body.expectedSet ||
        (view.plans[p.id]?.revision ?? 0) !== body.expected
      )
        fail();
      if (!p.source)
        fail(
          "Reliez le passage de ce jeu dans la réponse aux conclusions.",
          400,
        );
      const { plan, reply, approved } = body;
      if (approved && (!reply || plan.gap))
        fail(
          "Complétez la réponse et traitez les lacunes avant validation.",
          400,
        );
      for (const keys of [
        plan.factIds,
        plan.authorities.map((a) => a.id),
        plan.evidence.map((e) => JSON.stringify(e.source)),
      ])
        if (new Set(keys).size !== keys.length) fail("Source en double.", 400);
      const primary = plan.evidence.find((e) => e.side === "Appui")?.source;
      const keepLegacy =
        !p.evidenceSource &&
        !plan.evidence.some((e) => e.source.pieceId === p.evidenceId);
      const result = saveLitigation(mid, {
        action: "point",
        id: latest.id,
        expected: latest.revision,
        point: {
          ...p,
          reply,
          evidenceId: primary?.pieceId ?? (keepLegacy ? p.evidenceId : null),
          evidenceSource: primary ?? null,
          status: approved ? "Répondu" : "En préparation",
        },
      });
      const saved = result.sets
        .at(-1)!
        .points.find((item) => item.id === p.id)!;
      const token = signature(saved, plan, view, check);
      if (!token)
        fail(
          "Une source n’est plus disponible. Contrôlez les passages et les décisions retenues.",
        );
      stored(mid, "plan", latest.id + ":" + p.id, {
        plan,
        token,
        approved,
        at,
        revision: body.expected + 1,
      });
      auditMatter(
        mid,
        approved
          ? "Validation d’une réponse argumentée"
          : "Préparation d’une réponse argumentée",
      );
    }
    const result = caseAnalysis(mid);
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export const caseAnalysisApi = Router();
caseAnalysisApi.get("/:id/case-analysis", (req, res) =>
  res.json(caseAnalysis(req.params.id)),
);
caseAnalysisApi.post("/:id/case-analysis", (req, res) =>
  res.json(changeCaseAnalysis(req.params.id, req.body)),
);
