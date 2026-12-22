import { defineConfig } from "@playwright/test";

const PORT = 4173;
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "visual",
  snapshotPathTemplate: "{testDir}/screenshots/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: CI,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    reducedMotion: "reduce",
    timezoneId: "UTC",
    locale: "en-US",
    deviceScaleFactor: 1,
  },
  projects: [
    {
      name: "chromium",
      testMatch: "*.visual.ts",
      use: { browserName: "chromium" },
    },
    { name: "webkit", testMatch: "*.webkit.ts", use: { browserName: "webkit" } },
  ],
  expect: { toHaveScreenshot: { maxDiffPixels: 0 } },
  webServer: {
    command: `node scripts/serve.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !CI,
  },
});
