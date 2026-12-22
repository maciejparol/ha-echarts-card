import { defineConfig } from "@playwright/test";

const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "ha",
  testMatch: "*.ha.ts",
  globalSetup: "./ha/setup.ts",
  forbidOnly: CI,
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: CI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    actionTimeout: 15_000,
    timezoneId: "UTC",
    locale: "en-US",
    viewport: { width: 1280, height: 1000 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
});
