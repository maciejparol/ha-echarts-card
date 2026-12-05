// Takes the README's screenshots from the demo, in light and dark themes.
//   pnpm run demo:build && pnpm exec playwright install chromium && pnpm run screenshots
// Writes docs/images/screenshots/<example>-<theme>.png and gallery-<theme>.png.
import { createReadStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";

const SITE = new URL("../site/", import.meta.url).pathname;
const OUT = new URL("../docs/images/screenshots/", import.meta.url).pathname;
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
};

const server = createServer(async (request, response) => {
  const path = normalize(new URL(request.url ?? "/", "http://localhost").pathname);
  const file = join(SITE, path === "/" ? "index.html" : path);
  if (!file.startsWith(SITE) || !(await stat(file).catch(() => null))?.isFile()) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
  });
  createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}/`;

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const preview = await browser.newPage({ viewport: { width: 1280, height: 640 } });
  await preview.goto(`${base}hero.svg`);
  // Upload it in the repository's Settings → Social preview.
  await preview.screenshot({ path: `${OUT}social-preview.png` });
  await preview.close();

  for (const theme of ["light", "dark"]) {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 1000 },
      deviceScaleFactor: 2,
      colorScheme: theme,
    });
    await page.goto(`${base}?theme=${theme}&static=1`);
    await page.waitForFunction(() => window.demoReady === true);
    await page.screenshot({ path: `${OUT}gallery-${theme}.png` });
    const examples = await page.evaluate(() => window.demoExamples ?? []);
    console.info(`gallery-${theme}.png`);

    for (const { id, wide } of examples) {
      await page.setViewportSize({ width: wide ? 860 : 460, height: 800 });
      await page.goto(`${base}?only=${id}&theme=${theme}&static=1`);
      await page.waitForFunction(() => window.demoReady === true);
      await page.locator("main").screenshot({ path: `${OUT}${id}-${theme}.png` });
      console.info(`${id}-${theme}.png`);
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
