import { describe, expect, it } from "vitest";
import { normalizeConfig } from "../src/config";
import { parseDuration } from "../src/duration";
import { CARD_REF, SCHEMA } from "../src/tools/schema";
import { closest, Unresolved, Validator } from "../src/tools/validate";

const validator = new Validator(SCHEMA);
const card = (extra: Record<string, unknown>) => ({
  type: "custom:echarts-card",
  series: [{ entity: "sensor.power" }],
  ...extra,
});
const issues = (extra: Record<string, unknown>) =>
  validator.validate(card(extra), CARD_REF);
describe("the options' schema", () => {
  it("takes a card with nothing but series", () => {
    expect(issues({})).toEqual([]);
  });

  it("takes a threshold with a value or an entity", () => {
    const of = (threshold: Record<string, unknown>) =>
      issues({ series: [{ entity: "sensor.a", color_threshold: [threshold] }] });
    expect(of({ value: 1, color: "red" })).toEqual([]);
    const limit = { entity: "sensor.b", attribute: "max", transform: "return x;" };
    expect(of({ ...limit, color: "red" })).toEqual([]);
    expect(of({ color: "red" })).not.toEqual([]);
    expect(of({ entity: "sensor.b" })).not.toEqual([]);
  });

  it.each([5, "5", "sensor.b", { entity: "sensor.b", transform: "return x;" }])(
    "takes %j as the end of a gauge, as the card does",
    (max) => {
      const series = [{ entity: "sensor.a", max }];
      expect(issues({ series })).toEqual([]);
      expect(() => normalizeConfig(card({ series }))).not.toThrow();
    },
  );

  it.each(["big", "~5", {}, true])("turns down %j as the end of a gauge", (max) => {
    const series = [{ entity: "sensor.a", max }];
    expect(issues({ series })).not.toEqual([]);
    expect(() => normalizeConfig(card({ series }))).toThrow();
  });

  it("needs the type and the series", () => {
    expect(validator.validate({}, CARD_REF).map((issue) => issue.message)).toEqual([
      "needs type",
      "needs series",
    ]);
  });

  it.each(["24h", "1h30min", "1 day", "-1d", "+2h", "250ms", "2 Weeks", "1.5h", 3600])(
    "takes %j as a duration, as the card does",
    (value) => {
      expect(issues({ graph_span: value })).toEqual([]);
      expect(() => parseDuration(value)).not.toThrow();
    },
  );

  it.each(["", "abc", "h", "5 parsecs", "1h-", "24x"])(
    "turns down %j as a duration, as the card does",
    (value) => {
      expect(issues({ graph_span: value })).toEqual([
        {
          path: ["graph_span"],
          message: `${JSON.stringify(value)}: Use a duration such as 90s, 30min, 6h, 2d, 1w, 1month or 1y.`,
        },
      ]);
      expect(() => parseDuration(value)).toThrow();
    },
  );

  it.each([0, -5, 1.5, "~0", "~ -10", "|+5|", "| -0.5 |", "auto", "12"])(
    "takes %j as an axis bound",
    (value) => {
      expect(issues({ yaxis: [{ min: value }] })).toEqual([]);
    },
  );

  it.each(["~", "|5|", "big", "~abc"])("turns down %j as an axis bound", (value) => {
    expect(issues({ yaxis: [{ max: value }] })[0]?.path).toEqual(["yaxis", 0, "max"]);
  });

  it.each([0, 5, 2.5, [8, 4], [6]])("takes %j as dashes, as the card does", (value) => {
    const series = [{ entity: "sensor.a", stroke_dash: value }];
    expect(issues({ series })).toEqual([]);
    expect(() => normalizeConfig(card({ series }))).not.toThrow();
  });

  it.each([
    [-5, [], "-5: Use a length such as 5, or a list of them such as [8, 4]."],
    [
      "dashed",
      [],
      '"dashed": Use a length such as 5, or a list of them such as [8, 4].',
    ],
    [[], [], "Use a length such as 5, or a list of them such as [8, 4]."],
    [[8, -4], [1], "should be more than 0, not -4"],
    [[0, 6], [0], "should be more than 0, not 0"],
  ])("turns down %j as dashes, as the card does", (value, at, message) => {
    const series = [{ entity: "sensor.a", stroke_dash: value }];
    expect(issues({ series })).toEqual([
      { path: ["series", 0, "stroke_dash", ...at], message },
    ]);
    expect(() => normalizeConfig(card({ series }))).toThrow(/stroke_dash/);
  });

  it("takes a title in Home Assistant's own format", () => {
    expect(issues({ header: { standard_format: true } })).toEqual([]);
    expect(issues({ header: { standard_format: "yes" } })).toEqual([
      {
        path: ["header", "standard_format"],
        message: 'should be true or false, not "yes"',
      },
    ]);
  });

  it.each([
    ["size", "small"],
    ["size", "large"],
    ["mode", "stacked"],
    ["mode", "compact"],
    ["mode", "table"],
  ])("takes %s: %s for the header, as the card does", (option, value) => {
    const header = { [option]: value };
    expect(issues({ header })).toEqual([]);
    expect(() => normalizeConfig(card({ header }))).not.toThrow();
  });

  it.each(["size", "mode"])("turns down another %s, as the card does", (option) => {
    const header = { [option]: "tiny" };
    expect(issues({ header })).toMatchObject([{ path: ["header", option] }]);
    expect(() => normalizeConfig(card({ header }))).toThrow(`${option} of header`);
  });

  it.each([
    "Kitchen",
    { type: "area" },
    [{ type: "text", text: "Upstairs" }, { type: "area" }],
  ])("takes %j as a name, as the card does", (name) => {
    const series = [{ entity: "sensor.a", name }];
    expect(issues({ series, mark_lines: [{ value: 1, name }] })).toEqual([]);
    expect(() => normalizeConfig(card({ series }))).not.toThrow();
  });

  it("turns down a name in parts without a type, as the card does", () => {
    const series = [{ entity: "sensor.a", name: [{ text: "Upstairs" }] }];
    expect(issues({ series })).not.toEqual([]);
    expect(() => normalizeConfig(card({ series }))).toThrow(/name of sensor.a/);
  });

  it("takes the names apexcharts-card uses", () => {
    expect(
      issues({
        chart_type: "radialBar",
        stacked: true,
        stack_type: "100%",
        span: { start: "isoWeek" },
        series: [
          { entity: "sensor.a", curve: "monotoneCubic", group_by: { func: "raw" } },
          { entity: "sensor.b", type: "column", stack_group: "energy" },
        ],
      }),
    ).toEqual([]);
  });

  it("takes what Home Assistant and other cards add to a card", () => {
    expect(
      issues({
        grid_options: { columns: 12, rows: 4 },
        layout_options: { grid_columns: 4 },
        view_layout: { position: "main" },
        visibility: [{ condition: "screen" }],
        card_mod: { style: "ha-card { color: red }" },
      }),
    ).toEqual([]);
  });

  it("names what apexcharts-card left behind", () => {
    expect(issues({ apex_config: {}, now: { show: true } })).toEqual([
      {
        path: ["apex_config"],
        message:
          "From apexcharts-card: rename it to echarts_options, with ECharts' option names.",
        atKey: true,
      },
      {
        path: ["now"],
        message: "From apexcharts-card: use show.now_marker instead.",
        atKey: true,
      },
    ]);
  });

  it("suggests the option meant", () => {
    expect(issues({ grap_span: "24h", graphSpan: "1d", zzz: 1 })).toEqual([
      {
        path: ["grap_span"],
        message: "is not an option. Did you mean graph_span?",
        atKey: true,
      },
      {
        path: ["graphSpan"],
        message: "is not an option. Did you mean graph_span?",
        atKey: true,
      },
      { path: ["zzz"], message: "is not an option", atKey: true },
    ]);
  });

  it("suggests the value meant, or lists them", () => {
    expect(
      issues({
        chart_type: "lines",
        show: { zoom: "maybe" },
        series: [{ entity: "sensor.a", group_by: { func: "average" } }],
      }),
    ).toEqual([
      {
        path: ["series", 0, "group_by", "func"],
        message: '"average" is not valid. Did you mean avg?',
      },
      { path: ["chart_type"], message: '"lines" is not valid. Did you mean line?' },
      {
        path: ["show", "zoom"],
        message: '"maybe" is not one of: true, false, on, off, slider.',
      },
    ]);
  });

  it("says what a value should have been", () => {
    expect(
      issues({
        hours_12: "yes",
        colors: "red",
        height: true,
        series: [{ entity: "sensor.a", float_precision: 1.5, opacity: 2 }],
      }).map((issue) => issue.message),
    ).toEqual([
      "should be a whole number, not 1.5",
      "should be at most 1, not 2",
      'should be true or false, not "yes"',
      'should be a list, not "red"',
      "should be a number or text, not true",
    ]);
  });

  it("goes into the branch of a choice that the value is", () => {
    expect(
      issues({
        series: [
          { entity: "sensor.a", compare: { offset: "1d", colour: "red" } },
          { entity: "sensor.b", compare: "yesterday" },
          { entity: "sensor.c", statistics: { period: "hourly" } },
          { entity: "sensor.d", statistics: "yes" },
          { entity: "sensor.e", percentiles: [50, 150] },
        ],
      }),
    ).toEqual([
      {
        path: ["series", 0, "compare", "colour"],
        message: "is not an option. Did you mean color?",
        atKey: true,
      },
      {
        path: ["series", 1, "compare"],
        message:
          '"yesterday": Use a duration such as 1d or 1w, or 1span for the period before.',
      },
      {
        path: ["series", 2, "statistics", "period"],
        message: '"hourly" is not valid. Did you mean hour?',
      },
      {
        path: ["series", 3, "statistics"],
        message: 'should be true or false or a mapping, not "yes"',
      },
      {
        path: ["series", 4, "percentiles", 1],
        message: "should be at most 100, not 150",
      },
    ]);
  });

  it("checks entity ids, actions and the series' list", () => {
    expect(
      issues({
        tap_action: "more-info",
        hold_action: { navigation_path: "/" },
        series: [{ entity: "Sensor Power" }, { name: "Nothing" }],
      }),
    ).toEqual([
      {
        path: ["series", 0, "entity"],
        message:
          '"Sensor Power": Use an entity id such as sensor.power, or a statistic\'s such as opower:energy.',
      },
      { path: ["series", 1], message: "Give each series an entity or a formula." },
      {
        path: ["tap_action"],
        message: '"more-info": Use an action, such as { action: more-info }.',
      },
      { path: ["hold_action"], message: "needs action" },
    ]);
  });

  it("takes a statistic without an entity in a series, and nowhere else", () => {
    expect(issues({ series: [{ entity: "opower:energy" }] })).toEqual([]);
    const marks = { series: [], mark_lines: [{ entity: "opower:energy" }] };
    expect(issues(marks).map(({ message }) => message)).toEqual([
      '"opower:energy": Use an entity id such as sensor.power.',
    ]);
  });

  it("asks each mark line for an entity or a value", () => {
    expect(issues({ mark_lines: [{ value: 25 }, { entity: "sensor.a" }] })).toEqual([]);
    expect(issues({ mark_lines: [{ name: "Target" }] })).toEqual([
      {
        path: ["mark_lines", 0],
        message: "Give each mark line an entity or a value.",
      },
    ]);
  });

  it("lets templates and tags stand for anything", () => {
    expect(
      issues({
        graph_span: "[[span]]",
        height: "${ vars[0] }",
        series: new Unresolved("!include", "series.yaml"),
      }),
    ).toEqual([]);
  });
});

describe("closest", () => {
  it.each([
    ["grap_span", "graph_span"],
    ["graphSpan", "graph_span"],
    ["GRAPH-SPAN", "graph_span"],
    ["average", "avg"],
    ["minimum", "min"],
    ["maximum", "max"],
  ])("finds %s for %s", (word, wanted) => {
    expect(closest(word, ["graph_span", "avg", "min", "max", "median", "first"])).toBe(
      wanted,
    );
  });

  it("finds nothing for what is nothing like the options", () => {
    expect(closest("colour_scheme", ["graph_span", "series"])).toBeUndefined();
  });
});
