import { chmod, copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import * as esbuild from "esbuild";

const pkg = JSON.parse(
  await readFile(new URL("package.json", import.meta.url), "utf8"),
);
const args = new Set(process.argv.slice(2));
const GZIP_BUDGET_KIB = 380;

const common = {
  bundle: true,
  format: "esm",
  target: "es2022",
  charset: "utf8",
  legalComments: "eof",
  define: { __VERSION__: JSON.stringify(pkg.version) },
  logLevel: "info",
};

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

async function licenseFiles(dir) {
  const files = async (folder) =>
    (await readdir(dir + folder, { withFileTypes: true }).catch(() => []))
      .filter((entry) => entry.isFile())
      .map((entry) => folder + entry.name);
  return [
    ...(await files("")).filter((file) => /^(licen[cs]e|notice)\b/i.test(file)),
    ...(await files("licenses/")),
  ];
}

const EDITOR = "dist/echarts-card-editor.js";

const withoutChinese = {
  name: "without-chinese",
  setup(build) {
    build.onLoad({ filter: /echarts[\\/]lib[\\/]i18n[\\/]langZH\.js$/ }, () => ({
      contents: "export default {};",
    }));
  },
};

const CHECK = "bin/echarts-card-check.mjs";
const TOOL_FILES = ["echarts-card.schema.json", "llms.txt", "llms-full.txt"];

async function checkOptions() {
  const options = await withLicenses({
    ...common,
    entryPoints: ["src/tools/bin.ts"],
    outfile: CHECK,
    platform: "node",
    target: "node20",
  });
  const { metafile } = await esbuild.build({
    ...options,
    write: false,
    metafile: true,
    logLevel: "error",
  });
  const hash = createHash("sha256");
  const sources = Object.keys(metafile.inputs)
    .filter((input) => !input.includes("node_modules"))
    .sort();
  for (const source of sources) hash.update(`${source}\0${await readFile(source)}\0`);
  const stamp = `// Built by pnpm run tools from sources ${hash.digest("hex").slice(0, 16)}`;
  const banner = [
    "#!/usr/bin/env node",
    stamp,
    'import { createRequire } from "node:module";',
    "const require = createRequire(import.meta.url);",
  ].join("\n");
  return { options: { ...options, banner: { js: banner } }, stamp };
}

async function toolTexts() {
  const { outputFiles } = await esbuild.build({
    ...common,
    entryPoints: ["src/tools/docs.ts"],
    platform: "node",
    write: false,
    logLevel: "error",
  });
  const code = outputFiles[0]?.text ?? "";
  const docs = await import(
    `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
  );
  const readme = await readFile("README.md", "utf8");
  return [
    `${JSON.stringify(docs.jsonSchema(readme), null, 2)}\n`,
    docs.llmsIndex(),
    docs.llmsFull(readme),
  ];
}

async function buildTools() {
  const { options } = await checkOptions();
  await esbuild.build(options);
  await chmod(CHECK, 0o755);
  const texts = await toolTexts();
  await Promise.all(TOOL_FILES.map((file, index) => writeFile(file, texts[index])));
  console.info(`Wrote ${[CHECK, ...TOOL_FILES].join(", ")}`);
}

async function checkTools() {
  const { stamp } = await checkOptions();
  const built = await readFile(CHECK, "utf8").catch(() => "");
  const stale = built.split("\n", 2).includes(stamp) ? [] : [CHECK];
  const texts = await toolTexts();
  for (const [index, file] of TOOL_FILES.entries()) {
    const committed = await readFile(file, "utf8").catch(() => "");
    if (committed !== texts[index]) stale.push(file);
  }
  if (stale.length > 0) {
    console.error(
      `Out of date: ${stale.join(", ")}. Run pnpm run tools and commit them.`,
    );
    process.exitCode = 1;
  } else {
    console.info(`Up to date: ${[CHECK, ...TOOL_FILES].join(", ")}`);
  }
}

if (args.has("--tools")) {
  await (args.has("--check") ? checkTools() : buildTools());
} else if (args.has("--demo")) {
  await mkdir("site", { recursive: true });
  await copyFile("demo/index.html", "site/index.html");
  await copyFile("docs/images/logo.svg", "site/logo.svg");
  await copyFile("docs/images/hero.svg", "site/hero.svg");
  for (const file of TOOL_FILES) await copyFile(file, `site/${file}`);
  const options = await withLicenses({
    ...common,
    entryPoints: { demo: "demo/main.ts" },
    outdir: "site",
    plugins: [withoutChinese],
    minify: !args.has("--serve"),
  });
  if (args.has("--serve")) {
    const context = await esbuild.context({ ...options, sourcemap: "inline" });
    await context.watch();
    const { port } = await context.serve({ servedir: "site" });
    console.info(`Demo at http://localhost:${port}`);
  } else {
    await esbuild.build(options);
  }
} else {
  const card = await withLicenses({
    ...common,
    entryPoints: ["src/index.ts"],
    outfile: "dist/echarts-card.js",
    plugins: [withoutChinese],
  });
  const editor = await withLicenses({
    ...common,
    entryPoints: ["src/editor-index.ts"],
    outfile: EDITOR,
  });
  if (args.has("--watch")) {
    for (const options of [card, editor]) {
      const context = await esbuild.context({ ...options, sourcemap: "inline" });
      await context.watch();
    }
  } else {
    const sizes = await Promise.all(
      [card, editor].map(async (options) => {
        await esbuild.build({ ...options, minify: true });
        const file = await readFile(options.outfile);
        return { bytes: file.length, gzipped: gzipSync(file, { level: 9 }).length };
      }),
    );
    const kib = (size) => (size / 1024).toFixed(0);
    for (const [index, name] of ["echarts-card", "echarts-card-editor"].entries()) {
      const { bytes, gzipped } = sizes[index];
      console.info(
        `${name} ${pkg.version}: ${kib(bytes)} KiB, ${kib(gzipped)} KiB gzipped`,
      );
    }
    if (sizes[0].gzipped > GZIP_BUDGET_KIB * 1024) {
      console.error(
        `The card is over its budget of ${GZIP_BUDGET_KIB} KiB gzipped. Leave out what it does not need, or raise GZIP_BUDGET_KIB in build.mjs if it is worth it.`,
      );
      process.exitCode = 1;
    }
  }
}
