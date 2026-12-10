import { createRequire } from "node:module";
import { GlobalFonts, PDFDocument } from "@napi-rs/canvas";
import { feeDate } from "../shared/matter-fees";
import {
  resolutionOptions,
  type ResolutionSheet,
} from "../shared/matter-practice";
import type { Matter } from "../src/types";

const resolveFont = createRequire(import.meta.url).resolve;
for (const [weight, family] of [
  [400, "PeritumiaRegular"],
  [600, "PeritumiaSemibold"],
] as const) {
  GlobalFonts.registerFromPath(
    resolveFont(
      `@fontsource/dm-sans/files/dm-sans-latin-${weight}-normal.woff2`,
    ),
    family,
  );
}

export function resolutionPdf(matter: Matter, sheet: ResolutionSheet): Buffer {
  const title = "Options pour votre dossier";
  const pdf = new PDFDocument({ title, creator: "Peritumia" });
  const ctx = pdf.beginPage(595, 842);
  const inline = (text: string) => text.replace(/\s+/gu, " ").trim();
  const blocks = [
    {
      label: "Dossier",
      text: inline(
        [matter.reference, matter.title].filter(Boolean).join(" · "),
      ),
    },
    { label: "Votre objectif", text: inline(sheet.objective) },
    ...sheet.options.map((option) => ({
      label: resolutionOptions[option.kind],
      text: [
        inline(option.description),
        "Coût estimé · " + (inline(option.cost) || "À préciser"),
        "Délai estimé · " + (inline(option.duration) || "À préciser"),
      ]
        .filter(Boolean)
        .join("\n"),
    })),
    {
      label: "Choix du client",
      text: sheet.choice ? resolutionOptions[sheet.choice] : "En réflexion",
    },
    {
      label: "Prochaine démarche",
      text: [
        inline(sheet.nextAction) || "À convenir",
        sheet.reviewOn && "Date prévue · " + feeDate(sheet.reviewOn),
      ]
        .filter(Boolean)
        .join("\n"),
    },
  ];
  const width = 507;
  function wrap(text: string) {
    const lines: string[] = [];
    for (const para of text.split(/\n/).filter(Boolean)) {
      let line = "";
      for (const word of para.trim().split(/\s+/)) {
        const joined = line ? line + " " + word : word;
        if (ctx.measureText(joined).width <= width) {
          line = joined;
          continue;
        }
        if (line) lines.push(line);
        line = "";
        for (const char of word) {
          if (line && ctx.measureText(line + char).width > width) {
            lines.push(line);
            line = "";
          }
          line += char;
        }
      }
      if (line) lines.push(line);
    }
    return lines;
  }
  ctx.fillStyle = "#183e38";
  ctx.font = "23px PeritumiaSemibold";
  ctx.fillText(title, 44, 58);
  ctx.fillRect(44, 72, width, 1);
  // Size the complete sheet before drawing so the exported page retains every option.
  let size = 12;
  let sections: { label: string; lines: string[] }[];
  while (true) {
    ctx.font = size + "px PeritumiaRegular";
    sections = blocks.map((b) => ({ label: b.label, lines: wrap(b.text) }));
    const height = sections.reduce(
      (n, s) => n + 21 + (s.lines.length + 1) * size * 1.38,
      0,
    );
    if (height <= 705 || size <= 7) break;
    size -= 0.5;
  }
  let y = 98;
  for (const section of sections) {
    ctx.font = size + 1 + "px PeritumiaSemibold";
    ctx.fillStyle = "#265b4e";
    ctx.fillText(section.label, 44, y);
    ctx.font = size + "px PeritumiaRegular";
    ctx.fillStyle = "#202d29";
    for (const line of section.lines) {
      y += size * 1.38;
      ctx.fillText(line, 44, y);
    }
    y += size * 1.38 + 10;
  }
  pdf.endPage();
  return pdf.close();
}
