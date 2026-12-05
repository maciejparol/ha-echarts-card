// Bundles the card into dist/, which HACS installs from the release assets.
//   node build.mjs            dist/echarts-card.js, minified
//   node build.mjs --watch    the same on every change, with a source map
//   node build.mjs --demo     the live demo, with a mocked Home Assistant, into site/
//   node build.mjs --demo --serve   the demo at http://localhost:8000, rebuilt on change
import { copyFile, mkdir, readFile } from "node:fs/promises";
import * as esbuild from "esbuild";

const pkg = JSON.parse(
  await readFile(new URL("package.json", import.meta.url), "utf8"),
);
const args = new Set(process.argv.slice(2));

/** @type {import("esbuild").BuildOptions} */
const common = {
  bundle: true,
  format: "esm",
  target: "es2022",
  charset: "utf8",
  legalComments: "eof",
  define: { __VERSION__: JSON.stringify(pkg.version) },
  logLevel: "info",
};

if (args.has("--demo")) {
  await mkdir("site", { recursive: true });
  await copyFile("demo/index.html", "site/index.html");
  await copyFile("docs/images/logo.svg", "site/logo.svg");
  await copyFile("docs/images/hero.svg", "site/hero.svg");
  const options = {
    ...common,
    entryPoints: { demo: "demo/main.ts" },
    outdir: "site",
    minify: !args.has("--serve"),
  };
  if (args.has("--serve")) {
    const context = await esbuild.context({ ...options, sourcemap: "inline" });
    await context.watch();
    const { port } = await context.serve({ servedir: "site", port: 8000 });
    console.info(`Demo at http://localhost:${port}`);
  } else {
    await esbuild.build(options);
  }
} else {
  const options = {
    ...common,
    entryPoints: ["src/index.ts"],
    outfile: "dist/echarts-card.js",
  };
  if (args.has("--watch")) {
    const context = await esbuild.context({ ...options, sourcemap: "inline" });
    await context.watch();
  } else {
    await esbuild.build({ ...options, minify: true, metafile: true }).then((result) => {
      const bytes = Object.values(result.metafile.outputs)[0]?.bytes ?? 0;
      console.info(`echarts-card ${pkg.version}: ${(bytes / 1024).toFixed(0)} KiB`);
    });
  }
}
