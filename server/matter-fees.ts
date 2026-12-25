import { PublicError } from "./public-error";
import { consumeInputDraft, inputDraftRevision } from "./input-drafts";
import {
  checkReceipt,
  receiptSchema,
  correctionSchema,
  trialReceipts,
  requireTrialReceipts,
} from "./receipt";
import { dayInParis } from "../shared/prebilling";
import { auditMatter, mayExport, requireMatterExport } from "./matter-policy";
import { Router } from "express";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { z } from "zod";
import { currentAccess } from "./access";
import { db, get } from "./store";
import {
  billing,
  changeBilling,
  checkLockedLines,
  lockedFeeIds,
  prebillCsv,
} from "./prebilling";
import type { Matter } from "../src/types";
import { invalidWordCharacter } from "../shared/workflows";
import {
  emptyStatement,
  feeDate,
  feeKinds,
  feeLabels,
  formatFee,
  orderedFees,
  totalProvisions,
  type FeeStatement,
} from "../shared/matter-fees";

db.exec(`CREATE TABLE IF NOT EXISTS matter_fees (
  matter_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  content TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS advance_corrections (
 matter_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 content TEXT NOT NULL
)`);

const plain = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((t) => !invalidWordCharacter.test(t));
const entry = z
  .object({
    id: z.uuid(),
    kind: z.enum(feeKinds),
    label: plain(1000).refine((t) => t.length > 0),
    date: z.iso.date(),
    cents: z.number().int().min(0).max(99999999999).nullable(),
    approval: plain(400),
    receipt: receiptSchema.optional(),
  })
  .refine((e) => !e.receipt || e.kind === "advance")
  .refine((e) => e.kind !== "advance" || (e.cents !== null && e.cents > 0))
  .refine((e) => (e.kind === "agreed" ? !!e.approval : !e.approval));

