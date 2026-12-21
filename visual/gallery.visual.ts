import { expect, test } from "@playwright/test";
import { EXAMPLES } from "../demo/gallery";

const NOW = new Date("2026-06-15T10:30:00Z");
const DARK = new Set([
  "power",
  "climate",
  "donut",
  "timeline",
  "sankey",
  "energy",
  "overlays",
]);

for (const example of EXAMPLES) {
  const themes = DARK.has(example.id) ? ["light", "dark"] : ["light"];
  for (const theme of themes) {
    test(`${example.id} in ${theme}`, async ({ page }) => {
      await page.clock.setFixedTime(NOW);
      await page.setViewportSize({ width: example.wide ? 860 : 460, height: 800 });
      await page.goto(`/?only=${example.id}&theme=${theme}&static=1`);
      await page.waitForFunction(() => window.demoReady === true);
      await expect(page.locator("main")).toHaveScreenshot(`${example.id}-${theme}.png`);
    });
  }
}
