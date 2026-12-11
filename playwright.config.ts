import { defineConfig } from "@playwright/test";
export default defineConfig({
  webServer: {
    command: "node scripts/start-test-server.mjs",
    // The proxy returns 401 on this route once both Vite and the API are ready.
    url: "http://127.0.0.1:5175/api/auth/me",
    reuseExistingServer: false,
    timeout: 30000,
  },
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: "http://127.0.0.1:5175",
    headless: true,
    viewport: { width: 1440, height: 1000 },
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
