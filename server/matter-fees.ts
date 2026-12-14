import { PublicError } from "./public-error";
import { requireMatterExport } from "./matter-policy";
import { Router } from "express";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { z } from "zod";
import { currentAccess } from "./access";
import { db, get } from "./store";
import {
  billing,
  changeBilling,
  checkLockedLines,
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
  })
  .refine((e) => e.kind !== "advance" || (e.cents !== null && e.cents > 0))
  .refine((e) => (e.kind === "agreed" ? !!e.approval : !e.approval));

const update = z.object({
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
  const { expected, content } = update.parse(input);
  db.exec("SAVEPOINT fee_statement");
  try {
    const { revision, ...old } = feeStatement(id);
    const encoded = JSON.stringify(content);
    if (
      (expected === revision || expected + 1 === revision) &&
      JSON.stringify(old) === encoded
    ) {
      db.exec("RELEASE fee_statement");
      return { ...content, revision };
    }
    if (expected !== revision)
      throw new PublicError(
        "Un autre membre a modifié le relevé. Rechargez-le avant de reprendre la modification.",
        409,
      );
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
      text: "Relevé de diligences et d’honoraires",
      heading: HeadingLevel.TITLE,
    }),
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
feeApi.get("/:id/fees", (req, res) => res.json(feeStatement(req.params.id)));
feeApi.post("/:id/fees", (req, res) =>
  res.json(saveFeeStatement(req.params.id, req.body)),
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
