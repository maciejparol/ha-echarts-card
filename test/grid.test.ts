import { describe, expect, it } from "vitest";
import type { HassEntity } from "../src/ha";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import { segments } from "../src/options/grid";
import { PALETTE, alpha } from "../src/theme";
import type { Point } from "../src/types";
import {
  DAY,
  HOUR,
  NOW,
  THEME,
  buildContext,
  computed,
  entity,
  fakeHass,
} from "./fixtures";

const START = NOW - DAY;
const MINUTE = 60_000;

type Formatter = (params: Json) => string;
const seriesOf = (option: Json) => option.series as Json[];
const tooltipOf = (option: Json) =>
  (option.tooltip as { formatter: Formatter }).formatter;
const scaleOf = (option: Json) => option.visualMap as Json;

const gridChart = (chart_type: string, raw: Json, points: Point[]) =>
  buildOption(
    buildContext({ chart_type, series: [{ entity: "sensor.a", unit: "W", ...raw }] }, [
      computed(points),
    ]),
  );

describe("heatmap", () => {
  const nine = new Date(2026, 11, 5, 9).getTime();
  const hour = [
    [nine, 2],
    [nine + MINUTE, null],
    [nine + 2 * MINUTE, 4],
  ] satisfies Point[];
  const cells = (option: Json) => seriesOf(option)[0]?.data;

  it("averages each hour unless told otherwise, and skips gaps", () => {
    expect(cells(gridChart("heatmap", {}, hour))).toEqual([[9, 1, 3]]);
    expect(cells(gridChart("heatmap", { aggregate: "max" }, hour))).toEqual([
      [9, 1, 4],
    ]);
    expect(
      cells(gridChart("heatmap", { group_by: { func: "sum", duration: "1h" } }, hour)),
    ).toEqual([[9, 1, 6]]);
  });

  it("has a row for each day of the window, and leaves out what falls outside", () => {
    const option = gridChart("heatmap", {}, [[START - DAY, 5]]);
    expect(cells(option)).toEqual([]);
    expect((option.yAxis as { data: string[] }).data).toHaveLength(2);
  });

  it("draws nothing without data, or when its series is out of the chart", () => {
    const none = buildOption(
      buildContext({ chart_type: "heatmap", series: [{ entity: "sensor.a" }] }, []),
    );
    expect(seriesOf(none)).toEqual([]);
    const hidden = buildOption(
      buildContext(
        {
          chart_type: "heatmap",
          series: [{ entity: "sensor.a", show: { in_chart: false } }],
        },
        [computed(hour)],
      ),
    );
    expect(seriesOf(hidden)).toEqual([]);
  });

  it("scales its colors from the lowest cell to the highest", () => {
    const option = gridChart("heatmap", {}, [
      [nine, 2],
      [nine + HOUR, 6],
    ]);
    const scale = scaleOf(option);
    expect(scale).toMatchObject({
      type: "continuous",
      min: 2,
      max: 6,
      text: ["6 W", "2 W"],
    });
    expect((scale.formatter as (value: number) => string)(4.5)).toBe("4.5");
    expect((scale.inRange as { color: string[] }).color.at(-1)).toBe(PALETTE[0]);
  });

  it("keeps a scale for cells that are all the same, or for none", () => {
    expect(scaleOf(gridChart("heatmap", {}, [[nine, 5]]))).toMatchObject({
      min: 5,
      max: 6,
    });
    expect(scaleOf(gridChart("heatmap", {}, []))).toMatchObject({ min: 0, max: 1 });
  });

  it("colors by thresholds in steps", () => {
    const option = gridChart(
      "heatmap",
      {
        color_threshold: [
          { value: 0, color: "#00ff00" },
          { value: 20, color: "#ff0000" },
        ],
      },
      hour,
    );
    expect(scaleOf(option)).toMatchObject({
      type: "piecewise",
      pieces: [
        { color: "#00ff00", lt: 20 },
        { color: "#ff0000", gte: 20 },
      ],
    });
  });

  it("names the day and the hour of a cell in its tooltip", () => {
    const tooltip = tooltipOf(gridChart("heatmap", {}, hour));
    const text = tooltip({ value: [9, 1, 3] });
    expect(text).toContain("Sat");
    expect(text).toContain("09:00–10:00");
    expect(text).toContain("sensor.a");
    expect(text).toContain("3 W");
    expect(tooltip({})).toContain("—");
  });
});

