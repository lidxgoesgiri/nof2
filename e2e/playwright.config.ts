import { defineConfig } from "@playwright/test";

/** Every test opens its own browser session, and with it its own demo world, so they can run side by side. */
export default defineConfig({
  testDir: ".", testIgnore: "**/.contest/**", outputDir: "test-results", reporter: "list",
  fullyParallel: true, workers: 4, forbidOnly: Boolean(process.env.CI),
  timeout: 40_000, expect: { timeout: 10_000 },
  // The Chrome that is installed already. Nothing is downloaded.
  use: { channel: "chrome", baseURL: "http://localhost:4101", actionTimeout: 10_000, trace: "retain-on-failure", screenshot: "only-on-failure" },
  // Sites that run already are used. Otherwise they start here, and without a key a script answers instead of a model.
  webServer: { command: "npm run dev", cwd: "..", url: "http://localhost:4108/api/v1/health", reuseExistingServer: true, env: { LLM_API_KEY: "" }, timeout: 60_000 },
});
