import { describe, expect, it, vi } from "vitest";
import { normalizeConfig } from "../src/config";
import { computeAll } from "../src/data/formula";
import { loadSeries, type Computed, type Source } from "../src/data/series";
import { parseExpression } from "../src/expression";
import { checkCard } from "../src/tools/check";
import type { Point } from "../src/types";
import { DAY, HOUR, NOW, entity, fakeHass } from "./fixtures";

const MIDNIGHT = new Date(NOW).setHours(0, 0, 0, 0);
const at = (hour: number) => MIDNIGHT + hour * HOUR;
const HOURLY = { months: 0, ms: HOUR };
const DAILY = { months: 0, ms: DAY };

const read = (raw: Record<string, unknown>) =>
  normalizeConfig({ type: "custom:echarts-card", ...raw });

const history = (...states: [hour: number, state: string][]): Source => ({
  kind: "history",
  states: states.map(([hour, s]) => ({ t: at(hour), s })),
});

const buckets = (adds: boolean, points: Point[], duration = HOURLY): Source => ({
  kind: "points",
  points,
  grid: { duration, adds },
});

const compute = (
  raw: Record<string, unknown>,
  sources: (Source | undefined)[],
  { start = MIDNIGHT, end = MIDNIGHT + DAY, now = NOW } = {},
): Computed[] => {
  const config = read(raw);
  const all = config.series.map(
    (series, index): Source | undefined =>
      sources[index] ?? (series.formula ? { kind: "formula" } : undefined),
  );
  return computeAll(config, all, {
    hass: fakeHass(),
    start,
    end,
    now,
    chartType: config.chartType,
  });
};

const pair = (formula: string, rest: Record<string, unknown> = {}) => ({
  series: [
    { entity: "sensor.a", id: "a" },
    { entity: "sensor.b", id: "b" },
    { formula, ...rest },
  ],
});

describe("parseExpression", () => {
  const VALUES = new Map<string, number | null>([
    ["a", 6],
    ["b", 3],
    ["zużycie_1", 0.1],
    ["none", null],
    ["zero", 0],
  ]);

  it.each<[string, number | null]>([
    ["a + b * 2", 12],
    ["(a + b) * 2", 18],
    ["a - b - 1", 2],
    ["a / b / 2", 1],
    ["-a + -(b - 1)", -8],
    ["a--b", 9],
    [".5*a", 3],
    ["min(a, b, 1) + max(a, b) + abs(-b)", 10],
    ["zużycie_1 + 0.2", 0.3],
    ["a + none", null],
    ["max(a, none)", null],
    ["a / zero", null],
  ])("%s", (text, value) => {
    expect(parseExpression(text).valueOf(VALUES)).toBe(value);
  });

  it.each([
    ["a +", "a value is missing before the end"],
    ["a b", '+, -, * or / is missing before "b"'],
    ["(a", '")" is missing before the end'],
    ["a ^ 2", '"^" is not allowed'],
    ["sensor.a", '"." is not allowed'],
    ["round(a)", "there is no function round; use one of: min, max, abs"],
    ["min + a", "min needs brackets"],
    ["abs(a, b)", "abs takes one value"],
    ["", "a value is missing before the end"],
  ])("refuses %j", (text, message) => {
    expect(() => parseExpression(text)).toThrow(message);
  });

  it("knows which results add up over time", () => {
    const adds = new Set(["a", "b"]);
    const addsUp = (text: string) => parseExpression(text).addsUp(adds);
    expect(["a + b", "a * price", "-a / 2", "max(a, b)"].map(addsUp)).toEqual(
      Array(4).fill(true),
    );
    expect(["a / b", "a * b", "a + 1", "price", "1 / a"].map(addsUp)).toEqual(
      Array(5).fill(false),
    );
  });
});

