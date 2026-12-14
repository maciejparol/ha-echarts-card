import { describe, expect, it, vi } from "vitest";
import { normalizeConfig } from "../src/config";
import {
  addState,
  attributePoints,
  clip,
  computeSeries,
  extendHistory,
  generatedPoints,
  loadSeries,
  statisticsFor,
} from "../src/data/series";
import type { HistorySource } from "../src/data/series";
import type { ChartType, Point } from "../src/types";
import { DAY, HOUR, NOW, entity, fakeHass } from "./fixtures";

const START = NOW - DAY;

const seriesOf = (series: Record<string, unknown>, chartType = "line") => {
  const [first] = normalizeConfig({
    type: "custom:echarts-card",
    chart_type: chartType,
    series: [series],
  }).series;
  if (!first) throw new Error("No series");
  return first;
};

const context = (chartType: ChartType = "line", hass = fakeHass()) => ({
  hass,
  start: START,
  end: NOW,
  now: NOW,
  chartType,
});

describe("computeSeries", () => {
  const history = {
    kind: "history" as const,
    states: [
      { t: START - 1000, s: "10" },
      { t: START + 1000, s: "20" },
      { t: START + 2000, s: "unavailable" },
      { t: START + 3000, s: "30" },
    ],
  };

  it("clips history to the window and extends the last state to now", () => {
    const result = computeSeries(seriesOf({ entity: "sensor.a" }), history, context());
    expect(result.points).toEqual([
      [START, 10],
      [START + 1000, 20],
      [START + 2000, null],
      [START + 3000, 30],
      [NOW, 30],
    ]);
    expect(result.value).toBe(30);
    expect(result.first).toBe(10);
    expect(result.extended).toBe(true);
  });

  it("does not extend columns", () => {
    const result = computeSeries(
      seriesOf({ entity: "sensor.a", type: "column" }),
      history,
      context(),
    );
    expect(result.points[result.points.length - 1]).toEqual([START + 3000, 30]);
    expect(result.extended).toBeUndefined();
  });

  it("transforms and inverts values", () => {
    const series = seriesOf({
      entity: "sensor.a",
      transform: "return Number(x) / 10;",
      invert: true,
      extend_to: false,
    });
    expect(computeSeries(series, history, context()).points[1]).toEqual([
      START + 1000,
      -2,
    ]);
  });

  it("reads attributes", () => {
    const series = seriesOf({ entity: "climate.a", attribute: "temperature" });
    const result = computeSeries(
      series,
      {
        kind: "history",
        states: [{ t: START + 1, s: "heat", a: { temperature: 21.5 } }],
      },
      context(),
    );
    expect(result.value).toBe(21.5);
  });

  it("groups by time", () => {
    const series = seriesOf({
      entity: "sensor.a",
      group_by: { func: "max", duration: "12h" },
    });
    expect(computeSeries(series, history, context()).points).toEqual([
      [START, 30],
      [START + 12 * HOUR, 30],
    ]);
  });

  it("aggregates the single value", () => {
    const series = seriesOf({ entity: "sensor.a", aggregate: "max", extend_to: false });
    expect(computeSeries(series, history, context()).value).toBe(30);
  });

  it("takes the current state when no history is needed", () => {
    const hass = fakeHass([entity("sensor.a", "42")]);
    const result = computeSeries(
      seriesOf({ entity: "sensor.a" }, "gauge"),
      { kind: "state" },
      context("gauge", hass),
    );
    expect(result).toEqual({ points: [[NOW, 42]], value: 42, first: null });
  });

  it("keeps the edges of bands", () => {
    const result = computeSeries(
      seriesOf({ entity: "sensor.a", type: "band" }),
      {
        kind: "band",
        lower: [[START + HOUR, 1]],
        upper: [[START + HOUR, 5]],
      },
      context(),
    );
    expect(result.points).toEqual([[START + HOUR, 1]]);
    expect(result.upper).toEqual([[START + HOUR, 5]]);
    expect(result.value).toBe(5);
  });

  it("puts the values of each day into a box", () => {
    const day = new Date(2026, 11, 4).getTime();
    const result = computeSeries(
      seriesOf({ entity: "sensor.a", type: "boxplot" }),
      {
        kind: "history",
        states: [1, 2, 3, 4, 5].map((value) => ({
          t: day + value * HOUR,
          s: `${value}`,
        })),
      },
      { ...context(), start: day, end: day + DAY },
    );
    expect(result.boxes).toEqual([
      { start: day, end: day + DAY, min: 1, q1: 2, median: 3, q3: 4, max: 5 },
    ]);
    expect(result.points).toEqual([[day, 3]]);
    expect(result.value).toBe(3);
  });

  it("reads the periods of an attribute, the current one as the value", () => {
    const prices = Array.from({ length: 48 }, (_, hour) => ({
      start: new Date(START + hour * HOUR).toISOString(),
      value: hour / 10,
    }));
    const hass = fakeHass([
      entity("sensor.price", "0", {
        today: prices.slice(0, 24),
        tomorrow: prices.slice(24),
      }),
    ]);
    const result = computeSeries(
      seriesOf({
        entity: "sensor.price",
        type: "column",
        data_attribute: ["today", "tomorrow"],
        transform: "return x * 2;",
      }),
      { kind: "attribute" },
      { ...context("line", hass), now: START + 5.5 * HOUR, end: NOW + DAY },
    );
    expect(result.points).toHaveLength(48);
    expect(result.step).toBe(HOUR);
    expect(result.value).toBe(1);
    expect(result.first).toBe(0);
  });

  it("keeps the states of timelines as text", () => {
    const result = computeSeries(
      seriesOf({ entity: "light.a" }, "timeline"),
      { kind: "history", states: [{ t: START + 1, s: "on" }] },
      context("timeline"),
    );
    expect(result.states).toEqual([{ t: START + 1, s: "on" }]);
  });
});

