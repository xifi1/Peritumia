import { defineConfig } from "@playwright/test";

const testBuild = "node_modules/.cache/peritumia-site-test";

export default defineConfig({
  webServer: process.env.SITE_TEST_URL
    ? undefined
    : {
        command: `npm run build:site -- --outDir ${testBuild} && npx vite preview --mode public-site --host 127.0.0.1 --port 5176 --strictPort --outDir ${testBuild}`,
        env: {
          VERCEL_OBSERVABILITY_CLIENT_CONFIG: JSON.stringify({
            analytics: {
              scriptSrc: "/test-analytics/script.js",
              viewEndpoint: "/test-analytics/view",
              eventEndpoint: "/test-analytics/event",
            },
          }),
        },
        url: "http://127.0.0.1:5176",
        reuseExistingServer: false,
        timeout: 120000,
      },
  testDir: "./tests/site",
  workers: 1,
  use: {
    baseURL: process.env.SITE_TEST_URL || "http://127.0.0.1:5176",
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROME ||
        (process.platform === "darwin"
          ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
          : undefined),
    },
    screenshot: "only-on-failure",
  },
  reporter: "list",
});