describe("a formula in the configuration", () => {
  const problems = (series: Record<string, unknown>[], rest = {}) =>
    checkCard({ type: "custom:echarts-card", series, ...rest });
  const a = { entity: "sensor.a", id: "a" };

  it("finds its series, wherever they are", () => {
    const { series } = read({ series: [{ formula: "a * b" }, a, { ...a, id: "b" }] });
    expect([...(series[0]?.formula?.operands ?? [])]).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expect(series[0]).toMatchObject({ entity: "a * b", statistics: undefined });
  });

  it.each([
    [[a, { formula: "a * c" }], ["series", 1, "formula"], "no series has the id c"],
    [[a, { formula: "2 * 3" }], ["series", 1, "formula"], "it uses no series"],
    [[a, { formula: "a +" }], ["series", 1, "formula"], "a value is missing"],
    [[a, { formula: "x", id: "x" }], ["series", 1, "formula"], "it uses itself"],
    [
      [a, { formula: "a + y", id: "x" }, { formula: "x", id: "y" }],
      ["series", 1, "formula"],
      "it uses itself",
    ],
    [[a, a], ["series", 0], 'two series have "a"'],
    [[a, { formula: "a", offset: "1d" }], ["series", 1], "set it on the series"],
    [[a, { formula: "a", type: "band" }], ["series", 1, "formula"], "type band"],
    [
      [{ ...a, type: "boxplot" }, { formula: "a" }],
      ["series", 1, "formula"],
      "a is a boxplot",
    ],
  ])("refuses %j", (series, path, message) => {
    const [issue, ...rest] = problems(series);
    expect(rest).toEqual([]);
    expect(issue?.message).toContain(message);
    expect(issue?.path.slice(0, 2)).toEqual(path.slice(0, 2));
  });

  it("checks ids and charts", () => {
    expect(problems([{ ...a, id: "zużycie" }, { formula: "zużycie / 2" }])).toEqual([]);
    for (const id of ["two words", "1st", "min"]) {
      expect(problems([{ ...a, id }])).toHaveLength(1);
      expect(() => read({ series: [{ ...a, id }] })).toThrow("must be one word");
    }
    expect(problems([{ name: "Nothing" }])[0]?.message).toContain("or a formula");
    expect(() =>
      read({ chart_type: "timeline", series: [a, { formula: "a" }] }),
    ).toThrow("not for chart_type timeline");
  });

  it("leaves out what all_series_config says about entities", () => {
    const { series } = read({
      all_series_config: { statistics: true, type: "column", offset: "-1d" },
      series: [a, { formula: "a" }],
    });
    expect(series[1]).toMatchObject({
      type: "column",
      statistics: undefined,
      offset: { months: 0, ms: 0 },
    });
  });
});

describe("a formula over time", () => {
  it("is calculated whenever a state changes, up to now", () => {
    const [, , sum] = compute(pair("a - b"), [
      history([0, "10"], [4, "20"]),
      history([2, "1"], [4, "2"], [6, "unavailable"], [8, "3"]),
    ]);
    expect(sum?.points).toEqual([
      [at(0), null],
      [at(2), 9],
      [at(4), 18],
      [at(6), null],
      [at(8), 17],
      [NOW, 17],
    ]);
    expect(sum).toMatchObject({ value: 17, first: 9, extended: true });
  });

  it("weighs a price by how long it lasted in each hour", () => {
    const [, , cost] = compute(pair("a * b", { type: "column", aggregate: "sum" }), [
      buckets(true, [
        [at(0), 2],
        [at(1), 4],
        [at(2), 1],
      ]),
      history([0, "1"], [1.25, "2"]),
    ]);
    expect(cost?.points).toEqual([
      [at(0), 2],
      [at(1), 7],
      [at(2), 2],
    ]);
    expect(cost?.value).toBe(11);
  });

  it("does not count a day's energy once for every price", () => {
    const prices = Array.from({ length: 24 }, (_, hour): [number, string] => [
      hour,
      hour < 12 ? "1" : "3",
    ]);
    const [, , cost] = compute(
      pair("a * b", { aggregate: "sum" }),
      [buckets(true, [[at(0), 10]], DAILY), history(...prices)],
      { now: MIDNIGHT + 2 * DAY },
    );
    expect(cost?.points).toEqual([[at(0), 20]]);
  });

  it("brings hours to days: changes add up, means are averaged", () => {
    const hours = Array.from({ length: 24 }, (_, hour): Point => [at(hour), 2]);
    const [, , ratio, , nested] = compute(
      {
        series: [
          { entity: "sensor.a", id: "a" },
          { entity: "sensor.b", id: "b" },
          { formula: "a / b" },
          { formula: "2 * b", id: "double" },
          { formula: "a / double" },
        ],
      },
      [buckets(true, [[at(0), 96]], DAILY), buckets(true, hours)],
    );
    expect(ratio?.points).toEqual([[at(0), 2]]);
    expect(nested?.points).toEqual([[at(0), 1]]);
    const [, , mean] = compute(pair("a * b"), [
      buckets(true, [[at(0), 96]], DAILY),
      buckets(false, hours),
    ]);
    expect(mean?.points).toEqual([[at(0), 192]]);
  });

  it("pairs an hour cut by the start of the window with the same hour", () => {
    const rows: Point[] = [
      [at(0), 1],
      [at(1), 2],
      [at(2), 3],
    ];
    const [, , sum] = compute(
      pair("a + b"),
      [buckets(true, rows), buckets(true, rows)],
      { start: at(0.5), end: at(3) },
    );
    expect(sum?.points).toEqual([
      [at(0.5), 2],
      [at(1), 4],
      [at(2), 6],
    ]);
  });

  it("adds up its hours to days with group_by", () => {
    const start = MIDNIGHT - DAY;
    const hours = Array.from({ length: 48 }, (_, hour): Point => [
      start + hour * HOUR,
      1,
    ]);
    const group_by = { func: "sum", duration: "1d" };
    const [, , cost] = compute(
      pair("a * b", { group_by, invert: true }),
      [buckets(true, hours), { kind: "history", states: [{ t: start, s: "0.5" }] }],
      { start, now: MIDNIGHT + DAY },
    );
    expect(cost?.points).toEqual([
      [start, -12],
      [MIDNIGHT, -12],
    ]);
  });

  it("does not hold a sensor into the future of a price list", () => {
    const prices = [0, 6, 12, 18].map((hour): Point => [at(hour), hour]);
    const [, , cost] = compute(pair("a + b"), [
      history([0, "1"]),
      { kind: "forecast", points: prices },
    ]);
    expect(cost?.points).toEqual([
      [at(0), 1],
      [at(6), 7],
      [at(12), 13],
    ]);
    const [, , scaled] = compute(pair("b * 2"), [
      history([0, "1"]),
      { kind: "forecast", points: prices },
    ]);
    expect(scaled?.points.at(-1)?.[0]).toBeGreaterThanOrEqual(at(18));
    expect(scaled?.value).toBe(24);
  });

  it("is empty when what it uses is", () => {
    const [, , none] = compute(pair("a + b"), [history(), history()]);
    expect(none).toMatchObject({ points: [], value: null });
    const [, , unloaded] = compute(pair("a + b"), [history()]);
    expect(unloaded).toMatchObject({ points: [], value: null });
  });
});