describe("history kept between updates", () => {
  it("reads only new states, and forgets those that left the window", () => {
    const series = seriesOf({ entity: "sensor.a" });
    const source: HistorySource = {
      kind: "history",
      states: [
        { t: START - 2000, s: "1" },
        { t: START - 1000, s: "2" },
        { t: START + 1000, s: "3" },
      ],
    };
    const first = computeSeries(series, source, context());
    expect(first.points.slice(0, 2)).toEqual([
      [START, 2],
      [START + 1000, 3],
    ]);
    addState(source, { t: START + 5000, s: "4" }, START + 1500);
    expect(source.states.map((state) => state.s)).toEqual(["3", "4"]);
    const next = computeSeries(series, source, { ...context(), start: START + 1500 });
    expect(next.points.slice(0, 2)).toEqual([
      [START + 1500, 3],
      [START + 5000, 4],
    ]);
    expect(source.points).toEqual([
      [START + 1000, 3],
      [START + 5000, 4],
    ]);
  });

  it("joins newer history to it, in place of the states seen live since then", async () => {
    const series = seriesOf({ entity: "sensor.a", offset: "-1h" });
    const source: HistorySource = {
      kind: "history",
      states: [
        { t: START - 1000, s: "1" },
        { t: START + 1000, s: "2" },
        { t: NOW - 500, s: "live" },
      ],
    };
    const callWS = vi.fn(() =>
      Promise.resolve({
        "sensor.a": [
          { s: "3", lu: (NOW - HOUR - 2000) / 1000 },
          { s: "4", lu: (NOW + 1000 - HOUR) / 1000 },
        ],
      }),
    );
    const next = await extendHistory(fakeHass([], callWS), series, source, NOW - 1000, {
      start: START + 2000,
      end: NOW + 5000,
    });
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        start_time: new Date(NOW - 1000 - HOUR).toISOString(),
        end_time: new Date(NOW + 5000 - HOUR).toISOString(),
        include_start_time_state: false,
      }),
    );
    expect(next.states).toEqual([
      { t: START + 1000, s: "2" },
      { t: NOW + 1000, s: "4" },
    ]);
    expect(source.states).toHaveLength(3);
  });

  it("reads them again for another series, or one that transforms them", () => {
    const source: HistorySource = { kind: "history", states: [{ t: START, s: "2" }] };
    computeSeries(seriesOf({ entity: "sensor.a" }), source, context());
    expect(
      computeSeries(seriesOf({ entity: "sensor.a", invert: true }), source, context())
        .value,
    ).toBe(-2);
    let factor = 10;
    const scaled = seriesOf({ entity: "sensor.a" });
    scaled.transform = (value) => Number(value) * factor;
    expect(computeSeries(scaled, source, context()).value).toBe(20);
    factor = 100;
    expect(computeSeries(scaled, source, context()).value).toBe(200);
  });
});

