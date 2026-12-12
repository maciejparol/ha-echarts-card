import { describe, expect, it } from "vitest";
import { normalizeConfig } from "../src/config";
import { movingAverage, weightedQuantiles } from "../src/data/stats";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import { trendOf } from "../src/options/overlays";
import { DAY, HOUR, NOW, buildContext, computed } from "./fixtures";
import { tracksOf } from "../src/tracks";

const START = NOW - DAY;

describe("moving averages", () => {
  it("weigh each value by how long it held", () => {
    const points: [number, number][] = [
      [0, 10],
      [HOUR, 20],
      [3 * HOUR, 20],
    ];
    expect(movingAverage(points, 2 * HOUR, true)).toEqual([
      [0, 10],
      [HOUR, 10],
      [3 * HOUR, 20],
    ]);
    expect(
      movingAverage([...points.slice(0, 2), [2 * HOUR, 0]], 2 * HOUR, true),
    ).toEqual([
      [0, 10],
      [HOUR, 10],
      [2 * HOUR, 15],
    ]);
  });

  it("take each column alike", () => {
    expect(
      movingAverage(
        [
          [0, 1],
          [HOUR, 3],
          [2 * HOUR, null],
          [3 * HOUR, 8],
        ],
        2 * HOUR,
        false,
      ),
    ).toEqual([
      [0, 1],
      [HOUR, 2],
      [3 * HOUR, 8],
    ]);
  });
});

describe("weighted quantiles", () => {
  it("find the value below which a share of the time went", () => {
    const pairs: [number, number][] = [
      [5, 1],
      [1, 8],
      [9, 1],
    ];
    expect(weightedQuantiles(pairs, [0.5, 0.85, 1])).toEqual([1, 5, 9]);
    expect(weightedQuantiles(pairs, [1, 0.5])).toEqual([9, 1]);
    expect(weightedQuantiles([], [0.5])).toEqual([null]);
  });
});

describe("overlays", () => {
  const rising = computed([
    [START, 10],
    [START + 12 * HOUR, 16],
    [START + DAY, 22],
  ]);

  it("fit a trend through the window", () => {
    const trend = trendOf(rising.points);
    expect(trend?.from).toEqual([START, 10]);
    expect(trend?.to[1]).toBeCloseTo(22);
    expect((trend?.slopePerMs ?? 0) * HOUR).toBeCloseTo(0.5);
  });

  it("draw a trend, an average and percentiles with the series", () => {
    const context = buildContext(
      {
        series: [
          {
            entity: "sensor.t",
            name: "Room",
            unit: "°C",
            trendline: true,
            moving_average: "6h",
            percentiles: [10, 50, 90],
          },
        ],
      },
      [rising],
    );
    const option = buildOption(context);
    const list = option.series as Json[];
    expect(list.map((item) => item.id)).toEqual([
      "s0",
      "s0-average",
      "s0-trend",
      "s0-percentiles",
      "s0-pulse",
    ]);
    expect(list.every((item) => item.name === "Room")).toBe(true);
    expect((list[0]?.lineStyle as Json).opacity).toBe(0.4);
    const label = (list[2]?.endLabel as Json).formatter as () => string;
    expect(label()).toBe("Trend ▲ 0.5 °C/h");
    const marks = list[3]?.markLine as Json;
    expect((marks.data as Json[]).map((mark) => [mark.name, mark.yAxis])).toEqual([
      ["P10", 10],
      ["Median", 10],
      ["P90", 16],
    ]);
    const tooltip = (option.tooltip as Json).formatter as (params: Json[]) => string;
    expect(
      tooltip([
        { seriesId: "s0", axisValue: START + DAY, value: [START + DAY, 22] },
        { seriesId: "s0-average", axisValue: START + DAY, value: [START + DAY, 16] },
      ]),
    ).toContain("Moving average");
  });

  it("give the average a dot under the pointer and the trend none", () => {
    const option = buildOption(
      buildContext(
        { series: [{ entity: "sensor.a", moving_average: "6h", trendline: true }] },
        [
          computed([
            [START, 1],
            [START + DAY, 5],
            [NOW, 9],
          ]),
        ],
      ),
    );
    expect(tracksOf(option).map(({ id }) => id)).toEqual(["s0", "s0-average"]);
  });

  it("need a positive window and percentiles from 0 to 100", () => {
    const config = (series: Json) =>
      normalizeConfig({
        type: "custom:echarts-card",
        series: [{ entity: "sensor.t", ...series }],
      });
    expect(config({ percentiles: 95 }).series[0]?.percentiles).toEqual([95]);
    expect(() => config({ moving_average: "0h" })).toThrow(/moving_average/);
    expect(() => config({ percentiles: [120] })).toThrow(/percentiles/);
  });
});
