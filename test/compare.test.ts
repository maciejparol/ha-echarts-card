import { describe, expect, it, vi } from "vitest";
import { normalizeConfig, withPreset } from "../src/config";
import {
  computeSeries,
  loadSeries,
  statisticsFor,
  type Computed,
  type Source,
} from "../src/data/series";
import type { Point } from "../src/types";
import { formatter } from "../src/format";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import { DAY, HOUR, NOW, buildContext, computed, fakeHass } from "./fixtures";

const START = NOW - DAY;

const config = (raw: Record<string, unknown>) =>
  normalizeConfig({ type: "custom:echarts-card", ...raw });

describe("compare", () => {
  it("adds the same series from earlier, after the others", () => {
    const { series } = config({
      series: [
        { entity: "sensor.power", type: "area", compare: "1d", stack: "a" },
        { entity: "sensor.solar" },
        {
          entity: "sensor.energy",
          type: "column",
          compare: { offset: "-1w", name: "Last week", color: "red" },
        },
      ],
    });
    expect(
      series.map((item) => [item.id, item.entity, item.role, item.compareOf]),
    ).toEqual([
      ["s0", "sensor.power", undefined, undefined],
      ["s1", "sensor.solar", undefined, undefined],
      ["s2", "sensor.energy", undefined, undefined],
      ["s3", "sensor.power", "compare", 0],
      ["s4", "sensor.energy", "compare", 2],
    ]);
    const [, , , power, energy] = series;
    expect(power).toMatchObject({
      offset: { months: 0, ms: -DAY },
      stack: undefined,
      name: undefined,
    });
    expect(power?.show).toMatchObject({
      in_header: false,
      pulse: false,
      extremas: false,
    });
    expect(energy).toMatchObject({
      offset: { months: 0, ms: -7 * DAY },
      name: "Last week",
      color: "red",
    });
    expect(power && statisticsFor(power, fakeHass(), "line")).toBeUndefined();
  });

  it("goes back by whole months, on top of an offset", () => {
    const { series } = config({
      series: [{ entity: "sensor.power", offset: "-1d", compare: "1month" }],
    });
    expect(series[1]?.offset).toEqual({ months: -1, ms: -DAY });
    expect(series[1]?.compare?.duration).toEqual({ months: 1, ms: 0 });
  });

  it("keeps to charts over time, and needs a length", () => {
    expect(
      config({ chart_type: "pie", series: [{ entity: "sensor.a", compare: "1d" }] })
        .series,
    ).toHaveLength(1);
    expect(() => config({ series: [{ entity: "sensor.a", compare: "0d" }] })).toThrow(
      /compare/,
    );
    expect(() =>
      config({ series: [{ entity: "sensor.a", compare: { name: "Then" } }] }),
    ).toThrow("compare of sensor.a needs an offset, such as 1d");
  });

  it("says how long ago in the user's language", () => {
    const en = formatter(fakeHass());
    expect(en.ago({ months: 0, ms: DAY })).toBe("yesterday");
    expect(en.ago({ months: 0, ms: 7 * DAY })).toBe("last week");
    expect(en.ago({ months: 0, ms: 2 * HOUR })).toBe("2 hours ago");
    expect(en.ago({ months: 0, ms: 36 * HOUR })).toBe("36 hours ago");
    expect(en.ago({ months: 1, ms: 0 })).toBe("last month");
    expect(en.ago({ months: 18, ms: 0 })).toBe("18 months ago");
    expect(en.ago({ months: 24, ms: 0 })).toBe("2 years ago");
    expect(en.ago({ months: 0, ms: 30 * DAY })).toBe("30 days ago");
    const pl = formatter({ ...fakeHass(), locale: { language: "pl" } });
    expect(pl.ago({ months: 0, ms: DAY })).toBe("wczoraj");
  });

  it("writes durations with the user's language's units", () => {
    expect(formatter(fakeHass()).duration(DAY + 2 * HOUR + 60_000)).toBe("1d 2h 1m");
    const de = formatter({ ...fakeHass(), locale: { language: "de" } });
    expect(de.duration(30 * 60_000)).toBe("30 Min.");
  });

  it("draws columns from earlier as a dashed step over each column", () => {
    const today = computed([
      [START, 1],
      [START + HOUR, 2],
    ]);
    const earlier = computed([
      [START, 3],
      [START + HOUR, 1],
      [START + 2 * HOUR, 4],
    ]);
    const context = buildContext(
      {
        series: [
          {
            entity: "sensor.energy",
            name: "Today",
            type: "column",
            compare: { offset: "1d", name: "Yesterday" },
          },
        ],
      },
      [today, earlier],
    );
    const option = buildOption(context);
    const ghost = (option.series as Json[]).find((item) => item.id === "s1");
    expect(ghost).toMatchObject({ type: "line", step: "middle", z: 2 });
    expect(ghost?.data).toEqual([
      [START - HOUR / 2, 3],
      [START, 3],
      [START + HOUR, 1],
      [START + 2 * HOUR, 4],
      [START + 2.5 * HOUR, 4],
    ]);
    expect((ghost?.lineStyle as Json).type).toEqual([5, 4]);
    expect((option.legend as Json).data).toEqual([
      "Today",
      { name: "Yesterday", itemStyle: { opacity: 0.45 } },
    ]);
  });

  it("tells the change in the tooltip while there is a value to compare", () => {
    const today = computed([
      [START, 100],
      [START + HOUR, 120],
    ]);
    const earlier = computed([
      [START, 80],
      [START + HOUR, 100],
      [START + 2 * HOUR, 90],
    ]);
    const context = buildContext(
      {
        series: [
          {
            entity: "sensor.power",
            name: "Today",
            unit: "W",
            compare: { offset: "1d", name: "Yesterday" },
          },
        ],
      },
      [today, earlier],
    );
    const tooltip = (buildOption(context).tooltip as Json).formatter as (
      params: Json[],
    ) => string;
    const text = (html: string) =>
      html
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    expect(
      text(
        tooltip([
          { seriesId: "s0", axisValue: START + HOUR, value: [START + HOUR, 120] },
          { seriesId: "s1", axisValue: START + HOUR, value: [START + HOUR, 100] },
        ]),
      ),
    ).toContain("Yesterday 100 W Change ▲ 20 W · 20%");
    expect(
      text(
        tooltip([
          { seriesId: "s0", axisValue: START + 2 * HOUR, value: [START + HOUR, 120] },
          {
            seriesId: "s1",
            axisValue: START + 2 * HOUR,
            value: [START + 2 * HOUR, 90],
          },
        ]),
      ),
    ).not.toContain("Change");
  });
});

