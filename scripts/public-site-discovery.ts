import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const publicSiteOrigin = "https://peritumia.fr";

export async function writeDiscoveryFiles(
  outDir: string,
  paths: readonly string[],
) {
  const locations = paths.map((path) => {
    const url = new URL(path, publicSiteOrigin).href.replaceAll("&", "&amp;");
    return `  <url><loc>${url}</loc></url>`;
  });
  const sitemap = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...locations,
    "</urlset>",
    "",
  ].join("\n");

  const rules = await readFile("public/robots.txt", "utf8");
  await Promise.all([
    writeFile(join(outDir, "sitemap.xml"), sitemap),
    writeFile(
      join(outDir, "robots.txt"),
      `${rules.trimEnd()}\n\nSitemap: ${publicSiteOrigin}/sitemap.xml\n`,
    ),
  ]);
}
