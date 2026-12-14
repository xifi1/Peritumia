import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { DomUtils, parseDocument } from "htmlparser2";
import { PublicError } from "./public-error";

// No PDF upload: only generate from the immutable Word snapshot already shared.
// Plain-text rendering is deliberately limited to simple paragraphs. Display
// and sign the very same bytes, independently from the editable Word original.
export async function signaturePdf(
  html: string,
  version: number,
  wordText?: string,
) {
  const unsupported = () =>
    new PublicError(
      "La signature locale accepte les textes simples. Vérifiez les tableaux, listes, images, révisions et caractères spéciaux ou utilisez un prestataire externe.",
      422,
    );
  if (
    /<(?:table|img|ol|ul|li|svg|del|ins|s|strike|script|style|iframe|object|video|math|sup|sub)\b|(?:display\s*:\s*none|line-through|visibility\s*:\s*hidden)/iu.test(
      html,
    )
  )
    throw unsupported();
  const text = DomUtils.innerText(
    parseDocument(
      html.replace(/<br\b[^>]*>|<\/(?:p|h[1-6]|div|blockquote)>/gi, "$&\n"),
    ).children,
  )
    .normalize("NFC")
    .replace(/[\u00a0\u202f\t]/g, " ")
    .replace(/\r\n?/g, "\n")
    .trim();
  const normalize = (s: string) =>
    s.normalize("NFC").replace(/\s+/gu, " ").trim();
  if (
    !text ||
    text.length > 200000 ||
    /\{\{|\}\}/.test(text) ||
    (wordText !== undefined && normalize(text) !== normalize(wordText))
  )
    throw unsupported();
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const font = await pdf.embedFont(StandardFonts.TimesRoman);
  try {
    font.encodeText(text.replace(/\n/g, ""));
  } catch {
    throw unsupported();
  }
  let y = 0;
  let page: ReturnType<typeof pdf.addPage>;
  function draw(line: string) {
    if (y < 65) {
      if (pdf.getPageCount() >= 150) throw unsupported();
      page = pdf.addPage([595, 842]);
      page.drawText(
        "Version " + version + "   /   Page " + pdf.getPageCount(),
        {
          x: 54,
          y: 32,
          font,
          size: 10,
          color: rgb(0.35, 0.35, 0.35),
        },
      );
      y = 785;
    }
    page.drawText(line, { x: 54, y, font, size: 12 });
    y -= 17;
  }
  for (const block of text.split("\n")) {
    let line = "";
    for (const word of block.trim().split(/ +/)) {
      if (word.length > 120 || font.widthOfTextAtSize(word, 12) > 480)
        throw unsupported();
      const next = line ? line + " " + word : word;
      if (font.widthOfTextAtSize(next, 12) > 480) {
        draw(line);
        line = word;
      } else line = next;
    }
    if (line) draw(line);
    y -= 7;
  }
  return Buffer.from(await pdf.save());
}
