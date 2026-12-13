import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import { legiReference, type LegiArticle } from "../shared/legi";
import type { SourceReview } from "../shared/source-reviews";
import type {
  WatchAlert,
  WatchComparison,
  WatchDecision,
} from "../shared/legi-watch";
import type { Draft, Matter } from "../src/types";
import { currentAccess } from "./access";
import { requireLegi } from "./legi-index";
import { citedArticles } from "./source-reviews";
import { db, draftVersions, get, list } from "./store";

db.exec(`CREATE TABLE IF NOT EXISTS legi_watch_decisions (
  version_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  change_id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(version_id, change_id)
)`);
const missing = () =>
  new PublicError("Alerte introuvable pour ce document.", 404);
const conflict = (message: string) => new PublicError(message, 409);
const changeKey = z.string().regex(/^[0-9a-f]{64}$/);
function hasChanges() {
  return !!requireLegi()
    .db.prepare("SELECT 1 FROM sqlite_master WHERE name='article_changes'")
    .get();
}

export function citationAlerts(): WatchAlert[] {
  currentAccess();
  if (!hasChanges()) return [];
  const corpus = requireLegi().db;
  if (!corpus.prepare("SELECT 1 FROM article_changes LIMIT 1").get()) return [];
  const changes =
    corpus.prepare(`SELECT change_id,export_date,previous_date,after_json IS NULL unavailable,
    json_extract(before_json,'$.title') title, json_extract(before_json,'$.num') num
    FROM article_changes WHERE article_id=? ORDER BY rowid DESC`);
  const decision = db.prepare(
    "SELECT data FROM legi_watch_decisions WHERE version_id=? AND change_id=?",
  );
  const alerts: WatchAlert[] = [];
  for (const draft of list<Draft>("drafts")) {
    if (!draft.matterId) continue;
    const ids = citedArticles(draft.html);
    if (!ids.length) continue;
    const head = draftVersions(draft.id)[0];
    const matter = get<Matter>("matters", draft.matterId);
    if (!head || !matter) continue;
    for (const articleId of ids) {
      for (const row of changes.all(articleId)) {
        const previous = decision.get(head.id, row.change_id);
        alerts.push({
          draftId: draft.id,
          versionId: head.id,
          versionNumber: head.number,
          document: draft.title,
          matterId: matter.id,
          matter: matter.title,
          articleId,
          reference: `${row.title}, article ${row.num || articleId}`,
          changeId: String(row.change_id),
          exportDate: String(row.export_date),
          previousDate: String(row.previous_date),
          unavailable: !!row.unavailable,
          decision: previous && JSON.parse(String(previous.data)),
        });
      }
    }
  }
  return alerts.sort(
    (a, b) =>
      Number(!!a.decision) - Number(!!b.decision) ||
      b.exportDate.localeCompare(a.exportDate) ||
      a.document.localeCompare(b.document),
  );
}

export function watchComparison(
  draftId: string,
  versionId: string,
  changeId: string,
): WatchComparison {
  const draft = get<Draft>("drafts", draftId);
  if (!draft?.matterId || !hasChanges()) throw missing();
  const head = draftVersions(draftId)[0];
  if (!head || head.id !== versionId)
    throw conflict(
      "Le document a changé. Actualisez la veille avant de poursuivre.",
    );
  const index = requireLegi();
  const corpus = index.db;
  const row = corpus.prepare(
    "SELECT * FROM article_changes WHERE article_id=? AND change_id=?",
  );
  for (const id of citedArticles(draft.html)) {
    const event = row.get(id, changeId);
    if (!event) continue;
    const exists = corpus.prepare("SELECT 1 FROM articles WHERE id=?");
    return {
      corpusRevision: index.status().indexedAt ?? "",
      before: {
        ...JSON.parse(String(event.before_json)),
        exportDate: event.previous_date,
      },
      after: event.after_json
        ? {
            ...JSON.parse(String(event.after_json)),
            exportDate: event.export_date,
          }
        : null,
      successors: (
        JSON.parse(String(event.successors)) as LegiArticle["versions"]
      ).map((v) => ({ ...v, available: !!exists.get(v.id) })),
    };
  }
  throw missing();
}