describe("a formula in a chart of one value", () => {
  const donut = (rest: Record<string, unknown> = {}) => ({
    chart_type: "donut",
    series: [
      { entity: "sensor.a", id: "a" },
      { entity: "sensor.b", id: "b" },
      { formula: "a - b", ...rest },
    ],
  });
  const hass = fakeHass([entity("sensor.a", "10"), entity("sensor.b", "4")]);

  it("takes the values shown", () => {
    const config = read(donut());
    const context = {
      hass,
      start: at(0),
      end: NOW,
      now: NOW,
      chartType: "donut" as const,
    };
    const sources: Source[] = [
      { kind: "state" },
      { kind: "state" },
      { kind: "formula" },
    ];
    expect(computeAll(config, sources, context)[2]?.value).toBe(6);
  });

  it("loads the history when it is calculated over time first", async () => {
    const span = { start: at(0), end: NOW };
    const kinds = async (rest?: Record<string, unknown>) => {
      const { series } = read(donut(rest));
      const sources = await Promise.all(
        series.map((item) => loadSeries(hass, item, span, "donut")),
      );
      return sources.map(({ kind }) => kind);
    };
    expect(await kinds()).toEqual(["state", "state", "formula"]);
    expect(await kinds({ aggregate: "max" })).toEqual([
      "history",
      "history",
      "formula",
    ]);
  });
});

describe("compare of a formula", () => {
  const raw = {
    graph_span: "24h",
    span: { start: "day" },
    series: [
      { entity: "sensor.a", id: "a" },
      { entity: "sensor.b", id: "b" },
      { formula: "a * b", id: "cost", aggregate: "sum" },
      { formula: "cost * 2", aggregate: "sum", compare: "1d" },
    ],
  };

  it("uses the same series from earlier, unseen", () => {
    const { series } = read(raw);
    const ghost = series[4];
    expect(ghost).toMatchObject({ role: "compare", compareOf: 3 });
    expect([...(ghost?.formula?.operands ?? [])]).toEqual([["cost", 5]]);
    expect([...(series[5]?.formula?.operands ?? [])]).toEqual([
      ["a", 6],
      ["b", 7],
    ]);
    expect(
      series
        .slice(5)
        .map(({ id, role, offset, show }) => [
          id,
          role,
          offset.ms,
          show.in_chart || show.in_header || show.in_legend,
        ]),
    ).toEqual([
      ["s5", "operand", 0, false],
      ["s6", "operand", -DAY, false],
      ["s7", "operand", -DAY, false],
    ]);
  });

  it("tells the value up to the same hour", () => {
    const hours = (count: number, value: number) =>
      buckets(
        true,
        Array.from({ length: count }, (_, hour): Point => [at(hour), value]),
      );
    const price = history([0, "1"]);
    const sources = [hours(11, 2), price, undefined, undefined, undefined, undefined];
    const [, , , today, before] = compute(raw, [...sources, hours(24, 1), price]);
    expect(today?.value).toBe(44);
    expect(before?.points.length).toBeGreaterThanOrEqual(11);
    expect(before?.soFar).toBe(22);
    const daily = (value: number) => buckets(true, [[at(0), value]], DAILY);
    const whole = [daily(5), price, undefined, undefined, undefined, undefined];
    const days = compute(raw, [...whole, daily(9), price]);
    expect(days[4]?.soFar).toBeNull();
  });
});

describe("the grid of statistics", () => {
  it("is hourly where 5-minute ones were not kept, and ends with the window", async () => {
    const rows = [0, 1, 2].map((hour) => ({
      start: at(hour),
      end: at(hour + 1),
      change: hour,
    }));
    const hass = fakeHass(
      [],
      vi.fn(() => Promise.resolve({ "sensor.a": rows })),
    );
    const [series] = read({
      series: [
        { entity: "sensor.a", statistics: { type: "change", period: "5minute" } },
      ],
    }).series;
    if (!series) throw new Error("no series");
    const source = await loadSeries(hass, series, { start: at(0), end: at(2) }, "line");
    expect(source).toEqual({
      kind: "points",
      points: [
        [at(0), 0],
        [at(1), 1],
      ],
      grid: { duration: HOURLY, adds: true },
    });
  });
});
