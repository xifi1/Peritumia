import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { createServer, type Plugin } from "vite";
import {
  publicSiteOrigin,
  writeDiscoveryFiles,
} from "./public-site-discovery.ts";

export const prerenderSite: Plugin = {
  name: "peritumia-public-pages",
  apply: (_, { mode }) => mode === "public-site",
  config(_, { isPreview }) {
    if (isPreview) return { appType: "mpa", preview: { proxy: {} } };
  },
  configurePreviewServer(server) {
    const outDir = resolve(server.config.root, server.config.build.outDir);
    server.middlewares.use((req, res, next) => {
      const match = req.url?.match(/^\/([a-z-]+)(?:\/|\.html)(\?.*)?$/);
      if (!match || !existsSync(join(outDir, match[1] + ".html")))
        return next();
      const path = match[1] === "index" ? "/" : "/" + match[1];
      res.writeHead(308, { Location: path + (match[2] ?? "") });
      res.end();
    });
  },
  async writeBundle({ dir }) {
    if (!dir) throw new Error("Missing public site output directory");
    const outDir = resolve(dir);
    const template = (await readFile(join(outDir, "index.html"), "utf8"))
      .replace("<head>", '<head>\n    <meta name="referrer" content="no-referrer">');
    const head = /<!--page-head-start-->[\s\S]*?<!--page-head-end-->/;
    const root = '<div id="root"></div>';
    if (!head.test(template) || !template.includes(root))
      throw new Error("Missing public page placeholders in index.html");

    // Use Vite's TSX, CSS and ?raw loaders without opening a network listener.
    const renderer = await createServer({
      configFile: false,
      mode: "public-site",
      appType: "custom",
      server: { middlewareMode: true, ws: false, watch: null },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    try {
      const { publicPages } = (await renderer.ssrLoadModule(
        "/src/PublicPages.tsx",
      )) as typeof import("../src/PublicPages");
      for (const { path, title, description, render } of publicPages) {
        const canonical = new URL(path, publicSiteOrigin).href;
        const metadata = renderToStaticMarkup(
          <>
            <title>{title}</title>
            <meta name="description" content={description} />
            <link rel="canonical" href={canonical} />
            {path === "/demo" && (
              <meta
                httpEquiv="Content-Security-Policy"
                content="connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'"
              />
            )}
          </>,
        );
        const body = renderToString(await render());
        const html = template
          .replace(head, () => metadata)
          .replace(root, () => `<div id="root">${body}</div>`);
        const filename = path === "/" ? "index.html" : path.slice(1) + ".html";
        await writeFile(join(outDir, filename), html);
      }
      await writeDiscoveryFiles(
        outDir,
        publicPages.map((page) => page.path),
      );
    } finally {
      await renderer.close();
    }
  },
};