describe("calendar", () => {
  const nine = new Date(2026, 11, 4, 9).getTime();
  const days = [
    [nine, 2],
    [nine + HOUR, null],
    [nine + 2 * HOUR, 3],
    [NOW - HOUR, 1],
  ] satisfies Point[];

  it("adds up each day unless told otherwise, and skips gaps", () => {
    expect(seriesOf(gridChart("calendar", {}, days))[0]?.data).toEqual([
      ["2026-12-04", 5],
      ["2026-12-05", 1],
    ]);
    expect(
      seriesOf(gridChart("calendar", { aggregate: "avg" }, days))[0]?.data,
    ).toEqual([
      ["2026-12-04", 2.5],
      ["2026-12-05", 1],
    ]);
  });

  it("draws nothing without data", () => {
    const option = buildOption(
      buildContext({ chart_type: "calendar", series: [{ entity: "sensor.a" }] }, []),
    );
    expect(seriesOf(option)).toEqual([]);
  });

  it("names months and days in the user's language, from the first day of the week", () => {
    const labels = (hass = fakeHass()) => {
      const option = buildOption(
        buildContext(
          { chart_type: "calendar", series: [{ entity: "sensor.a" }] },
          [computed(days)],
          hass,
        ),
      );
      const calendar = option.calendar as Record<
        string,
        { nameMap: string[]; firstDay?: number }
      >;
      return { months: calendar.monthLabel?.nameMap, days: calendar.dayLabel };
    };
    const english = labels();
    expect(english.months?.slice(0, 3)).toEqual(["Jan", "Feb", "Mar"]);
    expect(english.days).toMatchObject({
      firstDay: 0,
      nameMap: ["S", "M", "T", "W", "T", "F", "S"],
    });
    const base = fakeHass();
    const polish = labels({ ...base, locale: { ...base.locale, language: "pl" } });
    expect(polish.months?.[11]).toBe("gru");
    expect(polish.days).toMatchObject({ firstDay: 1 });
    expect(polish.days?.nameMap).toEqual(["N", "P", "W", "Ś", "C", "P", "S"]);
  });

  it("names the day of a cell in its tooltip", () => {
    const tooltip = tooltipOf(gridChart("calendar", {}, days));
    const text = tooltip({ value: ["2026-12-04", 5] });
    expect(text).toContain("Fri");
    expect(text).toContain("5 W");
    expect(tooltip({})).toBe("");
  });
});

