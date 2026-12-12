import { readFileSync } from "node:fs";
import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import { EXAMPLES } from "../demo/gallery";
import {
  describedSchema,
  jsonSchema,
  llmsFull,
  llmsIndex,
  optionRows,
  sectionsOf,
  tablesOf,
  REPOSITORY,
  SITE,
} from "../src/tools/docs";
import { CARD_TYPE, HOST_OPTIONS, LEFTOVERS, type Schema } from "../src/tools/schema";

const readme = readFileSync("README.md", "utf8");

const leaves = (node: Schema, path: string, out: [string, Schema][]): void => {
  for (const [name, child] of Object.entries(node.properties ?? {})) {
    out.push([`${path}${name}`, child]);
  }
};

describe("reading the README", () => {
  it("finds its sections, but not in code", () => {
    const sections = sectionsOf(
      "# A\n\ntext\n\n```yaml\n# not a title\n```\n\n## B\n\nmore\n",
    );
    expect(sections.map((section) => [section.level, section.title])).toEqual([
      [1, "A"],
      [2, "B"],
    ]);
    expect(sections[0]?.body).toContain("# not a title");
  });

  it("reads tables with escaped bars", () => {
    expect(
      tablesOf("| A | B |\n| - | :-: |\n| `x` | `\\|+N\\|` |\n\n| C |\n| - |\n| y |\n"),
    ).toEqual([
      [
        ["A", "B"],
        ["`x`", "`\\|+N\\|`"],
      ],
      [["C"], ["y"]],
    ]);
  });

  it("reads the options of a row, short ones too", () => {
    expect(
      optionRows([
        ["Option", "Default", "Description"],
        ["`mark_areas[].above`, `.below`", "", "Past these."],
        ["`min`, `max`", "`0`, `100`", "The range."],
      ]),
    ).toEqual([
      {
        names: ["mark_areas[].above", "mark_areas[].below"],
        fallback: "",
        description: "Past these.",
      },
      { names: ["min", "max"], fallback: "`0`, `100`", description: "The range." },
    ]);
  });
});

describe("the JSON schema", () => {
  const described = describedSchema(readme);
  const skipped = new Set([...Object.keys(HOST_OPTIONS), ...Object.keys(LEFTOVERS)]);

  it("has the README's words for every option", () => {
    const options: [string, Schema][] = [];
    leaves(described.definition("card"), "", options);
    leaves(described.definition("series_options"), "series[].", options);
    leaves(described.definition("yaxis"), "yaxis[].", options);
    leaves(described.definition("mark_area"), "mark_areas[].", options);
    leaves(described.definition("mark_line"), "mark_lines[].", options);
    const undescribed = options
      .filter(([name]) => !skipped.has(name))
      .filter(([, node]) => {
        const nested = Object.values(node.properties ?? {});
        return (
          !node.description &&
          (nested.length === 0 || nested.some((child) => !child.description))
        );
      })
      .map(([name]) => name);
    expect(undescribed).toEqual([]);
  });

  it("takes defaults that are values, and leaves out those that are not", () => {
    const card = described.definition("card");
    const series = described.definition("series_options");
    expect(described.at(card, "graph_span").default).toBe("24h");
    expect(described.at(card, "show.zoom").default).toBe(false);
    expect(described.at(card, "renderer").default).toBe("canvas");
    expect(described.at(series, "stroke_width").default).toBe(2);
    expect(described.at(card, "header.title").default).toBeUndefined();
    expect(described.at(series, "show.pulse").default).toBeUndefined();
    expect(described.at(series, "trendline").default).toBeUndefined();
  });

  it("links to the README from its descriptions", () => {
    const card = described.definition("card");
    expect(described.at(card, "chart_type").markdownDescription).toBe(
      `See [chart types](${REPOSITORY}#chart-types).\n\nDefault: \`line\`.`,
    );
    expect(
      described.at(described.definition("yaxis"), "min").markdownDescription,
    ).toContain("`|+N|`");
  });

  const ajv = new Ajv({ allErrors: true, allowUnionTypes: true });
  ajv.addVocabulary([
    "markdownDescription",
    "errorMessage",
    "patternErrorMessage",
    "deprecationMessage",
  ]);
  const valid = ajv.compile(jsonSchema(readme));
  const dashboard = (cards: unknown[]) => ({
    views: [{ sections: [{ cards: [{ type: "vertical-stack", cards }] }] }],
  });

  it("is a draft-07 schema with every example of the demo in it", () => {
    const cards = EXAMPLES.map((example) => ({ type: CARD_TYPE, ...example.config }));
    expect(valid(dashboard(cards)), ajv.errorsText(valid.errors)).toBe(true);
  });

  it.each([
    { graph_span: "24x" },
    { grap_span: "24h" },
    { chart_type: "lines" },
    { series: [{ name: "no entity" }] },
    { series: [{ entity: "sensor.a", group_by: { func: "average" } }] },
    { mark_lines: [{ name: "neither" }] },
    { yaxis: [{ max: "~abc" }] },
  ])("finds what is wrong in %j, deep in a dashboard", (wrong) => {
    const card = { type: CARD_TYPE, series: [{ entity: "sensor.a" }], ...wrong };
    expect(valid(dashboard([card]))).toBe(false);
  });

  it("leaves other cards alone", () => {
    expect(valid(dashboard([{ type: "entities", grap_span: 1, series: "x" }]))).toBe(
      true,
    );
  });
});

describe("llms.txt", () => {
  it("points to the full reference, the README and the schema", () => {
    const index = llmsIndex();
    expect(index).toMatch(/^# ECharts Card for Home Assistant\n\n> /);
    expect(index).toContain(`(${SITE}/llms-full.txt)`);
    expect(index).toContain(`(${SITE}/echarts-card.schema.json)`);
    expect(index).toContain(`(${REPOSITORY}/blob/main/README.md)`);
  });

  const full = llmsFull(readme);

  it("has every option of the README, with its type", () => {
    for (const [title] of [["Card"], ["Series"], ["Y-axes"]]) {
      const [table] = tablesOf(
        sectionsOf(readme).find((section) => section.title === title)?.body ?? "",
      );
      for (const row of optionRows(table ?? [])) {
        expect(full).toContain(
          `| ${row.names.map((name) => `\`${name}\``).join(", ")} | `,
        );
      }
    }
    expect(full).toContain(
      "| `graph_span` | duration | `24h` | How much time the chart shows. |",
    );
    expect(full).toContain("| `colors` | list of colors | built in |");
  });

  it("keeps every table whole", () => {
    const tables = tablesOf(full);
    expect(tables.length).toBeGreaterThan(5);
    for (const [header = [], ...rows] of tables) {
      for (const row of rows) expect(row).toHaveLength(header.length);
    }
  });

  it("links nowhere relative", () => {
    expect(full).not.toMatch(/\]\((?!https?:)/);
  });

  it("has the chart types, the recipes and moving from apexcharts-card", () => {
    expect(full).toContain("\n## Chart types\n");
    expect(full).toContain("\n### Wind rose\n");
    expect(full).toContain("\n## Recipes\n");
    expect(full).toContain("\n## Moving from apexcharts-card\n");
    expect(full).not.toContain("\n## Installation\n");
  });
});
