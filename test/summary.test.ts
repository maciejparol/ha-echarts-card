import { describe, expect, it } from "vitest";
import { statOf } from "../src/data/summary";
import { withLimits, limitEntities } from "../src/data/thresholds";
import { normalizeConfig } from "../src/config";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import type { Point, Stat } from "../src/types";
import { checkCard } from "../src/tools/check";
import { HOUR, NOW, buildContext, computed, entity, fakeHass } from "./fixtures";

const START = NOW - 4 * HOUR;
const POINTS: Point[] = [
  [START, 2],
  [START + HOUR, null],
  [START + 2 * HOUR, 6],
  [START + 3 * HOUR, 4],
];

describe("statOf", () => {
  it.each<[Stat, number]>([
    ["min", 2],
    ["max", 6],
    ["range", 4],
    ["avg", 4],
    ["sum", 12],
    ["diff", 2],
    ["median", 4],
    ["p100", 6],
  ])("finds the %s", (stat, value) => {
    expect(statOf({ points: POINTS }, stat, NOW, false)).toBe(value);
  });

  it("weighs by time", () => {
    const points: Point[] = [
      [START, 2],
      [NOW - HOUR, 10],
    ];
    expect(statOf({ points }, "time_avg", NOW, true)).toBe(4);
    expect(statOf({ points }, "median", NOW, true)).toBe(2);
  });

  it("spans a band, and has nothing for no points", () => {
    const band = { points: [[START, 1]] as Point[], upper: [[START, 9]] as Point[] };
    expect(statOf(band, "range", NOW, false)).toBe(8);
    expect(statOf(band, "avg", NOW, false)).toBeNull();
    for (const stat of ["min", "avg", "diff", "p50"] as const) {
      expect(statOf({ points: [] }, stat, NOW, false)).toBeNull();
    }
  });
});

describe("show.chart_stats", () => {
  const linesOf = (raw: Json) =>
    (
      buildOption(
        buildContext({ series: [{ entity: "sensor.a", unit: "W", ...raw }] }, [
          computed(POINTS),
        ]),
      ).series as Json[]
    ).find(({ id }) => id === "s0-stats")?.markLine as
      { data: { yAxis: number; name: string }[] } | undefined;

  it("draws a line at each", () => {
    expect(linesOf({ show: { chart_stats: ["max", "p0"] } })?.data).toEqual([
      { yAxis: 6, name: "max" },
      { yAxis: 2, name: "P0" },
    ]);
    expect(linesOf({ show: { chart_stats: "min" }, stack: "a" })).toBeUndefined();
    expect(linesOf({})).toBeUndefined();
  });

  it.each([
    { chart_stats: ["sum"] },
    { header_stats: ["mean"] },
    { header_stats: "p101" },
  ])("refuses %j", (show) => {
    const card = {
      type: "custom:echarts-card",
      series: [{ entity: "sensor.a", show }],
    };
    expect(() => normalizeConfig(card)).toThrow("or a percentile such as p95");
    expect(checkCard(card)).toHaveLength(1);
  });
});

describe("the ends of a y-axis from entities", () => {
  const raw = {
    type: "custom:echarts-card",
    series: [{ entity: "sensor.a" }],
    yaxis: [{ min: "input_number.low", max: "~input_number.high" }],
  };
  const config = normalizeConfig(raw);

  it("follow their states", () => {
    expect(checkCard(raw)).toEqual([]);
    expect(limitEntities(config)).toEqual(["input_number.low", "input_number.high"]);
    const hass = fakeHass([
      entity("input_number.low", "-5"),
      entity("input_number.high", "30"),
    ]);
    expect(withLimits(config, hass).yaxis).toEqual([{ min: -5, max: "~30" }]);
  });

  it("are automatic without a number", () => {
    const hass = fakeHass([entity("input_number.low", "unavailable")]);
    expect(withLimits(config, hass).yaxis).toEqual([
      { min: undefined, max: undefined },
    ]);
    const option = buildOption(buildContext(raw, [computed(POINTS)]));
    expect((option.yAxis as Json[])[0]).toMatchObject({
      min: undefined,
      max: undefined,
    });
  });

  it("leave numbers as they are", () => {
    const numbers = normalizeConfig({ ...raw, yaxis: [{ min: "1.5", max: "|+2.5|" }] });
    expect(limitEntities(numbers)).toEqual([]);
    expect(withLimits(numbers, fakeHass())).toBe(numbers);
  });
});
