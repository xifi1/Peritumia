import { defineConfig } from "@playwright/test";

export default defineConfig({
  webServer: process.env.SITE_TEST_URL
    ? undefined
    : {
        command:
          "npm run build:site && npx vite preview --host 127.0.0.1 --port 5176 --strictPort --outDir dist-site",
        url: "http://127.0.0.1:5176",
        reuseExistingServer: false,
        timeout: 60000,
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
