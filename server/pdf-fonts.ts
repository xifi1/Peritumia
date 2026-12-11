import { createRequire } from "node:module";
import { GlobalFonts } from "@napi-rs/canvas";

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
