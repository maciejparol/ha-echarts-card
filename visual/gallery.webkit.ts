import { expect, test } from "@playwright/test";
import { EXAMPLES } from "../demo/gallery";
import { isDrawn } from "./drawn";

test("every example is drawn in WebKit", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?static=1");
  await page.waitForFunction(() => window.demoReady === true);
  for (const { id, config } of EXAMPLES) {
    const card = page.locator(`[data-id="${id}"] echarts-card`);
    await card.scrollIntoViewIfNeeded();
    if (config.renderer !== "svg") {
      await expect.poll(() => isDrawn(card), { message: id }).toBe(true);
    }
    await expect(card.locator(".error"), id).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});
