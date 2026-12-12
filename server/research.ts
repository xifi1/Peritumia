import { PublicError } from "./public-error";
import { Router } from "express";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { Document, HeadingLevel, Paragraph, Packer } from "docx";
import { db, get } from "./store";
import { currentAccess } from "./access";
import { auditMatter, requireMatterExport, mayExport } from "./matter-policy";
import { retainedDecision } from "./judilibre-sources";
import { judilibreRevision } from "./judilibre";
import { judilibreIdSchema, type JudilibreHit } from "../shared/judilibre";
import { workbook } from "./review-export";
import {
  currencyColumn,
  findCell,
  monetaryValue,
  presetColumns,
  sampleStats,
  type ResearchSheet,
} from "../shared/research";
import { alertApi } from "./research-watch";
import { versionResearch } from "./research-citations";
export { startResearchTimer } from "./research-watch";

db.exec(`CREATE TABLE IF NOT EXISTS research_sheets(
  matter_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL, data TEXT NOT NULL)`);
const fail = (msg: string, status = 409) => new PublicError(msg, status);
const trim = (max: number) => z.string().trim().min(1).max(max);
const expected = { revision: z.number().int().min(0) };
const source = { id: judilibreIdSchema, token: z.uuid() };
const entry = {
  id: judilibreIdSchema,
  environment: z.enum(["sandbox", "production"]),
};
const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("add"), ...source }),
  z.strictObject({
    action: z.literal("column"),
    ...expected,
    title: trim(80),
    terms: trim(150),
  }),
  z.strictObject({ action: z.literal("drop"), ...expected, column: z.uuid() }),
  z.strictObject({ action: z.literal("remove"), ...expected, ...entry }),
  z.strictObject({
    action: z.literal("edit"),
    ...expected,
    ...entry,
    column: trim(40),
    value: trim(800),
    quote: trim(800),
    token: z.uuid().optional(),
  }),
]);
export function sheetFor(mid: string): ResearchSheet {
  const { role } = currentAccess();
  if (!get("matters", z.uuid().parse(mid)))
    throw fail("Dossier introuvable.", 404);
  const saved = db
    .prepare("SELECT * FROM research_sheets WHERE matter_id=?")
    .get(mid);
  return {
    revision: Number(saved?.revision ?? 0),
    ...(saved
      ? JSON.parse(String(saved.data))
      : { columns: presetColumns, rows: [] }),
    writable: role !== "reader",
    canExport: mayExport(mid),
  };
}
export function matterPrecedents(mid: string): JudilibreHit[] {
  return sheetFor(mid).rows.map((r) => r.hit);
}
const matches = (a: JudilibreHit, b: { id: string; environment?: string }) =>
  a.id === b.id && a.environment === b.environment;
export function changeSheet(mid: string, input: unknown) {
  const { userId } = currentAccess(true);
  const data = command.parse(input);
  const { columns, rows, revision } = sheetFor(mid);
  if (data.action !== "add" && revision !== data.revision)
    throw fail("Le tableau a changé. Actualisez-le.");
  switch (data.action) {
    case "add": {
      const {
        text,
        sourceToken: _,
        ...hit
      } = retainedDecision(data.id, data.token, judilibreRevision());
      if (rows.some((r) => matches(r.hit, hit)))
        throw fail("Cette décision figure déjà au tableau.");
      if (rows.length >= 50)
        throw fail("Le tableau contient déjà 50 décisions.");
      rows.unshift({
        hit,
        at: new Date().toISOString(),
        cells: Object.fromEntries(
          columns.map((c) => [c.id, findCell(text, c)]),
        ),
      });
      break;
    }
    case "column": {
      if (columns.length >= 12) throw fail("Douze colonnes au maximum.");
      if (
        columns.some(
          (c) => c.title.toLowerCase() === data.title.toLowerCase(),
        ) ||
        !data.terms.split(",").some((t) => t.trim())
      )
        throw fail("Vérifiez le titre et les expressions de recherche.", 400);
      const col = { id: randomUUID(), title: data.title, terms: data.terms };
      columns.push(col);
      for (const row of rows) row.cells[col.id] = findCell("", col);
      break;
    }
    case "drop": {
      if (!columns.some((c) => c.id === data.column))
        throw fail("Critère absent.");
      columns.splice(
        columns.findIndex((c) => c.id === data.column),
        1,
      );
      for (const row of rows) delete row.cells[data.column];
      break;
    }
    case "remove": {
      const i = rows.findIndex((r) => matches(r.hit, data));
      if (i < 0) throw fail("Décision absente.");
      rows.splice(i, 1);
      break;
    }
    case "edit": {
      const row = rows.find((r) => matches(r.hit, data));
      const col = columns.find((c) => c.id === data.column);
      if (!row || !col) throw fail("Case introuvable.");
      const old = row.cells[col.id];
      if (currencyColumn(col.id) && monetaryValue(data.value) == null)
        throw fail(
          "Saisissez un montant en euros sans espaces ni symbole.",
          400,
        );
      let offset = old.offset;
      if (data.token) {
        const d = retainedDecision(data.id, data.token, judilibreRevision());
        offset = d.text.indexOf(data.quote);
        if (!matches(d, row.hit) || offset < 0)
          throw fail("Extrait introuvable dans cette décision.");
      } else if (!old.quote || data.quote !== old.quote)
        throw fail("Rouvrez la décision pour vérifier le nouvel extrait.");
      const reviewer = String(
        db.prepare("SELECT name FROM users WHERE id=?").get(userId)?.name ??
          "Membre de l’espace",
      );
      row.cells[col.id] = {
        offset,
        value: data.value,
        quote: data.quote,
        reviewer,
        at: new Date().toISOString(),
      };
      break;
    }
  }
  db.prepare(
    "INSERT INTO research_sheets VALUES(?,?,?) ON CONFLICT(matter_id) DO UPDATE SET revision=excluded.revision,data=excluded.data",
  ).run(mid, revision + 1, JSON.stringify({ columns, rows }));
  auditMatter(
    mid,
    "Tableau de jurisprudence · " +
      {
        add: "décision retenue",
        edit: "case relue",
        remove: "décision retirée",
        column: "critère ajouté",
        drop: "critère retiré",
      }[data.action],
  );
  return sheetFor(mid);
}
const label = (hit: JudilibreHit) =>
  (hit.environment === "sandbox" ? "ESSAI · " : "") + hit.title;