const update = z.object({
  correction: correctionSchema.optional(),
  inputDraft: inputDraftRevision
    .extend({ lineId: z.uuid().optional() })
    .optional(),
  expected: z.number().int().nonnegative(),
  content: z.object({
    scope: plain(4000),
    terms: plain(2000),
    convention: plain(400),
    entries: z
      .array(entry)
      .max(1000)
      .refine((items) => new Set(items.map((i) => i.id)).size === items.length),
  }),
});
function requireMatter(id: string) {
  const matter = get<Matter>("matters", id);
  if (!matter) throw new PublicError("Dossier introuvable.", 404);
  return matter;
}
export function feeStatement(id: string): FeeStatement {
  requireMatter(id);
  const row = db
    .prepare("SELECT content, revision FROM matter_fees WHERE matter_id=?")
    .get(id);
  return row
    ? { ...JSON.parse(String(row.content)), revision: Number(row.revision) }
    : emptyStatement();
}
export function saveFeeStatement(id: string, input: unknown): FeeStatement {
  currentAccess(true);
  const { expected, content, correction, inputDraft } = update.parse(input);
  db.exec("SAVEPOINT fee_statement");
  try {
    const { revision, ...old } = feeStatement(id);
    const encoded = JSON.stringify(content);
    const unchanged = JSON.stringify(old) === encoded;
    if (expected + 1 === revision && unchanged) {
      db.exec("RELEASE fee_statement");
      return { ...content, revision };
    }
    if (expected !== revision)
      throw new PublicError(
        "Un autre membre a modifié le relevé. Rechargez-le avant de reprendre la modification.",
        409,
      );
    if (inputDraft) {
      const { lineId } = inputDraft;
      // Only the edited line may differ. Derive the draft key from the
      // original statement, including when removing an existing line.
      const existing = old.entries.some((e) => e.id === lineId);
      const others = (entries: typeof old.entries) =>
        JSON.stringify(entries.filter((e) => e.id !== lineId));
      if (
        others(old.entries) !== others(content.entries) ||
        (lineId &&
          ((!existing && !content.entries.some((e) => e.id === lineId)) ||
            old.scope !== content.scope ||
            old.terms !== content.terms ||
            old.convention !== content.convention))
      )
        throw new PublicError("La saisie ne correspond pas au relevé.");
      const key = !lineId
        ? "fees-mission"
        : existing
          ? "fees-" + lineId
          : "fees-entry";
      consumeInputDraft(key, id, inputDraft.revision, inputDraft);
    }
    if (unchanged) {
      db.exec("RELEASE fee_statement");
      return { ...content, revision };
    }
    const previous = old.entries.filter((e) => e.kind === "advance");
    const advances = content.entries.filter((e) => e.kind === "advance");
    const oldById = new Map(previous.map((e) => [e.id, JSON.stringify(e)]));
    const newById = new Map(advances.map((e) => [e.id, JSON.stringify(e)]));
    const changed = previous.filter(
      (e) => newById.get(e.id) !== oldById.get(e.id),
    );
    const added = advances.filter(
      (e) => newById.get(e.id) !== oldById.get(e.id),
    );
    if (changed.length || added.length) {
      requireTrialReceipts();
      const matter = requireMatter(id);
      if (matter.closedAt)
        throw new PublicError("Le dossier est clôturé.", 409);
      for (const row of added) {
        checkReceipt(row.receipt, matter.client);
        if (row.date > dayInParis())
          throw new PublicError(
            "Vérifiez la date de réception de la provision.",
          );
      }
      for (const row of changed) {
        if (!correction)
          throw new PublicError(
            "Précisez le motif et la référence comptable de la correction.",
          );
        db.prepare("INSERT INTO advance_corrections VALUES(?,?)").run(
          id,
          JSON.stringify({
            ...correction,
            previous: row,
            by: currentAccess().userId,
            at: new Date().toISOString(),
          }),
        );
      }
      auditMatter(
        id,
        changed.length
          ? "Correction d’une provision fictive"
          : "Provision fictive enregistrée",
      );
    }
    checkLockedLines(id, old.entries, content.entries);
    db.prepare(
      `INSERT INTO matter_fees VALUES (?, ?, ?)
      ON CONFLICT(matter_id) DO UPDATE SET revision=excluded.revision, content=excluded.content`,
    ).run(id, revision + 1, encoded);
    db.exec("RELEASE fee_statement");
    return { ...content, revision: revision + 1 };
  } catch (error) {
    db.exec("ROLLBACK TO fee_statement; RELEASE fee_statement");
    throw error;
  }
}
function paragraphs(text: string) {
  return text.split(/\r?\n/).map((line) => new Paragraph(line));
}
export function feeStatementWord(matter: Matter, statement: FeeStatement) {
  const title = (text: string) =>
    new Paragraph({ text, heading: HeadingLevel.HEADING_2 });
  const children = [
    new Paragraph({
      text: "Relevé d’activité · diligences et honoraires",
      heading: HeadingLevel.TITLE,
    }),
    new Paragraph(
      "Ce relevé ne vaut ni facture ni compte définitif. Il ne présente pas les règlements de factures ni le solde. Pour le détail des sommes reçues et de leur affectation, consultez le compte distinct établi par le cabinet avant tout règlement définitif.",
    ),
    new Paragraph(matter.title),
    new Paragraph(
      [matter.reference, matter.client].filter(Boolean).join(" · "),
    ),
  ];
  if (statement.scope)
    children.push(title("Mission convenue"), ...paragraphs(statement.scope));
  if (statement.convention)
    children.push(new Paragraph("Convention · " + statement.convention));
  if (statement.terms)
    children.push(
      title("Conditions d’honoraires"),
      ...paragraphs(statement.terms),
    );
  for (const kind of feeKinds) {
    const items = orderedFees(statement.entries.filter((e) => e.kind === kind));
    if (!items.length) continue;
    children.push(title(feeLabels[kind]));
    for (const item of items) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ bold: true, text: feeDate(item.date) }),
            new TextRun(
              item.cents === null ? "" : " · " + formatFee(item.cents) + " TTC",
            ),
          ],
        }),
        ...paragraphs(item.label),
      );
      if (item.approval)
        children.push(...paragraphs("Accord du client · " + item.approval));
    }
    if (kind === "advance")
      children.push(
        new Paragraph(
          "Total des provisions reçues · " +
            formatFee(totalProvisions(items)) +
            " TTC",
        ),
      );
  }
  return Packer.toBuffer(new Document({ sections: [{ children }] }));
}
export const feeApi = Router();
feeApi.get("/:id/fees/prebilling", (req, res) =>
  res.json(billing(req.params.id, feeStatement(req.params.id))),
);
feeApi.post("/:id/fees/prebilling", (req, res) =>
  res.json(changeBilling(req.params.id, feeStatement, req.body)),
);
feeApi.get("/:id/fees/prebilling/:batch/export", (req, res) => {
  requireMatter(req.params.id);
  const csv = prebillCsv(req.params.id, req.params.batch);
  res.attachment("prefacturation.csv").type("text/csv").send(csv);
});
function activity(id: string, statement: FeeStatement) {
  return {
    ...statement,
    mayExport: mayExport(id),
    lockedEntryIds: [...lockedFeeIds(id)],
    trialReceipts: trialReceipts(),
    corrections: db
      .prepare(
        "SELECT content FROM advance_corrections WHERE matter_id=? ORDER BY rowid DESC",
      )
      .all(id)
      .map((r) => JSON.parse(String(r.content))),
  };
}
feeApi.get("/:id/fees", (req, res) =>
  res.json(activity(req.params.id, feeStatement(req.params.id))),
);
feeApi.post("/:id/fees", (req, res) =>
  res.json(activity(req.params.id, saveFeeStatement(req.params.id, req.body))),
);
feeApi.get("/:id/fees.docx", async (req, res) => {
  const matter = requireMatter(req.params.id);
  const statement = feeStatement(matter.id);
  const doc = await feeStatementWord(matter, statement);
  requireMatter(matter.id);
  requireMatterExport(req.params.id);
  res
    .attachment(`releve-honoraires-${matter.reference || matter.id}.docx`)
    .send(doc);
});
