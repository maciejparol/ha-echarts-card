import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { checkText, type Problem } from "./check";

export interface Io {
  cwd: string;
  out: (line: string) => void;
  err: (line: string) => void;
}

const HELP = `Usage: echarts-card-check [--json] [file or folder ...]

Finds every card of type custom:echarts-card in the YAML and JSON files given,
and in the .yaml, .yml and .json files of the folders given (the current folder
if none), and checks its options as the card reads them.

  --json   print the problems as JSON
  --help   show this help

Exits with 1 when a card has a problem, and with 2 when a file cannot be read.`;

const WANTED = /\.(?:ya?ml|json)$/i;
const SKIPPED = new Set(["node_modules"]);

const walk = async (folder: string): Promise<string[]> => {
  const entries = await readdir(folder, { withFileTypes: true });
  const files = await Promise.all(
    entries
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(async (entry) => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) {
          return entry.name.startsWith(".") || SKIPPED.has(entry.name)
            ? []
            : walk(path);
        }
        return entry.isFile() && WANTED.test(entry.name) ? [path] : [];
      }),
  );
  return files.flat();
};

const expand = async (target: string): Promise<string[]> =>
  (await stat(target)).isDirectory() ? walk(target) : [target];

interface FileProblem extends Problem {
  file: string;
}

const describe = (problem: FileProblem): string => {
  const where = `${problem.file}:${problem.line}:${problem.column}`;
  if (!problem.path) return `${where}: ${problem.message}`;
  const joined = /^(?:is|needs|should) /.test(problem.message) ? " " : ": ";
  return `${where}: ${problem.path}${joined}${problem.message}`;
};

const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

export const run = async (args: readonly string[], io: Io): Promise<number> => {
  if (args.includes("--help") || args.includes("-h")) {
    io.out(HELP);
    return 0;
  }
  const unknown = args.find((arg) => arg.startsWith("-") && arg !== "--json");
  if (unknown) {
    io.err(`Unknown option ${unknown}\n\n${HELP}`);
    return 2;
  }
  const json = args.includes("--json");
  const targets = args.filter((arg) => !arg.startsWith("-"));
  const problems: FileProblem[] = [];
  let cards = 0;
  let files = 0;
  let failed = false;
  for (const target of targets.length ? targets : ["."]) {
    const absolute = resolve(io.cwd, target);
    let paths: string[];
    try {
      paths = await expand(absolute);
    } catch {
      io.err(`Cannot read ${target}`);
      failed = true;
      continue;
    }
    for (const path of paths) {
      const file = relative(io.cwd, path) || target;
      let text: string;
      try {
        text = await readFile(path, "utf8");
      } catch {
        io.err(`Cannot read ${file}`);
        failed = true;
        continue;
      }
      const checked = checkText(text);
      files += 1;
      cards += checked.cards;
      problems.push(...checked.problems.map((problem) => ({ file, ...problem })));
    }
  }
  if (json) {
    io.out(JSON.stringify(problems, null, 2));
  } else {
    for (const problem of problems) io.out(describe(problem));
    const scope = `${plural(cards, "card")} in ${plural(files, "file")}`;
    io.out(
      problems.length
        ? `${plural(problems.length, "problem")} found in ${scope}.`
        : `${scope}, no problems.`,
    );
  }
  if (failed) return 2;
  return problems.length ? 1 : 0;
};
