import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { isDrawn } from "../visual/drawn";
import { setState, type Tokens } from "./api";
import { CHARTS, DASHBOARD, POWER } from "./dashboard";

const url = process.env.HA_URL ?? "";
const tokens = JSON.parse(process.env.HA_TOKENS ?? "{}") as Tokens;

const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => {
        if (error.stack?.includes("echarts-card")) errors.push(error.message);
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

const open = async (page: Page, view: string, query = "") => {
  await page.addInitScript(
    (stored) => {
      localStorage.setItem("hassTokens", stored);
    },
    JSON.stringify({
      ...tokens,
      hassUrl: url,
      clientId: `${url}/`,
      expires: Date.now() + tokens.expires_in * 1000,
    }),
  );
  await page.goto(`${url}/${DASHBOARD}/${view}${query}`);
};

const cardOf = (page: Page, title: string, scope: Page | Locator = page) =>
  scope.locator("echarts-card").filter({ has: page.getByText(title, { exact: true }) });

for (const { title } of CHARTS) {
  test(`draws: ${title}`, async ({ page }) => {
    await open(page, "charts");
    const card = cardOf(page, title);
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => isDrawn(card)).toBe(true);
    await expect(card.locator(".overlay")).toHaveCount(0);
    await expect(card.locator(".notes")).toHaveCount(0);
  });
}

test("shows a new state as it arrives", async ({ page }, { project }) => {
  await open(page, "live");
  const value = cardOf(page, "Live").locator(".state .value");
  await expect(value).toContainText(/\d/);
  const state = project.name === "webkit" ? "731" : "642";
  await setState(url, tokens.access_token, POWER, state, {
    unit_of_measurement: "W",
    device_class: "power",
    state_class: "measurement",
    friendly_name: "Power",
  });
  await expect(value).toContainText(state);
});

test("opens its visual editor, and names a mistyped option in the preview", async ({
  page,
}) => {
  await open(page, "editor", "?edit=1");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const dialog = page.locator("hui-dialog-edit-card");
  await expect(dialog.locator("echarts-card-editor ha-form").first()).toBeVisible();
  await expect(cardOf(page, "Mistyped", dialog).locator(".notes")).toContainText(
    "grahp_span is not an option. Did you mean graph_span?",
  );
});

test("follows the date picker of the Energy dashboard", async ({ page }) => {
  await open(page, "energy");
  const value = cardOf(page, "Picked").locator(".state .value");
  await expect(value).toContainText(/\d|—/);
  await page
    .locator("hui-energy-date-selection-card")
    .getByRole("button", { name: /previous/i })
    .click();
  await expect(value).toContainText(/^\s*24\s*kWh/);
});
