import JSZip from "jszip";
import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  HeadingLevel,
} from "docx";
import type { Matter } from "../src/types";
import {
  cellStates,
  isRule,
  ruleLabels,
  ruleMatch,
  type ReviewSheet,
  type ReviewColumn,
  type ReviewRow,
} from "../shared/document-review";

const title = (row: ReviewRow) =>
  [row.number ? "Pièce " + row.number : "", row.name]
    .filter(Boolean)
    .join(" · ");
const pages = (row: ReviewRow) =>
  row.read + "/" + row.total + " pages ou blocs avec texte";
function detail(row: ReviewRow, column: ReviewColumn) {
  const cell = row.results[column.id];
  const hit = cell.findings[cell.selected];
  const gap = isRule(column) ? ruleLabels[ruleMatch(column, cell)] : "";
  const expected = isRule(column)
    ? "Attendu · " +
      column.preferred +
      (column.fallback ? " · Repli · " + column.fallback : "")
    : "";
  const decisions = [cell.request, cell.decision].flatMap((d) =>
    d ? [d.name + " · " + d.at + (d.note ? " · " + d.note : "")] : [],
  );
  return [
    column.title,
    cell.answer || "Non déterminé",
    hit ? "p. " + hit.page + " · " + hit.quote : "Aucun extrait associé",
    [cellStates[cell.state], gap, expected, ...decisions]
      .filter(Boolean)
      .join("\n"),
  ];
}

function safe(s: string) {
  return s.replace(
    /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,
    "�",
  );
}
function xml(s: string) {
  return safe(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
// Literal inline strings keep user text (including leading '=') out of formula cells.
function worksheet(rows: string[][], widths: number[]) {
  const columns = widths
    .map(
      (w, i) =>
        '<col min="' +
        (i + 1) +
        '" max="' +
        (i + 1) +
        '" width="' +
        w +
        '" customWidth="1"/>',
    )
    .join("");
  const lines = rows
    .map(
      (row, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        row
          .map(
            (v, j) =>
              '<c r="' +
              String.fromCharCode(65 + j) +
              (i + 1) +
              '" s="' +
              (i ? 1 : 2) +
              '" t="inlineStr"><is><t xml:space="preserve">' +
              xml(v) +
              "</t></is></c>",
          )
          .join("") +
        "</row>",
    )
    .join("");
  return (
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
    columns +
    "</cols><sheetData>" +
    lines +
    '</sheetData><autoFilter ref="A1:' +
    String.fromCharCode(64 + widths.length) +
    rows.length +
    '"/></worksheet>'
  );
}
export function workbook(summary: string[][], sources: string[][]) {
  const file = new JSZip();
  const rels =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  file.file(
    "[Content_Types].xml",
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  </Types>`,
  );
  file.file(
    "_rels/.rels",
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rels}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  file.file(
    "xl/workbook.xml",
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rels}"><sheets><sheet name="Revue interne" sheetId="1" r:id="rId1"/><sheet name="Sources et validations" sheetId="2" r:id="rId2"/></sheets></workbook>`,
  );
  file.file(
    "xl/_rels/workbook.xml.rels",
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rels}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rels}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${rels}/styles" Target="styles.xml"/></Relationships>`,
  );
  file.file(
    "xl/styles.xml",
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
    <fonts count="2">
      <font><sz val="11"/><color rgb="FF252522"/><name val="Calibri"/></font>
      <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    </fonts>
    <fills count="3">
      <fill><patternFill patternType="none"/></fill>
      <fill><patternFill patternType="gray125"/></fill>
      <fill><patternFill patternType="solid"><fgColor rgb="FF343432"/><bgColor indexed="64"/></patternFill></fill>
    </fills>
    <borders count="1"><border/></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="3">
      <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
      <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
      <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1" applyFont="1" applyFill="1"><alignment vertical="center" wrapText="1"/></xf>
    </cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`,
  );
  file.file(
    "xl/worksheets/sheet1.xml",
    worksheet(
      summary,
      summary[0].map((_, i) => (i === 0 ? 36 : 30)),
    ),
  );
  file.file(
    "xl/worksheets/sheet2.xml",
    worksheet(sources, [38, 24, 30, 70, 55]),
  );
  return file.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
export async function exportReview(
  matter: Matter,
  sheet: ReviewSheet,
  format: "xlsx" | "docx",
) {
  const columns = [...sheet.columns, ...sheet.rules];
  const headers = [
    "Critère",
    "Réponse",
    "Extrait examiné",
    "État et relecture",
  ];
  if (format === "xlsx")
    return workbook(
      [
        [
          matter.reference + " · Pièce",
          "Couverture",
          ...columns.map((c) => c.title),
        ],
        ...sheet.rows.map((r) => [
          title(r),
          pages(r),
          ...columns.map((c) => r.results[c.id].answer || "Non déterminé"),
        ]),
      ],
      [
        ["Pièce", ...headers],
        ...sheet.rows.flatMap((r) =>
          columns.map((c) => [title(r), ...detail(r, c)]),
        ),
      ],
    );
  return Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph({
              text: "Revue documentaire · Usage interne",
              heading: HeadingLevel.TITLE,
            }),
            new Paragraph(safe(matter.reference + " · " + matter.title)),
            new Paragraph(
              "Les suggestions et les résultats sans extrait nécessitent une vérification des originaux.",
            ),
            ...sheet.rows.flatMap((row) => [
              new Paragraph({
                text: safe(title(row)),
                heading: HeadingLevel.HEADING_2,
              }),
              new Paragraph(pages(row)),
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [headers, ...columns.map((c) => detail(row, c))].map(
                  (line, i) =>
                    new TableRow({
                      tableHeader: i === 0,
                      children: line.map(
                        (v) =>
                          new TableCell({
                            children: safe(v)
                              .split("\n")
                              .map(
                                (t) =>
                                  new Paragraph({
                                    children: [
                                      new TextRun({
                                        text: t,
                                        bold: !i,
                                        size: 19,
                                      }),
                                    ],
                                  }),
                              ),
                          }),
                      ),
                    }),
                ),
              }),
            ]),
          ],
        },
      ],
    }),
  );
}