export function decideCitation(
  draftId: string,
  versionId: string,
  changeId: string,
  input: unknown,
): WatchDecision {
  const access = currentAccess(true);
  const fields = z
    .object({
      choice: z.string().max(30),
      applicableDate: z.iso.date(),
      reason: z.string().trim().min(1).max(4000),
      corpusRevision: z.string().max(40).optional(),
    })
    .parse(input);
  db.exec("BEGIN IMMEDIATE");
  try {
    const change = watchComparison(draftId, versionId, changeId);
    const stored = db
      .prepare(
        "SELECT data FROM legi_watch_decisions WHERE version_id=? AND change_id=?",
      )
      .get(versionId, changeId);
    if (stored) {
      const previous: WatchDecision = JSON.parse(String(stored.data));
      if (
        previous.choice !== fields.choice ||
        previous.applicableDate !== fields.applicableDate ||
        previous.reason !== fields.reason
      )
        throw conflict(
          "Une décision a déjà été consignée sur cette version. Actualisez la veille.",
        );
      db.exec("COMMIT");
      return previous;
    }
    const index = requireLegi();
    if (
      fields.choice.startsWith("LEGIARTI") &&
      fields.corpusRevision !== index.status().indexedAt
    )
      throw conflict(
        "Le corpus a changé. Rechargez la comparaison avant de retenir cette version.",
      );
    const selected =
      fields.choice === "previous"
        ? change.before
        : fields.choice === "current"
          ? change.after
          : change.successors.some((v) => v.available && v.id === fields.choice)
            ? index.article(fields.choice)
            : undefined;
    if (!selected?.exportDate)
      throw new PublicError(
        "Choisissez une version disponible pour cette alerte.",
        400,
      );
    const reviewer = String(
      db.prepare("SELECT name FROM users WHERE id=?").get(access.userId)!.name,
    );
    const decision: WatchDecision = {
      choice: fields.choice,
      applicableDate: fields.applicableDate,
      reason: fields.reason,
      reviewer,
      decidedAt: new Date().toISOString(),
    };
    db.prepare("INSERT INTO legi_watch_decisions VALUES(?,?,?)").run(
      versionId,
      changeId,
      JSON.stringify(decision),
    );
    // Keep an immutable copy in the existing per-version review history, including
    // when the document is superseded or the public index is later rebuilt.
    const review: SourceReview = {
      id: "watch-" + changeId,
      reference: legiReference(selected),
      url: selected.url,
      applicableDate: fields.applicableDate,
      officialCheckDate: "",
      conclusion: fields.reason,
      reviewer,
      reviewerId: access.userId,
      reviewedAt: decision.decidedAt,
      article: {
        id: selected.id,
        content: selected.content,
        nota: selected.nota,
        exportDate: selected.exportDate,
      },
    };
    db.prepare("INSERT INTO source_reviews VALUES(?,?,?)").run(
      versionId,
      review.id,
      JSON.stringify(review),
    );
    db.exec("COMMIT");
    return decision;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export const legiWatchApi = Router();
legiWatchApi.get("/", (_req, res) => res.json(citationAlerts()));
const path = "/:draft/:version/:change";
legiWatchApi.get(path, (req, res) =>
  res.json(
    watchComparison(
      z.uuid().parse(req.params.draft),
      z.uuid().parse(req.params.version),
      changeKey.parse(req.params.change),
    ),
  ),
);
legiWatchApi.post(path, (req, res) =>
  res.json(
    decideCitation(
      z.uuid().parse(req.params.draft),
      z.uuid().parse(req.params.version),
      changeKey.parse(req.params.change),
      req.body,
    ),
  ),
);
