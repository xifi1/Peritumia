import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { prerenderSite } from "./scripts/prerender-site.tsx";
// Reject private URLs before Vite's SPA fallback, even when the file is absent.
// fs.deny below also enforces the rule on resolved filesystem/module paths.
const watchUuid = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}";
const watchRoute = new RegExp(`^/api/legi/watch(?:/${watchUuid}/${watchUuid}/[0-9a-f]{64})?$`);
const privateFiles: Plugin = {
  name: "peritumia-private-files",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      let path: string;
      try {
        path = decodeURIComponent(
          new URL(req.url || "/", "http://localhost").pathname,
        ).replaceAll("\\", "/");
      } catch {
        res.writeHead(400);
        res.end();
        return;
      }
      if (
        (/(?:^|\/)(?:\.data|\.codex|\.git|backups|releases|server|legi|test-results|playwright-report)(?:\/|$)/i.test(
          path,
        ) &&
          !/^\/api\/legi\/(?:status|texts|search|articles\/LEGIARTI\d{12})$/.test(
            path,
          ) && !watchRoute.test(path)) ||
        /(?:^|\/)(?:\.env(?:\.[^/]*)?|\.npmrc|\.yarnrc\.yml)$/.test(path) ||
        /(?:^|\/)keyring-[^/]+\.json(?:\.recovery)?$/i.test(path) ||
        /\.(?:ptbackup(?:\.partial)?|sqlite(?:-[^/]*)?|db(?:-[^/]*)?|key|pem|crt|p12|pfx|cer|der|log)$/i.test(
          path,
        )
      ) {
        res.writeHead(403, {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
        });
        res.end("Accès interdit.");
        return;
      }
      next();
    });
  },
};
export default defineConfig({
  plugins: [privateFiles, react(), prerenderSite],
  // The React SDK expects Create React App variables; Vite exposes VITE_*.
  define: process.env.VERCEL_OBSERVABILITY_CLIENT_CONFIG
    ? {
        "import.meta.env.VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG":
          JSON.stringify(process.env.VERCEL_OBSERVABILITY_CLIENT_CONFIG),
      }
    : {},
  // The LEGI corpus is reference data, outside the application's module graph.
  optimizeDeps: { entries: ["index.html"] },
  server: {
    port: 5173,
    strictPort: true,
    // A staged release can include another tsconfig.json. It must not
    // restart the current session when packaging runs alongside development.
    watch: { ignored: ["**/legi", "**/legi/**", "**/releases", "**/releases/**"] },
    fs: {
      strict: true,
      deny: [
        "**/.env",
        "**/.env.*",
        "**/.git/**",
        "**/.codex/**",
        "**/.data/**",
        "**/backups/**",
        "**/releases/**",
        "**/keyring-*.json",
        "**/keyring-*.json.recovery",
        "**/*.ptbackup.partial",
        "**/*.{ptbackup,sqlite,sqlite-*,db,db-*,key,pem,crt,p12,pfx,cer,der}",
        "**/.npmrc",
        "**/.yarnrc.yml",
        "**/server/**",
        "**/legi/**",
        "**/test-results/**",
        "**/playwright-report/**",
        "**/*.log",
      ],
    },
    proxy: {
      "/auth/callback": {
        target: process.env.PERITUMIA_API_URL || "http://127.0.0.1:3001",
        // OAuth validates the exact host and port opened by the browser.
        changeOrigin: false,
      },
      "/api": process.env.PERITUMIA_API_URL || "http://127.0.0.1:3001",
      "/office-bridge":
        process.env.PERITUMIA_API_URL || "http://127.0.0.1:3001",
    },
  },
  build: { chunkSizeWarningLimit: 850 },
});