describe("compare with several periods", () => {
  it("adds one series for each, fainter down the list", () => {
    const { series } = config({
      graph_span: "1month",
      series: [
        { entity: "sensor.a", compare: ["1span", "-2 spans", { offset: "1y" }] },
        { entity: "sensor.b", compare: "1d" },
      ],
    });
    expect(
      series
        .slice(2)
        .map(({ compareOf, compareRank, offset }) => [compareOf, compareRank, offset]),
    ).toEqual([
      [0, 0, { months: -1, ms: 0 }],
      [0, 1, { months: -2, ms: 0 }],
      [0, 2, { months: -12, ms: 0 }],
      [1, 0, { months: 0, ms: -DAY }],
    ]);
    const points = computed([
      [START, 1],
      [START + HOUR, 2],
    ]);
    const raw = { series: [{ entity: "sensor.a", compare: ["1d", "2d", "3d", "4d"] }] };
    const drawn = buildOption(
      buildContext(raw, [points, points, points, points, points]),
    ).series as Json[];
    const dashes = ["s1", "s2", "s3", "s4"].map(
      (id) => (drawn.find((item) => item.id === id)?.lineStyle as Json).type,
    );
    expect(dashes).toEqual([
      [5, 4],
      [2, 4],
      [8, 4, 2, 4],
      [8, 4, 2, 4],
    ]);
  });

  it("follows the period of a preset", () => {
    const base = config({
      range_selector: { presets: ["today", "this_week"] },
      series: [{ entity: "sensor.a", compare: "1span" }],
    });
    const range = base.range;
    const offsets = range?.presets.map(
      (preset) => withPreset(base, range, preset).series[1]?.offset.ms,
    );
    expect(offsets).toEqual([-DAY, -7 * DAY]);
  });

  it("refuses no span, and spans of the energy date picker", () => {
    const series = [{ entity: "sensor.a", compare: "0span" }];
    expect(() => config({ series })).toThrow("must not be zero");
    expect(() =>
      config({
        energy_date_selection: true,
        series: [{ entity: "sensor.a", compare: "1span" }],
      }),
    ).toThrow("needs a duration such as 1d");
  });
});

