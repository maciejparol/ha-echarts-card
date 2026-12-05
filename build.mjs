// Bundles the card into dist/, which HACS installs from the release assets.
//   node build.mjs            dist/echarts-card.js, minified
//   node build.mjs --watch    the same on every change, with a source map
//   node build.mjs --demo     the live demo, with a mocked Home Assistant, into site/
//   node build.mjs --demo --serve   the demo at http://localhost:8000, rebuilt on change
import { copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import * as esbuild from "esbuild";

const pkg = JSON.parse(
  await readFile(new URL("package.json", import.meta.url), "utf8"),
);
const args = new Set(process.argv.slice(2));
const GZIP_BUDGET_KIB = 345;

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

/**
 * The options with the full license texts of every package the build bundles in a
 * comment at its end. The release ships the bundle alone, and esbuild keeps only the
 * comments marked as legal: short notices for Lit, zrender and tslib, none for ECharts.
 * @param {import("esbuild").BuildOptions} options
 */
async function withLicenses(options) {
  const { metafile } = await esbuild.build({
    ...options,
    write: false,
    metafile: true,
    logLevel: "error",
  });
  const dirs = new Set();
  for (const input of Object.keys(metafile.inputs)) {
    const match = [...input.matchAll(/node_modules\/(?:@[^/]+\/)?[^/]+\//g)].at(-1);
    if (match) dirs.add(input.slice(0, match.index + match[0].length));
  }
  const packages = await Promise.all(
    [...dirs].map(async (dir) => ({
      dir,
      ...JSON.parse(await readFile(`${dir}package.json`, "utf8")),
    })),
  );
  packages.sort((a, b) => a.name.localeCompare(b.name));
  // Each text once, with every file that holds it: Lit's four packages share one.
  const texts = new Map();
  for (const { dir, name, version } of packages) {
    const files = await licenseFiles(dir);
    if (files.length === 0) console.warn(`${name} has no license file to bundle`);
    for (const file of files) {
      const text = (await readFile(dir + file, "utf8")).trimEnd();
      texts.set(text, [...(texts.get(text) ?? []), `${name}@${version}/${file}`]);
    }
  }
  const sections = [...texts].map(
    ([text, files]) =>
      `${files.join(", ")}:\n${text.replaceAll("*/", "* /").replace(/^(?=.)/gm, "  ")}`,
  );
  const comment = `/*! Licenses of the bundled packages:\n\n${sections.join("\n\n")}\n*/`;
  return { ...options, footer: { js: comment } };
}

/**
 * The license and notice files of a package: at its top and in a licenses/ folder.
 * @param {string} dir
 */
async function licenseFiles(dir) {
  const files = async (/** @type {string} */ folder) =>
    (await readdir(dir + folder, { withFileTypes: true }).catch(() => []))
      .filter((entry) => entry.isFile())
      .map((entry) => folder + entry.name);
  return [
    ...(await files("")).filter((file) => /^(licen[cs]e|notice)\b/i.test(file)),
    ...(await files("licenses/")),
  ];
}

if (args.has("--demo")) {
  await mkdir("site", { recursive: true });
  await copyFile("demo/index.html", "site/index.html");
  await copyFile("docs/images/logo.svg", "site/logo.svg");
  await copyFile("docs/images/hero.svg", "site/hero.svg");
  const options = await withLicenses({
    ...common,
    entryPoints: { demo: "demo/main.ts" },
    outdir: "site",
    minify: !args.has("--serve"),
  });
  if (args.has("--serve")) {
    const context = await esbuild.context({ ...options, sourcemap: "inline" });
    await context.watch();
    const { port } = await context.serve({ servedir: "site", port: 8000 });
    console.info(`Demo at http://localhost:${port}`);
  } else {
    await esbuild.build(options);
  }
} else {
  const options = await withLicenses({
    ...common,
    entryPoints: ["src/index.ts"],
    outfile: "dist/echarts-card.js",
  });
  if (args.has("--watch")) {
    const context = await esbuild.context({ ...options, sourcemap: "inline" });
    await context.watch();
  } else {
    const result = await esbuild.build({ ...options, minify: true, metafile: true });
    const bytes = Object.values(result.metafile.outputs)[0]?.bytes ?? 0;
    const gzipped = gzipSync(await readFile("dist/echarts-card.js"), {
      level: 9,
    }).length;
    const kib = (/** @type {number} */ size) => (size / 1024).toFixed(0);
    console.info(
      `echarts-card ${pkg.version}: ${kib(bytes)} KiB, ${kib(gzipped)} KiB gzipped`,
    );
    if (gzipped > GZIP_BUDGET_KIB * 1024) {
      console.error(
        `The bundle is over its budget of ${GZIP_BUDGET_KIB} KiB gzipped. Leave out what it does not need, or raise GZIP_BUDGET_KIB in build.mjs if it is worth it.`,
      );
      process.exitCode = 1;
    }
  }
}