describe("attributePoints", () => {
  const at = (hour: number) => new Date(START + hour * HOUR).toISOString();

  it("reads the lists of prices and forecasts", () => {
    expect(
      attributePoints([
        { start: at(1), end: at(2), value: 0.5 },
        { start: at(0), end: at(1), value: "0.4" },
      ]),
    ).toEqual([
      [START, 0.4],
      [START + HOUR, 0.5],
    ]);
    expect(attributePoints([{ time: at(0), price: 1 }])).toEqual([[START, 1]]);
    expect(attributePoints([{ period_start: at(0), pv_estimate: 2 }])).toEqual([
      [START, 2],
    ]);
    expect(attributePoints([[START / 1000, 3]])).toEqual([[START, 3]]);
    expect(attributePoints({ [at(0)]: 4 })).toEqual([[START, 4]]);
  });

  it("uses the keys it is told", () => {
    expect(
      attributePoints([{ hour: at(0), cost: 5, value: 9 }], {
        time: "hour",
        value: "cost",
      }),
    ).toEqual([[START, 5]]);
  });

  it("reads nothing from other values", () => {
    expect(attributePoints("on")).toEqual([]);
    expect(attributePoints([{ label: "x" }])).toEqual([]);
  });
});

describe("statistics of a past period", () => {
  const midnight = new Date(2026, 11, 4).getTime();
  const recorder = vi.fn((message: Record<string, unknown>) => {
    const rows = [];
    const end = Date.parse(message.end_time as string);
    for (let at = midnight; at <= end; at += DAY) {
      const day = (at - midnight) / DAY + 1;
      rows.push({ start: at, end: at + DAY, change: day, min: day, max: day + 1 });
    }
    return Promise.resolve({ "sensor.energy": rows });
  });
  const span = { start: midnight, end: midnight + 2 * DAY };
  const shown = async (options: Record<string, unknown>) => {
    const series = seriesOf({ entity: "sensor.energy", ...options });
    const hass = fakeHass([], recorder);
    const source = await loadSeries(hass, series, span, "line");
    return computeSeries(series, source, { ...context("line", hass), ...span });
  };

  it("leaves out the day that begins where the period ends", async () => {
    const statistics = { period: "day", type: "change" };
    const result = await shown({ type: "column", statistics, aggregate: "sum" });
    expect(result.points).toEqual([
      [midnight, 1],
      [midnight + DAY, 2],
    ]);
    expect(result.value).toBe(3);
  });

  it("ends a band with the period", async () => {
    const result = await shown({ type: "band", statistics: { period: "day" } });
    expect(result.points).toHaveLength(2);
    expect(result.upper).toHaveLength(2);
  });

  it("keeps the last day when its value is placed at its end", async () => {
    const statistics = { period: "day", type: "change", align: "end" };
    const result = await shown({ statistics });
    expect(result.points).toEqual([
      [midnight + DAY, 1],
      [midnight + 2 * DAY, 2],
    ]);
  });
});

