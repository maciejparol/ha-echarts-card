import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXAMPLES } from "../demo/gallery";
import { checkCard, checkText, pathText } from "../src/tools/check";
import { CARD_TYPE } from "../src/tools/schema";

const yaml = (lines: string[]) => `${lines.join("\n")}\n`;

describe("checkText", () => {
  it("finds no problem in a good card", () => {
    expect(
      checkText(
        yaml(["type: custom:echarts-card", "series:", "  - entity: sensor.power"]),
      ),
    ).toEqual({ cards: 1, problems: [] });
  });

  it("puts each problem on its line and column", () => {
    const { problems } = checkText(
      yaml([
        "views:",
        "  - cards:",
        "      - type: custom:echarts-card",
        "        grap_span: 24h",
        "        series:",
        "          - entity: sensor.power",
        "            group_by: { func: averge }",
      ]),
    );
    expect(problems).toEqual([
      {
        line: 4,
        column: 9,
        card: "views[0].cards[0]",
        path: "grap_span",
        message: "is not an option. Did you mean graph_span?",
      },
      {
        line: 7,
        column: 31,
        card: "views[0].cards[0]",
        path: "series[0].group_by.func",
        message: '"averge" is not valid. Did you mean avg?',
      },
    ]);
  });

  it("finds cards in stacks, sections, conditions and pop-ups", () => {
    const { cards } = checkText(
      yaml([
        "views:",
        "  - sections:",
        "      - cards:",
        "          - type: vertical-stack",
        "            cards:",
        "              - type: custom:echarts-card",
        "                series: [{ entity: sensor.a }]",
        "          - type: conditional",
        "            card:",
        "              type: custom:echarts-card",
        "              series: [{ entity: sensor.b }]",
        "          - type: button",
        "            tap_action:",
        "              action: fire-dom-event",
        "              browser_mod:",
        "                data:",
        "                  content:",
        "                    type: custom:echarts-card",
        "                    series: [{ entity: sensor.c }]",
      ]),
    );
    expect(cards).toBe(3);
  });

  it("checks cards built with merge keys, but not the fragments they merge", () => {
    const checked = checkText(
      yaml([
        "x-chart: &chart",
        "  type: custom:echarts-card",
        "  graph_span: 30d",
        "views:",
        "  - cards:",
        "      - <<: *chart",
        "        series: [{ entity: sensor.a }]",
        "      - <<: *chart",
        "        title: Second",
        "        series: [{ entity: sensor.b, stroke: 2 }]",
      ]),
    );
    expect(checked.cards).toBe(2);
    expect(checked.problems).toEqual([
      {
        line: 10,
        column: 38,
        card: "views[0].cards[1]",
        path: "series[0].stroke",
        message: "is not an option. Did you mean stroke_width?",
      },
    ]);
  });

  it("checks a card that others merge, when it has series of its own", () => {
    const checked = checkText(
      yaml([
        "views:",
        "  - cards:",
        "      - &first",
        "        type: custom:echarts-card",
        "        series: [{ entity: sensor.a, stroke: 2 }]",
        "      - <<: *first",
        "        series: [{ entity: sensor.b }]",
      ]),
    );
    expect(checked.cards).toBe(2);
    expect(checked.problems.map(({ line, path }) => [line, path])).toEqual([
      [5, "series[0].stroke"],
    ]);
  });

  it("reports a fragment's problem once, where the fragment has it", () => {
    const checked = checkText(
      yaml([
        "x-span: &span",
        "  grap_span: 30d",
        "x-chart: &chart",
        "  <<: *span",
        "  type: custom:echarts-card",
        "  show: { legnd: false }",
        "views:",
        "  - cards:",
        "      - <<: *chart",
        "        series: [{ entity: sensor.a }]",
        "      - <<: [*chart, *span]",
        "        series: [{ entity: sensor.b }]",
      ]),
    );
    expect(checked.cards).toBe(2);
    expect(checked.problems.map(({ line, path }) => [line, path])).toEqual([
      [2, "grap_span"],
      [6, "show.legnd"],
    ]);
  });

  it("checks an anchored card where it is used", () => {
    const use = (...cards: string[]) =>
      checkText(
        yaml([
          "x-map: &map",
          "  type: custom:echarts-card",
          "  chart_type: heatmap",
          "views:",
          "  - cards:",
          ...cards.map((card) => `      - ${card}`),
        ]),
      );
    const fill = "{ type: custom:auto-entities, card_param: series, card: *map }";
    expect(use(fill, fill)).toEqual({ cards: 1, problems: [] });
    expect(use("*map", "*map").problems).toEqual([
      {
        line: 2,
        column: 3,
        card: "views[0].cards[0]",
        path: "",
        message: "needs series",
      },
    ]);
    expect(use("*map", fill).problems).toHaveLength(1);
    expect(use("{ type: entities }").problems).toHaveLength(1);
  });

  it("lets auto-entities fill in the series of a merged card", () => {
    expect(
      checkText(
        yaml([
          "x-auto: &auto",
          "  type: custom:auto-entities",
          "  card:",
          "    type: custom:echarts-card",
          "    chart_type: timeline",
          "views:",
          "  - cards:",
          "      - <<: *auto",
          "        card_param: series",
        ]),
      ),
    ).toEqual({ cards: 1, problems: [] });
  });

  it("lets auto-entities fill in the series", () => {
    const fill = (param: string) =>
      checkText(
        yaml([
          "type: custom:auto-entities",
          `card_param: ${param}`,
          "filter:",
          "  include: [{ domain: sensor }]",
          "card:",
          "  type: custom:echarts-card",
          "  chart_type: timeline",
        ]),
      ).problems.map((problem) => `${problem.path} ${problem.message}`);
    expect(fill("series")).toEqual([]);
    expect(fill("entities")).toEqual([
      " needs series",
      " custom:auto-entities gives this card its entities as entities; set its card_param to series",
    ]);
  });

  it("takes Home Assistant's tags and the templates of other cards for anything", () => {
    expect(
      checkText(
        yaml([
          "type: custom:echarts-card",
          "title: !secret chart_title",
          "graph_span: '[[span]]'",
          "series: !include series.yaml",
          "yaxis: !include_dir_list axes",
        ]),
      ),
    ).toEqual({ cards: 1, problems: [] });
  });

  it("reads YAML as Home Assistant does, where on and off are true and false", () => {
    expect(
      checkText(
        yaml([
          "type: custom:echarts-card",
          "show: { zoom: on, legend: off }",
          "series: [{ entity: sensor.a, invert: yes }]",
        ]),
      ).problems,
    ).toEqual([]);
  });

  it("says what the card itself would say, where it says it", () => {
    const messages = checkText(
      yaml([
        "- type: custom:echarts-card",
        "  span: { start: day, end: day }",
        "  series: [{ entity: sensor.a }]",
        "- type: custom:echarts-card",
        "  series:",
        "    - entity: sensor.a",
        "      transform: 'return x +;'",
        "- type: custom:echarts-card",
        "  all_series_config:",
        "    moving_average: -1h",
        "  series: [{ entity: sensor.a }]",
      ]),
    ).problems.map((problem) => [problem.line, problem.path, problem.message]);
    expect(messages).toEqual([
      [2, "span", "Use either span.start or span.end"],
      [
        7,
        "series[0].transform",
        expect.stringMatching(/^Invalid transform of sensor\.a: /),
      ],
      [
        10,
        "all_series_config.moving_average",
        "moving_average of sensor.a must be positive",
      ],
    ]);
  });

  it("finds a series' y-axis that is not there", () => {
    expect(
      checkText(
        yaml([
          "type: custom:echarts-card",
          "yaxis: [{ id: power }, { id: price }]",
          "series:",
          "  - entity: sensor.a",
          "    yaxis_id: powr",
        ]),
      ).problems,
    ).toEqual([
      {
        line: 5,
        column: 15,
        card: "",
        path: "series[0].yaxis_id",
        message: '"powr" is not the id of any yaxis; use one of: power, price',
      },
    ]);
  });

  it("reports YAML that does not parse", () => {
    const { problems } = checkText("views:\n  - cards: [\n");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ line: 3, card: "", path: "" });
  });

  it("reads every document of a file, and JSON", () => {
    const card = { type: CARD_TYPE, series: [{ entity: "sensor.a" }] };
    expect(
      checkText(`---\n${JSON.stringify(card)}\n---\n${JSON.stringify(card)}\n`).cards,
    ).toBe(2);
    expect(
      checkText(JSON.stringify({ data: { config: { views: [{ cards: [card] }] } } }))
        .cards,
    ).toBe(1);
  });

  it("leaves other cards alone", () => {
    expect(
      checkText(yaml(["type: entities", "entities: [sensor.a]", "grap_span: 1"])),
    ).toEqual({ cards: 0, problems: [] });
  });
});

