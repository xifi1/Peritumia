import { degrees, PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type { Stamp } from "../shared/exhibit-stamp";
import { documentError } from "./document-zip";

// This runs inside the existing isolated document worker and never writes an original.
export async function stampPdf(bytes: Buffer, number: number, stamp: Stamp) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  if (!pdf.getPageCount() || pdf.getPageCount() > 150)
    throw documentError("Le PDF doit contenir de 1 à 150 pages.");
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const title = "PIÈCE N° " + number;
  const office = stamp.office.trim();
  try {
    font.encodeText(office);
  } catch {
    throw documentError(
      "La mention contient un caractère non pris en charge dans ce tampon.",
      400,
    );
  }
  const opacity = stamp.opacity / 100;
  const color = rgb(0.1, 0.25, 0.38);
  for (const page of pdf.getPages()) {
    const { x, y, width, height } = page.getCropBox();
    const angle = ((page.getRotation().angle % 360) + 360) % 360;
    if (angle % 90)
      throw documentError("Orientation de page non prise en charge.", 400);
    const w = angle % 180 ? height : width,
      h = angle % 180 ? width : height;
    if (w < 140 || h < 80)
      throw documentError("Page trop petite pour être tamponnée.", 400);
    const stampWidth = Math.min(168, w - 24),
      stampHeight = office ? 43 : 30;
    const left = stamp.position.endsWith("droite") ? w - stampWidth - 12 : 12;
    const bottom = stamp.position.startsWith("Haut")
      ? h - stampHeight - 12
      : 12;
    // PDF pages rotate clockwise on display. Map the visible crop box back to user space.
    function point(dx: number, dy: number) {
      const u = left + dx,
        v = bottom + dy;
      switch (angle) {
        case 90:
          return { x: x + width - v, y: y + u };
        case 180:
          return { x: x + width - u, y: y + height - v };
        case 270:
          return { x: x + v, y: y + height - u };
        default:
          return { x: x + u, y: y + v };
      }
    }
    const rotate = degrees(angle);
    page.drawRectangle({
      ...point(0, 0),
      width: stampWidth,
      height: stampHeight,
      rotate,
      borderColor: color,
      borderWidth: 1.6,
      borderOpacity: opacity,
    });
    function line(text: string, size: number, baseline: number) {
      const fontSize = Math.min(
        size,
        (stampWidth - 10) / font.widthOfTextAtSize(text, 1),
      );
      if (fontSize < 6)
        throw documentError(
          "Raccourcissez la mention du tampon pour qu’elle reste lisible.",
          400,
        );
      page.drawText(text, {
        ...point(
          (stampWidth - font.widthOfTextAtSize(text, fontSize)) / 2,
          baseline,
        ),
        font,
        size: fontSize,
        color,
        opacity,
        rotate,
      });
    }
    line(title, 14, office ? 22 : 10);
    if (office) line(office, 9, 7);
    if (!stamp.allPages) break;
  }
  const copy = Buffer.from(await pdf.save({ updateFieldAppearances: false }));
  if (copy.length > 24 * 1024 * 1024)
    throw documentError("La copie tamponnée dépasse 24 Mo.");
  return copy;
}
