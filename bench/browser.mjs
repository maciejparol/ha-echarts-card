import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";

const HOUR = 3_600_000;
const UPDATES = 8;
const MOVES = 60;
const IDLE_MS = 3000;

const SCENARIOS = {
  A: {
    name: "1 card, 1 line, a day every second",
    spec: { cards: 1, series: 1, spanMs: 24 * HOUR, stepMs: 1000, card: {} },
  },
  B: {
    name: "1 card, 4 areas, a day every second",
    spec: {
      cards: 1,
      series: 4,
      spanMs: 24 * HOUR,
      stepMs: 1000,
      card: { series: { type: "area" } },
    },
  },
  C: {
    name: "1 card, 1 line, a week every second",
    spec: { cards: 1, series: 1, spanMs: 168 * HOUR, stepMs: 1000, card: {} },
  },
  D: {
    name: "1 card, 4 areas with averages, percentiles and extremes, a week every 10 s",
    spec: {
      cards: 1,
      series: 4,
      spanMs: 168 * HOUR,
      stepMs: 10_000,
      card: {
        series: {
          type: "area",
          moving_average: "1h",
          percentiles: [5, 50, 95],
          show: { extremas: true },
        },
      },
    },
  },
  E: {
    name: "1 card, 2 step lines, a day every second",
    spec: {
      cards: 1,
      series: 2,
      spanMs: 24 * HOUR,
      stepMs: 1000,
      card: { series: { curve: "stepline" } },
    },
  },
  F: {
    name: "1 card, 2 series of hourly columns, a week every 5 s",
    spec: {
      cards: 1,
      series: 2,
      spanMs: 168 * HOUR,
      stepMs: 5000,
      card: { series: { type: "column", group_by: { func: "avg", duration: "1h" } } },
    },
  },
  G: {
    name: "12 cards, a day every 5 s",
    spec: {
      cards: 12,
      series: 1,
      spanMs: 24 * HOUR,
      stepMs: 5000,
      columns: 3,
      card: { height: 160 },
    },
  },
  H: {
    name: "12 cards, a day every minute",
    spec: {
      cards: 12,
      series: 1,
      spanMs: 24 * HOUR,
      stepMs: 60_000,
      columns: 3,
      card: { height: 160 },
    },
  },
  I: {
    name: "12 gauges",
    spec: {
      cards: 12,
      series: 1,
      spanMs: 24 * HOUR,
      stepMs: 60_000,
      columns: 3,
      card: { chart_type: "gauge", height: 160 },
    },
  },
};

const args = process.argv.slice(2);
const gpu = args.includes("--gpu");
const chosen = args.filter((arg) => arg in SCENARIOS);
const files = {
  "/": [new URL("page.html", import.meta.url), "text/html"],
  "/echarts-card.js": [
    new URL("../dist/echarts-card.js", import.meta.url),
    "text/javascript",
  ],
};

const server = createServer(async (request, response) => {
  const file = files[new URL(request.url ?? "/", "http://localhost").pathname];
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { "content-type": file[1] });
  response.end(await readFile(file[0]));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(undefined)));
const address = server.address();
const url = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/`;

const browser = await chromium.launch(
  gpu
    ? {
        channel: "chromium",
        args: [
          "--enable-gpu",
          "--ignore-gpu-blocklist",
          "--enable-gpu-rasterization",
          ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
        ],
      }
    : {},
);

const results = {};
for (const [key, { name, spec }] of Object.entries(SCENARIOS)) {
  if (chosen.length && !chosen.includes(key)) continue;
  const page = await browser.newPage({
    viewport: { width: 1240, height: 900 },
    deviceScaleFactor: 2,
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const busy = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    return (
      (metrics.find((metric) => metric.name === "TaskDuration")?.value ?? 0) * 1000
    );
  };
  await page.goto(url);
  await page.waitForFunction(() => window.ready === true);

  const started = Date.now();
  const before = await busy();
  await page.evaluate((spec) => {
    window.setUp(spec);
  }, spec);
  await page.waitForFunction(() => window.drawn(), null, { timeout: 120_000 });
  const firstPaint = Date.now() - started;
  await page.waitForTimeout(2500);
  const loaded = await busy();
  await page.waitForTimeout(IDLE_MS);
  const rested = await busy();
  const idle = (rested - loaded) / IDLE_MS;

  for (let update = 0; update < UPDATES; update += 1) {
    await page.evaluate(() => {
      window.update();
    });
    await page.waitForTimeout(1000);
  }
  await page.waitForTimeout(1500);
  const updated = await busy();

  const box = await page.locator("echarts-card").first().boundingBox();
  const hovering = await busy();
  for (let move = 0; move < MOVES; move += 1) {
    await page.mouse.move(
      (box?.x ?? 0) + 20 + (move / MOVES) * ((box?.width ?? 0) - 40),
      (box?.y ?? 0) + (box?.height ?? 0) * 0.6,
    );
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  }
  const hovered = await busy();

  await cdp.send("HeapProfiler.collectGarbage");
  const { metrics } = await cdp.send("Performance.getMetrics");
  const heap = metrics.find((metric) => metric.name === "JSHeapUsedSize")?.value ?? 0;

  results[key] = {
    scenario: name,
    "first paint, ms": firstPaint,
    "loading, CPU ms": Math.round(loaded - before),
    "at rest, CPU %": Math.round(idle * 100),
    "per update, CPU ms": Math.round(
      (updated - rested - idle * (UPDATES * 1000 + 1500)) / UPDATES,
    ),
    "per pointer move, CPU ms": Number(((hovered - hovering) / MOVES).toFixed(1)),
    "heap, MB": Math.round(heap / 1_048_576),
  };
  await page.close();
}

await browser.close();
server.close();
console.table(results);
