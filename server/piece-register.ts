import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  WidthType,
} from "docx";
import type { Matter, Piece } from "../src/types";

export function pieceRegister(matter: Matter, pieces: Piece[]) {
  const rows = [
    ["N°", "Libellé", "Date de la pièce", "Fichier source"],
    ...pieces
      .filter((piece) => !piece.opponentNumber)
      .sort((a, b) => a.number! - b.number!)
      .map((piece) => [
        String(piece.number),
        piece.label || piece.name,
        piece.date ? piece.date.split("-").reverse().join("/") : "—",
        piece.name,
      ]),
  ];
  return Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph({
              text: "Bordereau de pièces",
              heading: HeadingLevel.TITLE,
            }),
            new Paragraph(matter.title),
            new Paragraph([matter.reference, matter.client].join(" · ")),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: rows.map(
                (cells, index) =>
                  new TableRow({
                    tableHeader: index === 0,
                    children: cells.map(
                      (text) =>
                        new TableCell({ children: [new Paragraph(text)] }),
                    ),
                  }),
              ),
            }),
          ],
        },
      ],
    }),
  );
}
