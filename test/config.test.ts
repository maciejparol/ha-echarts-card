import { describe, expect, it } from "vitest";
import { normalizeConfig } from "../src/config";

const config = (extra: Record<string, unknown> = {}) =>
  normalizeConfig({
    type: "custom:echarts-card",
    series: [{ entity: "sensor.power" }],
    ...extra,
  });

describe("normalizeConfig", () => {
  it("fills in the defaults", () => {
    const normalized = config();
    expect(normalized.chartType).toBe("line");
    expect(normalized.graphSpan).toEqual({ months: 0, ms: 86_400_000 });
    expect(normalized.updateIntervalMs).toBe(900_000);
    expect(normalized.height).toBe("220px");
    expect(normalized.header).toMatchObject({ show: true, showStates: true });
    expect(normalized.series[0]).toMatchObject({
      id: "s0",
      type: "line",
      curve: "smooth",
      strokeWidth: 2,
      offset: { months: 0, ms: 0 },
      extendTo: "now",
      show: { in_header: true, in_chart: true, pulse: true, extremas: false },
    });
  });

  it("takes the length of dashes, or a list of dashes and gaps", () => {
    const dash = (stroke_dash: unknown) =>
      config({ series: [{ entity: "sensor.a", stroke_dash }] }).series[0]?.strokeDash;
    expect(dash(undefined)).toBeUndefined();
    expect(dash(0)).toBeUndefined();
    expect(dash(5)).toBe(5);
    expect(dash([8, 4])).toEqual([8, 4]);
    for (const wrong of [-5, "dashed", [], [8, -4], [0, 6], [8, "4"]]) {
      expect(() => dash(wrong)).toThrow(/stroke_dash of sensor\.a/);
    }
  });

  it("takes an empty list of series, to be filled in later", () => {
    expect(config({ series: [] }).series).toEqual([]);
  });

  it("knows other names of chart types", () => {
    expect(config({ chart_type: "radialBar" }).chartType).toBe("gauge");
    expect(config({ chart_type: "radialbar" }).chartType).toBe("gauge");
    expect(config({ chart_type: "Doughnut" }).chartType).toBe("donut");
    expect(config({ chart_type: "doughnut" }).chartType).toBe("donut");
    const scatter = config({ chart_type: "scatter" });
    expect(scatter.chartType).toBe("line");
    expect(scatter.series[0]?.type).toBe("scatter");
  });

  it("uses a longer span for calendars", () => {
    expect(config({ chart_type: "calendar" }).graphSpan).toEqual({
      months: 0,
      ms: 365 * 86_400_000,
    });
  });

  it("does not show states in the header of a donut", () => {
    const donut = config({ chart_type: "donut" });
    expect(donut.header.show).toBe(false);
    expect(donut.series[0]?.show.in_header).toBe(false);
  });

  it("shows the header for a title of its own, too", () => {
    const headerOf = (extra: Record<string, unknown>) => config(extra).header;
    expect(headerOf({ header: { show_states: false } }).show).toBe(false);
    expect(headerOf({ header: { title: "Power", show_states: false } })).toMatchObject({
      show: true,
      title: "Power",
    });
    expect(headerOf({ chart_type: "donut", header: { title: "Rooms" } })).toMatchObject(
      { show: true, title: "Rooms" },
    );
    expect(
      headerOf({ title: "Card", header: { title: "Power", show_states: false } }),
    ).toMatchObject({ show: true, title: "Power" });
    expect(headerOf({ header: { show: false, title: "Power" } }).show).toBe(false);
  });

  it("takes the size and the layout of the header", () => {
    const headerOf = (header?: Record<string, unknown>) => config({ header }).header;
    expect(headerOf()).toMatchObject({ size: "medium", mode: "stacked" });
    expect(headerOf({ size: "small", mode: "table" })).toMatchObject({
      size: "small",
      mode: "table",
    });
    expect(() => headerOf({ size: "tiny" })).toThrow(
      'Invalid size of header "tiny"; use one of: small, medium, large',
    );
    expect(() => headerOf({ mode: "list" })).toThrow(
      'Invalid mode of header "list"; use one of: stacked, compact, table',
    );
  });

  it("leaves the change out of a compact header, unless asked for", () => {
    const trendOf = (header: Record<string, unknown>) =>
      config({ header }).header.showTrend;
    expect(trendOf({})).toBe(true);
    expect(trendOf({ mode: "table" })).toBe(true);
    expect(trendOf({ mode: "compact" })).toBe(false);
    expect(trendOf({ mode: "compact", show_trend: true })).toBe(true);
    expect(trendOf({ mode: "table", show_trend: false })).toBe(false);
  });

  it("sizes a timeline by its rows", () => {
    const timeline = config({
      chart_type: "timeline",
      series: [{ entity: "light.a" }, { entity: "light.b" }],
    });
    expect(timeline.height).toBe("112px");
  });

  it("takes heights in pixels or CSS", () => {
    expect(config({ height: 300 }).height).toBe("300px");
    expect(config({ height: "40vh" }).height).toBe("40vh");
    expect(config({ height: "300" }).height).toBe("300px");
  });

  it("reads zoom as on, off or a slider, and nothing else", () => {
    expect(config({ show: { zoom: "on" } }).show.zoom).toBe(true);
    expect(config({ show: { zoom: true } }).show.zoom).toBe(true);
    expect(config({ show: { zoom: "off" } }).show.zoom).toBe(false);
    expect(config({ show: { zoom: "slider" } }).show.zoom).toBe("slider");
    expect(config().show.zoom).toBe(false);
    expect(() => config({ show: { zoom: "wheel" } })).toThrow(/show.zoom "wheel"/);
  });

  it("reads which extremes to mark, and whether with their time", () => {
    const extremas = (value: unknown) =>
      config({ series: [{ entity: "sensor.a", show: { extremas: value } }] }).series[0]
        ?.show.extremas;
    for (const value of [true, false, "min", "max", "time", "min+time", "max+time"]) {
      expect(extremas(value)).toBe(value);
    }
    expect(extremas("on")).toBe(true);
    expect(extremas("off")).toBe(false);
    expect(extremas(null)).toBe(false);
    expect(() => extremas("highest")).toThrow(
      /show\.extremas of sensor\.a "highest"; use one of: on, off, min/,
    );
  });

  it("merges all_series_config into each series", () => {
    const normalized = config({
      all_series_config: { type: "column", show: { extremas: true } },
      series: [{ entity: "sensor.a", show: { in_legend: false } }],
    });
    expect(normalized.series[0]).toMatchObject({
      type: "column",
      show: { extremas: true, in_legend: false },
    });
  });

  it("leaves a gap for an empty group when fill is null, quoted or not", () => {
    const fills = [null, "null", "zero", undefined].map(
      (fill) =>
        config({
          series: [
            { entity: "sensor.a", group_by: { func: "avg", duration: "1h", fill } },
          ],
        }).series[0]?.groupBy?.fill,
    );
    expect(fills).toEqual(["null", "null", "zero", "last"]);
  });

  it("adds up each stack in the tooltip unless told not to", () => {
    expect(config().show.stackTotal).toBe(true);
    expect(config({ show: { stack_total: false } }).show.stackTotal).toBe(false);
  });

  it("stacks shares when told to, as apexcharts' 100% does", () => {
    expect(config().stackType).toBe("normal");
    expect(config({ stack_type: "percent" }).stackType).toBe("percent");
    expect(config({ stack_type: "100%" }).stackType).toBe("percent");
    expect(() => config({ stack_type: "stacked" })).toThrow(/stack_type/);
  });

  it("reads group_by, offsets and statistics", () => {
    const [series] = config({
      series: [
        {
          entity: "sensor.a",
          offset: "-1d",
          group_by: { func: "max", duration: "30min" },
          statistics: { type: "max", period: "day" },
        },
      ],
    }).series;
    expect(series?.offset).toEqual({ months: 0, ms: -86_400_000 });
    expect(series?.groupBy).toEqual({
      func: "max",
      duration: { months: 0, ms: 1_800_000 },
      fill: "last",
    });
    expect(series?.statistics).toEqual({
      type: "max",
      period: "day",
      align: undefined,
    });
  });

  it("loads statistics for bands", () => {
    expect(
      config({ series: [{ entity: "sensor.a", type: "band" }] }).series[0]?.statistics,
    ).toEqual({});
  });

  it("compiles transforms", () => {
    const transform = config({
      series: [{ entity: "sensor.a", transform: "return Number(x) * 2;" }],
    }).series[0]?.transform;
    expect(transform?.("2", undefined, undefined)).toBe(4);
  });

  it("sorts color thresholds", () => {
    const [series] = config({
      series: [
        {
          entity: "sensor.a",
          color_threshold: [
            { value: 30, color: "red" },
            { value: 0, color: "blue" },
          ],
        },
      ],
    }).series;
    expect(series?.thresholds.map((threshold) => threshold.value)).toEqual([0, 30]);
  });

  it("accepts apexcharts-card's names", () => {
    const normalized = config({
      span: { start: "isoWeek" },
      series: [
        { entity: "sensor.a", curve: "monotoneCubic", group_by: { func: "raw" } },
      ],
    });
    expect(normalized.span.start).toBe("isoWeek");
    expect(normalized.series[0]?.curve).toBe("smooth");
    expect(normalized.series[0]?.groupBy).toBeUndefined();
  });

  it.each([
    [{ series: undefined }, /series/],
    [{ series: [{ name: "x" }] }, /entity/],
    [{ chart_type: "pyramid" }, /chart_type/],
    [{ span: { start: "day", end: "day" } }, /span/],
    [{ graph_span: "soon" }, /duration/],
    [{ min_flow: -1 }, /min_flow must not be negative/],
    [{ min_flow: "0.1" }, /min_flow must be a number/],
    [{ series: [{ entity: "sensor.a", type: "bubble" }] }, /type of sensor.a/],
    [{ series: [{ entity: "sensor.a", group_by: { func: "mode" } }] }, /group_by func/],
    [{ series: [{ entity: "sensor.a", transform: "return (" }] }, /Invalid transform/],
    [
      { series: [{ entity: "sensor.a", color_threshold: [{ value: 1 }] }] },
      /color_threshold/,
    ],
  ])("rejects %j", (extra, message) => {
    expect(() => config(extra)).toThrow(message);
  });

  it("always loads statistics for an id without an entity", () => {
    const statisticsOf = (extra: Record<string, unknown> = {}) =>
      config({ series: [{ entity: "opower:energy", ...extra }] }).series[0]?.statistics;
    expect(statisticsOf()).toEqual({});
    expect(statisticsOf({ statistics: false })).toEqual({});
    expect(statisticsOf({ statistics: { period: "day" } })).toMatchObject({
      period: "day",
    });
    expect(statisticsOf({ data_generator: "return [];" })).toBeUndefined();
  });

  it.each([
    [{ series: [{ entity: "opower:energy", attribute: "x" }] }, /^attribute needs/],
    [{ series: [{ entity: "opower:energy", data_attribute: "x" }] }, /^data_attribute/],
    [
      { chart_type: "timeline", series: [{ entity: "opower:energy" }] },
      /^chart_type timeline/,
    ],
    [{ mark_areas: [{ entity: "opower:energy" }] }, /^mark_areas needs an entity/],
    [{ mark_lines: [{ entity: "opower:energy" }] }, /^mark_lines needs an entity/],
  ])("turns down a statistic where a state is needed: %j", (extra, message) => {
    expect(() => config(extra)).toThrow(message);
  });

  it("rejects what is not a configuration", () => {
    expect(() => normalizeConfig(null)).toThrow(/Invalid configuration/);
  });
});