describe("the value of an earlier period up to the same moment", () => {
  const MIDNIGHT = new Date(NOW).setHours(0, 0, 0, 0);
  const context = {
    hass: fakeHass(),
    start: MIDNIGHT,
    end: MIDNIGHT + DAY,
    now: NOW,
    chartType: "line" as const,
  };
  const soFar = (raw: Record<string, unknown>, source: Source, original: Computed) => {
    const [, ghost] = config({
      series: [{ entity: "sensor.a", compare: "1d", ...raw }],
    }).series;
    if (!ghost) throw new Error("no compared series");
    return computeSeries(ghost, source, { ...context, original }).soFar;
  };
  const states = Array.from({ length: 24 }, (_, hour) => ({
    t: MIDNIGHT + hour * HOUR,
    s: String(hour),
  }));

  it("is the state then", () => {
    const original = computed([[NOW, 5]]);
    expect(soFar({}, { kind: "history", states }, original)).toBe(12);
    expect(soFar({ aggregate: "max" }, { kind: "history", states }, original)).toBe(12);
  });

  it("counts a group only as far as today's", () => {
    const group_by = { func: "count", duration: "1d" };
    const original = computed([[MIDNIGHT, 5]]);
    expect(soFar({ group_by }, { kind: "history", states }, original)).toBe(13);
  });

  it("counts a bucket of statistics as far as today's", () => {
    const statistics = { type: "change", period: "day" };
    const original = computed([[MIDNIGHT, 5]]);
    const points: Point[] = [[MIDNIGHT, 20]];
    expect(
      soFar(
        { statistics },
        { kind: "points", points, filling: [MIDNIGHT, 8] },
        original,
      ),
    ).toBe(8);
    expect(soFar({ statistics }, { kind: "points", points }, original)).toBe(20);
  });

  it("loads the hours of that bucket", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW + HOUR / 2);
    const rows = (message: Record<string, unknown>) => {
      const start = Date.parse(String(message.start_time));
      const end = Date.parse(String(message.end_time));
      const step = message.period === "day" ? DAY : HOUR;
      const list = [];
      for (let at = start; at < end; at += step) {
        list.push({ start: at, end: at + step, change: step / HOUR });
      }
      return Promise.resolve({ "sensor.a": list });
    };
    const [, ghost] = config({
      series: [
        {
          entity: "sensor.a",
          compare: "1d",
          statistics: { type: "change", period: "day" },
        },
      ],
    }).series;
    if (!ghost) throw new Error("no compared series");
    const span = { start: MIDNIGHT, end: MIDNIGHT + DAY };
    const source = await loadSeries(fakeHass([], rows), ghost, span, "line");
    vi.useRealTimers();
    expect(source).toEqual({
      kind: "points",
      points: [[MIDNIGHT, 24]],
      grid: { duration: { months: 0, ms: DAY }, adds: true },
      filling: [MIDNIGHT, 12],
    });
  });

  it("is the whole of it once the period is over, and nothing without a value", () => {
    const [, ghost] = config({
      series: [{ entity: "sensor.a", compare: "1d" }],
    }).series;
    if (!ghost) throw new Error("no compared series");
    const source: Source = { kind: "history", states };
    const at = (now: number, original: Computed) =>
      computeSeries(ghost, source, { ...context, now, original }).soFar;
    expect(at(MIDNIGHT + 2 * DAY, computed([[NOW, 5]]))).toBe(23);
    expect(at(MIDNIGHT - HOUR, computed([[NOW, 5]]))).toBeNull();
    expect(at(NOW, computed([]))).toBeNull();
  });
});
