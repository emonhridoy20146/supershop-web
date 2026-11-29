import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests (docs/09-testing-and-quality.md §1). They drive a running web app that
 * talks to a running API with a seeded database; see README "End-to-end tests".
 *
 *   E2E_BASE_URL   the web app (default http://localhost:3000)
 *   E2E_USERNAME   a seeded owner (default "owner")
 *   E2E_PASSWORD   that owner's password (SEED_OWNER_PASSWORD of the API); never committed
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } },
    },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
});