describe("pathText", () => {
  it("writes a path as it reads in YAML", () => {
    expect(pathText(["views", 0, "cards", 2, "series", 1, "group_by"])).toBe(
      "views[0].cards[2].series[1].group_by",
    );
    expect(pathText([])).toBe("");
  });
});

describe("the examples", () => {
  it("need series, unless the Energy dashboard gives them", () => {
    const check = (config: Record<string, unknown>) =>
      checkCard({ type: CARD_TYPE, ...config }).map(({ message }) => message);
    expect(check({ energy_dashboard: true })).toEqual([]);
    expect(check({ energy_dashboard: false })).toEqual(["needs series"]);
    expect(check({})).toEqual(["needs series"]);
  });

  it.each(EXAMPLES.map((example) => [example.id, example.config]))(
    "of the demo's %s pass",
    (_, config) => {
      expect(checkCard({ type: CARD_TYPE, ...config })).toEqual([]);
    },
  );

  const readme = readFileSync("README.md", "utf8");
  const blocks = [...readme.matchAll(/```yaml\n([\s\S]*?)```/g)]
    .map((match) => match[1] ?? "")
    .filter((block) => block.includes(CARD_TYPE));

  it("of the README are there", () => {
    expect(blocks.length).toBeGreaterThan(15);
  });

  it.each(blocks.map((block, index) => [index + 1, block]))(
    "of the README, number %i, pass",
    (_, block) => {
      const checked = checkText(block);
      expect(checked.cards).toBeGreaterThan(0);
      expect(checked.problems).toEqual([]);
    },
  );
});