describe("clip", () => {
  const points: Point[] = [
    [0, 1],
    [10, 2],
    [10, 3],
    [20, 4],
  ];

  it("keeps a point on the start, and every point at the same time", () => {
    expect(clip(points, 10, 20)).toEqual(points.slice(1));
    expect(clip(points, 0, 10)).toEqual(points.slice(0, 3));
  });

  it("carries the value before an empty window across it", () => {
    expect(clip(points, 12, 18)).toEqual([[12, 3]]);
    expect(clip(points, 25, 30)).toEqual([[25, 4]]);
    expect(clip(points, -5, -1)).toEqual([]);
  });

  it("leaves the points it was given alone", () => {
    const copy = structuredClone(points);
    clip(points, 5, 15)[0] = [0, 0];
    expect(points).toEqual(copy);
  });

  it("moves the last point before the window to its start", () => {
    expect(
      clip(
        [
          [0, 1],
          [5, 2],
          [15, 3],
          [25, 4],
        ],
        10,
        20,
      ),
    ).toEqual([
      [10, 2],
      [15, 3],
    ]);
  });
});

describe("generatedPoints", () => {
  it("reads pairs and x/y objects", () => {
    expect(
      generatedPoints([
        [1, "2"],
        { x: "1970-01-01T00:00:00.002Z", y: 3 },
        ["not a time", 1],
      ]),
    ).toEqual([
      [1, 2],
      [2, 3],
    ]);
  });

  it("needs a list", () => {
    expect(() => generatedPoints({})).toThrow(/list/);
  });
});