describe("timeline", () => {
  const states = (...list: [number, string][]) =>
    computed([], { states: list.map(([t, s]) => ({ t, s })) });
  const timeline = (
    raw: Json[],
    data: ReturnType<typeof states>[],
    hass = fakeHass(),
  ) => buildContext({ chart_type: "timeline", series: raw }, data, hass);

  it("colors states by what they mean, or as told", () => {
    const context = timeline(
      [
        { entity: "climate.a", state_colors: { eco: "#123456" } },
        { entity: "climate.b" },
      ],
      [
        states(
          [START, "heat"],
          [START + HOUR, "off"],
          [START + 2 * HOUR, "unavailable"],
          [START + 3 * HOUR, "eco"],
          [START + 4 * HOUR, "boost"],
        ),
        states([START, "boost"]),
      ],
    );
    const colors = segments(context).map((item) => [
      item.entity,
      item.state,
      item.color,
    ]);
    const boost = colors.find(([, state]) => state === "boost")?.[2];
    expect(colors).toEqual([
      ["climate.a", "heat", PALETTE[0]],
      ["climate.a", "off", alpha(THEME.secondary, 0.22)],
      ["climate.a", "unavailable", alpha(THEME.divider, 0.5)],
      ["climate.a", "eco", "#123456"],
      ["climate.a", "boost", boost],
      ["climate.b", "boost", boost],
    ]);
    expect(THEME.palette).toContain(boost);
  });

  it("names states as Home Assistant does, unless they come from an attribute or a transform", () => {
    const hass = {
      ...fakeHass([entity("light.a", "on")]),
      formatEntityState: (_: HassEntity, state?: string) =>
        state === "on" ? "On" : "Off",
    };
    const label = (raw: Json) =>
      segments(
        timeline([{ entity: "light.a", ...raw }], [states([START, "on"])], hass),
      )[0]?.label;
    expect(label({})).toBe("On");
    expect(label({ attribute: "effect" })).toBe("on");
    expect(label({ transform: "return x;" })).toBe("on");
    expect(
      segments(timeline([{ entity: "light.b" }], [states([START, "on"])], hass))[0]
        ?.label,
    ).toBe("on");
  });

  it("keeps each state within the window, and each visible series on a row of its own", () => {
    const context = timeline(
      [
        { entity: "light.a" },
        { entity: "light.b", show: { in_chart: false } },
        { entity: "light.c" },
      ],
      [
        states([START - 2 * HOUR, "off"], [START + HOUR, "on"], [NOW + HOUR, "off"]),
        states([START, "on"]),
        states([START + 2 * HOUR, "on"]),
      ],
    );
    expect(
      segments(context).map((item) => [item.entity, item.state, ...item.value]),
    ).toEqual([
      ["light.a", "off", 0, START, START + HOUR],
      ["light.a", "on", 0, START + HOUR, NOW],
      ["light.c", "on", 1, START + 2 * HOUR, NOW],
    ]);
    expect((buildOption(context).yAxis as { data: string[] }).data).toEqual([
      "light.a",
      "light.c",
    ]);
  });

  it("tells the state, its times and how long it lasted in the tooltip", () => {
    const tooltip = tooltipOf(
      buildOption(
        timeline(
          [{ entity: "light.a", name: "Hall" }],
          [states([START, "off"], [START + 90 * MINUTE, "on"])],
        ),
      ),
    );
    const text = tooltip({ dataIndex: 0 });
    expect(text).toContain("Hall");
    expect(text).toContain("off");
    expect(text).toContain("12:00–13:30");
    expect(text).toContain("Duration");
    expect(text).toContain("1h 30m");
    expect(tooltip({})).toBe("");
  });

  describe("draws each state", () => {
    const option = buildOption(
      timeline(
        [{ entity: "light.a" }],
        [
          states(
            [START, "off"],
            [START + HOUR, "on"],
            [START + HOUR + 10 * MINUTE, "off"],
          ),
        ],
      ),
    );
    const render = seriesOf(option)[0]?.renderItem as (
      params: Json,
      api: Json,
    ) => Json | null;
    const api = {
      coord: ([at = 0, row = 0]: number[]) => [
        ((at - START) / DAY) * 1000,
        row * 40 + 20,
      ],
      size: () => [0, 40],
    };
    const area = { x: 0, y: 0, width: 1000, height: 40 };

    it("as a rounded bar in its row, with its name when it fits", () => {
      const wide = render({ dataIndex: 0, coordSys: area }, api);
      expect(wide).toMatchObject({
        type: "rect",
        shape: { x: 0, r: 6 },
        style: { fill: alpha(THEME.secondary, 0.22) },
        textContent: { style: { text: "off" } },
        textConfig: { position: "inside" },
      });
      const shape = wide?.shape as { y: number; width: number; height: number };
      expect(shape.y).toBeCloseTo(20 - 40 * 0.32);
      expect(shape.height).toBeCloseTo(40 * 0.64);
      expect(shape.width).toBeCloseTo(1000 / 24);
      const narrow = render({ dataIndex: 1, coordSys: area }, api);
      expect(narrow?.textContent).toBeUndefined();
      expect(narrow?.textConfig).toBeUndefined();
    });

    it("and not at all outside the chart", () => {
      expect(render({ dataIndex: 9, coordSys: area }, api)).toBeNull();
      expect(render({ dataIndex: 0, coordSys: { ...area, x: 2000 } }, api)).toBeNull();
    });
  });
});
