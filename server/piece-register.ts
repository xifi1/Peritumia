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
import { communicationLabel } from "../shared/matter-delivery";
import { PublicError } from "./public-error";

export function pieceRegister(matter: Matter, pieces: Piece[]) {
  if (
    !pieces.length ||
    pieces.some(
      (p) =>
        p.matterId !== matter.id || p.opponentNumber || !communicationLabel(p),
    )
  )
    throw new PublicError(
      "Choisissez des pièces communicables du cabinet.",
      409,
    );
  const rows = [
    ["N°", "Libellé", "Date de la pièce"],
    ...pieces
      .slice()
      .sort((a, b) => a.number! - b.number!)
      .map((piece) => [
        String(piece.number),
        communicationLabel(piece)!,
        piece.date ? piece.date.split("-").reverse().join("/") : "—",
      ]),
  ];
  return Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph({
              text: "Bordereau de pièces · Projet à finaliser",
              heading: HeadingLevel.TITLE,
            }),
            new Paragraph(
              "Avant la communication relevant du RIN, vérifiez la numérotation et le cachet sur les pièces, puis datez et signez le bordereau.",
            ),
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
