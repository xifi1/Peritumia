import { z } from "zod";
import { currentAccess } from "./access";
import { db, getDraftVersion } from "./store";
import { legiId, requireLegi } from "./legi-index";
import { legiExportDate, legiReference } from "../shared/legi";
import type { SourceReview } from "../shared/source-reviews";

db.exec(`CREATE TABLE IF NOT EXISTS source_reviews(
  version_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(version_id,id)
)`);
export const citedArticles = (html: string) => [
  ...new Set(html.match(/\bLEGIARTI\d{12}\b/g) ?? []),
];
export function reviewsForVersion(
  draftId: string,
  versionId: string,
): SourceReview[] {
  if (!getDraftVersion(draftId, versionId))
    throw Object.assign(new Error("Version introuvable."), { status: 404 });
  return db
    .prepare(
      "SELECT data FROM source_reviews WHERE version_id=? ORDER BY rowid DESC",
    )
    .all(versionId)
    .map((row) => JSON.parse(String(row.data)));
}
const sourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("legi"), id: legiId }),
  z.object({
    kind: z.literal("other"),
    reference: z.string().trim().min(1).max(500),
    url: z.url({ protocol: /^https$/ }).max(2048),
  }),
]);
export function recordReview(
  draftId: string,
  versionId: string,
  input: unknown,
) {
  const access = currentAccess(true);
  const version = getDraftVersion(draftId, versionId);
  if (!version)
    throw Object.assign(new Error("Version introuvable."), { status: 404 });
  const data = z
    .object({
      id: z.uuid(),
      source: sourceSchema,
      applicableDate: z.iso.date(),
      officialCheckDate: z.union([z.iso.date(), z.literal("")]),
      conclusion: z.string().trim().min(1).max(4000),
    })
    .parse(input);
  const existing = db
    .prepare("SELECT data FROM source_reviews WHERE version_id=? AND id=?")
    .get(versionId, data.id);
  if (existing) {
    const saved: SourceReview = JSON.parse(String(existing.data));
    const sameSource =
      data.source.kind === "legi"
        ? saved.article?.id === data.source.id
        : !saved.article &&
          saved.reference === data.source.reference &&
          saved.url === data.source.url;
    if (
      saved.reviewerId === access.userId &&
      sameSource &&
      saved.applicableDate === data.applicableDate &&
      saved.officialCheckDate === data.officialCheckDate &&
      saved.conclusion === data.conclusion
    )
      return saved;
    throw Object.assign(
      new Error("Une autre relecture utilise déjà cet identifiant."),
      { status: 409 },
    );
  }
  let reference: string, url: string, article: SourceReview["article"];
  if (data.source.kind === "legi") {
    if (!citedArticles(version.draft.html).includes(data.source.id))
      throw new Error("Cette référence ne figure pas dans la version choisie.");
    const a = requireLegi().article(data.source.id);
    reference = legiReference(a);
    url = a.url;
    article = {
      id: a.id,
      content: a.content,
      nota: a.nota,
      exportDate: a.exportDate ?? legiExportDate,
    };
  } else {
    reference = data.source.reference;
    url = data.source.url;
  }
  const reviewer = String(
    db.prepare("SELECT name FROM users WHERE id=?").get(access.userId)!.name,
  );
  const review: SourceReview = {
    id: data.id,
    reference,
    url,
    article,
    applicableDate: data.applicableDate,
    officialCheckDate: data.officialCheckDate,
    conclusion: data.conclusion,
    reviewer,
    reviewedAt: new Date().toISOString(),
    reviewerId: access.userId,
  };
  db.prepare("INSERT INTO source_reviews VALUES(?,?,?)").run(
    versionId,
    review.id,
    JSON.stringify(review),
  );
  return review;
}
