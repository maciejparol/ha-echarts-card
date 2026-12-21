import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { run } from "../src/tools/cli";

let folder = "";

const write = (path: string, lines: string[]) => {
  const full = join(folder, path);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, `${lines.join("\n")}\n`);
};

const GOOD = ["type: custom:echarts-card", "series: [{ entity: sensor.a }]"];
const BAD = [
  "type: custom:echarts-card",
  "grap_span: 1d",
  "series: [{ entity: sensor.a }]",
];

const check = async (...args: string[]) => {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(args, {
    cwd: folder,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  });
  return { code, out, err };
};

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "echarts-card-check-"));
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

describe("echarts-card-check", () => {
  it("passes good cards", async () => {
    write("dashboards/a.yaml", GOOD);
    expect(await check("dashboards/a.yaml")).toEqual({
      code: 0,
      out: ["1 card in 1 file, no problems."],
      err: [],
    });
  });

  it("lists each problem with its file, line and column, and fails", async () => {
    write("a.yaml", BAD);
    write("b.yaml", ["type: custom:echarts-card", "series: [{ name: x }]"]);
    expect(await check("a.yaml", "b.yaml")).toEqual({
      code: 1,
      out: [
        "a.yaml:2:1: grap_span is not an option. Did you mean graph_span?",
        "b.yaml:2:10: series[0]: Give each series an entity or a formula.",
        "2 problems found in 2 cards in 2 files.",
      ],
      err: [],
    });
  });

  it("writes what the card says after a colon", async () => {
    write("a.yaml", [
      "type: custom:echarts-card",
      "span: { start: day, end: day }",
      "series: [{ entity: sensor.a }]",
    ]);
    expect((await check("a.yaml")).out[0]).toBe(
      "a.yaml:2:7: span: Use either span.start or span.end",
    );
  });

  it("looks through folders, but not hidden ones or node_modules", async () => {
    write("dashboards/a.yaml", GOOD);
    write("dashboards/views/b.yml", GOOD);
    write("dashboards/c.json", [
      JSON.stringify({
        cards: [
          Object.fromEntries([
            ["type", "custom:echarts-card"],
            ["series", [{ entity: "sensor.a" }]],
          ]),
        ],
      }),
    ]);
    write("dashboards/notes.txt", BAD);
    write(".storage/d.yaml", BAD);
    write("node_modules/e.yaml", BAD);
    expect((await check()).out).toEqual(["3 cards in 3 files, no problems."]);
  });

  it("reads a file given by name whatever it is called", async () => {
    write(".storage/lovelace.home", [
      JSON.stringify({
        data: {
          config: {
            views: [
              {
                cards: [
                  {
                    type: "custom:echarts-card",
                    now: {},
                    series: [{ entity: "sensor.a" }],
                  },
                ],
              },
            ],
          },
        },
      }),
    ]);
    const { code, out } = await check(".storage/lovelace.home");
    expect(code).toBe(1);
    expect(out[0]).toMatch(
      /^\.storage\/lovelace\.home:1:\d+: now: From apexcharts-card/,
    );
  });

  it("prints the problems as JSON", async () => {
    write("a.yaml", BAD);
    const { code, out } = await check("--json", "a.yaml");
    expect(code).toBe(1);
    expect(JSON.parse(out.join("\n"))).toEqual([
      {
        file: "a.yaml",
        line: 2,
        column: 1,
        card: "",
        path: "grap_span",
        message: "is not an option. Did you mean graph_span?",
      },
    ]);
  });

  it("says when a file cannot be read", async () => {
    write("a.yaml", GOOD);
    expect(await check("a.yaml", "missing.yaml")).toEqual({
      code: 2,
      out: ["1 card in 1 file, no problems."],
      err: ["Cannot read missing.yaml"],
    });
  });

  it("helps", async () => {
    const { code, out } = await check("--help");
    expect(code).toBe(0);
    expect(out[0]).toMatch(/^Usage: echarts-card-check/);
  });

  it("turns down options it does not know", async () => {
    const { code, err } = await check("--fix");
    expect(code).toBe(2);
    expect(err[0]).toMatch(/^Unknown option --fix\n\nUsage:/);
  });
});
