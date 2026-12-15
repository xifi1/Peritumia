import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Draft, Matter } from "../src/types";
import { currentAccess } from "./access";
import { auditMatter, mayExport } from "./matter-policy";
import { PublicError } from "./public-error";
import { db, draftVersions, get, writeDraft } from "./store";

export { isInternalDocument } from "./store";

const copy = z.strictObject({
  versionId: z.uuid(),
  title: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine((t) => !/^Note interne · /i.test(t)),
  recipient: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[^\r\n]+$/),
  text: z.string().trim().min(1).max(100000),
  reviewed: z.literal(true),
});

// Rebuild from deliberately selected plain text. No inherited Word package,
// hidden annotations, metadata, history, sharing grants or approvals.
export function createReviewedCopy(sourceId: string, raw: unknown): Draft {
  currentAccess(true);
  const input = copy.parse(raw);
  db.exec("BEGIN IMMEDIATE");
  try {
    const source = get<Draft>("drafts", sourceId);
    if (!source?.internalOnly)
      throw new PublicError("Note interne introuvable.", 404);
    const mid = source.matterId;
    const matter = mid && get<Matter>("matters", mid);
    if (!matter || matter.closedAt || !mayExport(mid))
      throw new PublicError(
        "Ouvrez un dossier actif dont vous pouvez préparer la remise.",
        403,
      );
    const head = draftVersions(sourceId)[0];
    if (head?.id !== input.versionId)
      throw new PublicError(
        "La note a changé. Relisez la version enregistrée.",
        409,
      );

    const escaped = input.text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
    const draft: Draft = {
      id: randomUUID(),
      matterId: mid,
      updatedAt: new Date().toISOString(),
      title: input.title,
      html: "<p>" + escaped.replace(/\r\n?|\n/g, "</p><p>") + "</p>",
    };
    writeDraft(draft);
    auditMatter(
      mid,
      `Copie relue pour ${input.recipient} · note ${sourceId} · version ${head.number} (${head.id}) · nouveau projet ${draft.id}`,
    );
    db.exec("COMMIT");
    return draft;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