export async function researchExport(
  sheet: ResearchSheet,
  format: "xlsx" | "docx",
) {
  const { rows, columns } = sheet;
  const stats = columns
    .filter((c) => currencyColumn(c.id))
    .map(
      (c) =>
        c.title +
        " · " +
        sampleStats(
          rows.filter((r) => r.hit.environment === "production"),
          c.id,
        ),
    );
  const details = rows.flatMap((r) =>
    columns.map((c) => {
      const cell = r.cells[c.id];
      return [
        label(r.hit) + "\n" + r.hit.url + "\nConsultation du " + r.at,
        c.title,
        cell.value || "Non relevé",
        cell.quote
          ? cell.quote + " (position " + (cell.offset + 1) + ")"
          : "Aucun extrait",
        cell.at ? cell.reviewer + " · " + cell.at : "À vérifier",
      ];
    }),
  );
  if (format === "xlsx")
    return workbook(
      [
        [
          "Décision",
          "Date",
          "Chambre",
          "Solution",
          ...columns.map((c) => c.title),
        ],
        ...rows.map((r) => [
          label(r.hit),
          r.hit.date,
          r.hit.chamber || "",
          r.hit.solution || "",
          ...columns.map((c) => r.cells[c.id].value || "Non relevé"),
        ]),
      ],
      [
        ["Décision", "Critère", "Réponse", "Source", "Validation"],
        ...details,
        ...stats.map((s) => [s]),
      ],
    );
  return Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph({
              text: "Comparatif de jurisprudence",
              heading: HeadingLevel.TITLE,
            }),
            new Paragraph(
              "Échantillon sélectionné uniquement. Statistiques sur les montants validés. Contrôler chaque proposition avant de la citer.",
            ),
            ...stats.map((s) => new Paragraph(s)),
            ...details.flatMap(([source, title, answer, quote, state]) => [
              new Paragraph({ text: title, heading: HeadingLevel.HEADING_2 }),
              ...source.split("\n").map((t) => new Paragraph(t)),
              new Paragraph(answer),
              new Paragraph(quote),
              new Paragraph(state),
            ]),
          ],
        },
      ],
    }),
  );
}
export const researchApi = Router();
researchApi.use(alertApi, versionResearch);
const path = "/:mid/research";
researchApi.get(path, (req, res) => res.json(sheetFor(req.params.mid)));
researchApi.post(path, (req, res) =>
  res.json(changeSheet(req.params.mid, req.body)),
);
researchApi.post(path + "/export", async (req, res) => {
  const mid = z.uuid().parse(req.params.mid);
  const { revision, format, ids } = z
    .strictObject({
      ...expected,
      ids: z.array(z.string().max(48)).min(1).max(50),
      format: z.enum(["xlsx", "docx"]),
    })
    .parse(req.body);
  const sheet = sheetFor(mid);
  sheet.rows = sheet.rows.filter((r) =>
    ids.includes(r.hit.environment + ":" + r.hit.id),
  );
  if (sheet.revision !== revision || sheet.rows.length !== ids.length)
    throw fail("Actualisez le tableau avant export.");
  if (!sheet.canExport) throw fail("Export non autorisé.", 403);
  const bytes = await researchExport(sheet, format);
  if (sheetFor(mid).revision !== revision)
    throw fail("Le tableau a changé pendant l’export.");
  requireMatterExport(mid);
  res.attachment("jurisprudence." + format).send(bytes);
});