describe("loadSeries", () => {
  const span = { start: START, end: NOW };

  it("needs no history for the current state", async () => {
    const callWS = vi.fn(() => Promise.resolve({}));
    const source = await loadSeries(
      fakeHass([], callWS),
      seriesOf({ entity: "sensor.a" }, "donut"),
      span,
      "donut",
    );
    expect(source).toEqual({ kind: "state" });
    expect(callWS).not.toHaveBeenCalled();
  });

  it("loads history moved by the offset", async () => {
    const callWS = vi.fn(() =>
      Promise.resolve({ "sensor.a": [{ s: "1", lu: (START - DAY) / 1000 }] }),
    );
    const source = await loadSeries(
      fakeHass([], callWS),
      seriesOf({ entity: "sensor.a", offset: "-1d" }),
      span,
      "line",
    );
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({ start_time: new Date(START - DAY).toISOString() }),
    );
    expect(source).toEqual({ kind: "history", states: [{ t: START, s: "1" }] });
  });

  it("loads statistics", async () => {
    const callWS = vi.fn(() =>
      Promise.resolve({ "sensor.a": [{ start: START, end: START + DAY, max: 9 }] }),
    );
    const source = await loadSeries(
      fakeHass([], callWS),
      seriesOf({ entity: "sensor.a", statistics: { type: "max", period: "day" } }),
      span,
      "line",
    );
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({ period: "day", types: ["max"] }),
    );
    expect(source).toEqual({ kind: "points", points: [[START, 9]] });
  });

  describe("5-minute statistics", () => {
    const MINUTE = 60_000;
    const row = (start: number, length: number, value: number) => ({
      start,
      end: start + length,
      mean: value,
      change: value,
    });
    const load = async (
      kept: number,
      type: string,
      hourly = [0, 1, 2, 3].map((hour) => row(START + hour * HOUR, HOUR, hour)),
    ) => {
      const callWS = vi.fn((message: Record<string, unknown>) => {
        const start = Date.parse(message.start_time as string);
        const end = Date.parse(message.end_time as string);
        const rows =
          message.period === "hour"
            ? hourly
            : [0, 5]
                .map((minute) => row(START + kept + minute * MINUTE, 5 * MINUTE, 9))
                .filter((item) => item.start < NOW);
        return Promise.resolve({
          "sensor.a": rows.filter((item) => item.start >= start && item.start <= end),
        });
      });
      const source = await loadSeries(
        fakeHass([], callWS),
        seriesOf({ entity: "sensor.a", statistics: { type, period: "5minute" } }),
        span,
        "line",
      );
      const points = source.kind === "points" ? source.points : [];
      return {
        asked: callWS.mock.calls.map(([message]) => message.period),
        points: points.map(([at, value]) => [(at - START) / MINUTE, value]),
      };
    };

    it("asks for nothing more when they cover the window", async () => {
      expect(await load(5 * MINUTE, "mean")).toEqual({
        asked: ["5minute"],
        points: [
          [5, 9],
          [10, 9],
        ],
      });
    });

    it("puts hourly ones before those that are gone", async () => {
      expect(await load(2 * HOUR + 10 * MINUTE, "mean")).toEqual({
        asked: ["5minute", "hour"],
        points: [
          [0, 0],
          [60, 1],
          [130, 9],
          [135, 9],
        ],
      });
    });

    it("are hourly in a window older than all of them", async () => {
      const { points } = await load(2 * DAY, "mean");
      expect(points).toEqual([
        [0, 0],
        [60, 1],
        [120, 2],
        [180, 3],
      ]);
    });

    it("do not mix changes over 5 minutes with changes over an hour", async () => {
      const { points } = await load(2 * HOUR + 10 * MINUTE, "change");
      expect(points).toEqual([
        [0, 0],
        [60, 1],
        [120, 2],
        [180, 3],
      ]);
    });

    it("stay as they are for a sensor that is new", async () => {
      const { points } = await load(3 * HOUR + 10 * MINUTE, "change", [
        row(START + 3 * HOUR, HOUR, 3),
      ]);
      expect(points).toEqual([
        [190, 9],
        [195, 9],
      ]);
    });
  });

  it("loads the minimum, mean and maximum for boxes", async () => {
    const callWS = vi.fn(() =>
      Promise.resolve({
        "sensor.a": [{ start: START, end: START + DAY, min: 1, mean: 4, max: 9 }],
      }),
    );
    const source = await loadSeries(
      fakeHass([], callWS),
      seriesOf({ entity: "sensor.a", type: "boxplot", statistics: true }),
      span,
      "line",
    );
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({ period: "day", types: ["min", "mean", "max"] }),
    );
    expect(source).toEqual({
      kind: "boxes",
      boxes: [
        {
          start: START,
          end: START + DAY,
          min: 1,
          q1: null,
          median: 4,
          q3: null,
          max: 9,
        },
      ],
    });
  });

  it("loads nothing for lists in attributes", async () => {
    const callWS = vi.fn(() => Promise.resolve({}));
    const source = await loadSeries(
      fakeHass([], callWS),
      seriesOf({ entity: "sensor.a", data_attribute: "raw_today" }),
      span,
      "line",
    );
    expect(source).toEqual({ kind: "attribute" });
    expect(callWS).not.toHaveBeenCalled();
  });

  it("runs data generators", async () => {
    const series = seriesOf({
      entity: "sensor.a",
      data_generator: "return [[start.getTime(), 1], [end.getTime(), 2]];",
    });
    await expect(loadSeries(fakeHass(), series, span, "line")).resolves.toEqual({
      kind: "points",
      points: [
        [START, 1],
        [NOW, 2],
      ],
    });
  });

  it("falls back to history when a heatmap's entity has no statistics", async () => {
    const callWS = vi.fn((message: Record<string, unknown>) =>
      Promise.resolve(
        message.type === "recorder/statistics_during_period" ? {} : { "sensor.a": [] },
      ),
    );
    const source = await loadSeries(
      fakeHass([], callWS),
      seriesOf({ entity: "sensor.a" }, "heatmap"),
      span,
      "heatmap",
    );
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(source).toEqual({ kind: "history", states: [] });
  });
});

describe("statisticsFor", () => {
  it("chooses the change of totals for heatmaps", () => {
    const hass = fakeHass([
      entity("sensor.energy", "5", { state_class: "total_increasing" }),
    ]);
    expect(
      statisticsFor(seriesOf({ entity: "sensor.energy" }, "heatmap"), hass, "heatmap"),
    ).toEqual({
      type: "change",
      period: "hour",
      align: "start",
    });
  });

  it("chooses daily means for calendars", () => {
    expect(
      statisticsFor(
        seriesOf({ entity: "sensor.t" }, "calendar"),
        fakeHass(),
        "calendar",
      ),
    ).toEqual({ type: "mean", period: "day", align: "start" });
  });

  it("loads no statistics for lines unless asked", () => {
    expect(
      statisticsFor(seriesOf({ entity: "sensor.t" }), fakeHass(), "line"),
    ).toBeUndefined();
  });
});
