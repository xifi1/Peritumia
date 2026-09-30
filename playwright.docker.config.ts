import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/docker",
  workers: 1,
  timeout: 600000,
  use: {
    baseURL: process.env.DOCKER_TEST_URL || "http://127.0.0.1:18090",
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
