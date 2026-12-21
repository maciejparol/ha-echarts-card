import { describe, expect, it, vi } from "vitest";
import { normalizeConfig } from "../src/config";
import { forecastUnit } from "../src/data/forecast";
import type { Json } from "../src/options/common";
import { buildTimeseries } from "../src/options/timeseries";
import { computeSeries, loadSeries } from "../src/data/series";
import type { Series } from "../src/types";
import { DAY, HOUR, NOW, buildContext, computed, entity, fakeHass } from "./fixtures";

const WEATHER = "weather.home";

const read = (...series: Record<string, unknown>[]) =>
  normalizeConfig({
    type: "custom:echarts-card",
    series: series.map((item) => ({ entity: WEATHER, forecast: "hourly", ...item })),
  });

const seriesOf = (raw: Record<string, unknown> = {}): Series => {
  const [series] = read(raw).series;
  if (!series) throw new Error("no series");
  return series;
};

const span = { start: NOW, end: NOW + 2 * DAY };

const forecast = [2, 0, 1].map((hour) => ({
  datetime: new Date(NOW + hour * HOUR).toISOString(),
  temperature: 10 + hour,
  templow: 5 + hour,
  precipitation: hour === 1 ? null : hour,
}));

const service = () =>
  vi.fn(() => Promise.resolve({ response: { [WEATHER]: { forecast } } }));

const drawn = async (raw: Record<string, unknown>, now = NOW) => {
  const hass = fakeHass([entity(WEATHER, "sunny")], service());
  const series = seriesOf(raw);
  const source = await loadSeries(hass, series, span, "line");
  const result = computeSeries(series, source, {
    hass,
    ...span,
    now,
    chartType: "line",
  });
  const hours = (points: typeof result.points) =>
    points.map(([at, value]) => [(at - NOW) / HOUR, value]);
  return {
    points: hours(result.points),
    upper: result.upper && hours(result.upper),
    value: result.value,
    step: result.step,
  };
};

describe("a weather forecast", () => {
  it("draws the temperature in order, with the current one as the value", async () => {
    expect(await drawn({}, NOW + 1.5 * HOUR)).toMatchObject({
      points: [
        [0, 10],
        [1, 11],
        [2, 12],
      ],
      value: 11,
      step: HOUR,
    });
  });

  it("draws another attribute, transformed, with gaps where it has none", async () => {
    const { points } = await drawn({
      attribute: "precipitation",
      transform: "return x * 10;",
    });
    expect(points).toEqual([
      [0, 0],
      [1, null],
      [2, 20],
    ]);
  });

  it("draws the lowest to the highest temperature as a band", async () => {
    const { points, upper, value } = await drawn({ type: "band", forecast: "daily" });
    expect(points[0]).toEqual([0, 5]);
    expect(upper?.[0]).toEqual([0, 10]);
    expect(value).toBe(10);
  });

  it("groups it by time", async () => {
    const group_by = { func: "max", duration: "1d" };
    expect((await drawn({ group_by })).points[0]?.[1]).toBe(12);
  });

  it("asks once for series of the same forecast, and again later", async () => {
    const callWS = service();
    const hass = fakeHass([], callWS);
    const load = () =>
      Promise.all(
        [
          seriesOf(),
          seriesOf({ attribute: "precipitation" }),
          seriesOf({ forecast: "daily" }),
        ].map((series) => loadSeries(hass, series, span, "line")),
      );
    await load();
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(callWS).toHaveBeenCalledWith({
      type: "call_service",
      domain: "weather",
      service: "get_forecasts",
      service_data: { type: "hourly" },
      target: { entity_id: WEATHER },
      return_response: true,
    });
    await load();
    expect(callWS).toHaveBeenCalledTimes(4);
  });

  it("passes on why Home Assistant has none", async () => {
    const hass = fakeHass([], () => Promise.reject(new Error("Not supported")));
    await expect(loadSeries(hass, seriesOf(), span, "line")).rejects.toThrow(
      "Not supported",
    );
    const empty = fakeHass([], () => Promise.resolve({ response: {} }));
    expect(await loadSeries(empty, seriesOf(), span, "line")).toEqual({
      kind: "forecast",
      points: [],
    });
  });

  it("has the units of its entity", () => {
    const attributes = { temperature_unit: "°F", wind_speed_unit: "mph" };
    const unit = (attribute?: string) =>
      forecastUnit(seriesOf({ attribute }), attributes);
    expect(unit()).toBe("°F");
    expect(unit("wind_gust_speed")).toBe("mph");
    expect(unit("humidity")).toBe("%");
    expect(unit("uv_index")).toBeUndefined();
  });

  it("looks ahead by itself, unless the card says otherwise", () => {
    expect(read({})).toMatchObject({
      graphSpan: { ms: 2 * DAY },
      span: { start: "hour" },
    });
    expect(read({}, { forecast: "daily" })).toMatchObject({
      graphSpan: { ms: 7 * DAY },
      span: { start: "day" },
    });
    expect(read({}, { entity: "sensor.a", forecast: undefined })).toMatchObject({
      graphSpan: { ms: DAY },
      span: { start: undefined },
    });
    const own = normalizeConfig({
      type: "custom:echarts-card",
      graph_span: "12h",
      span: { start: "day" },
      series: [{ entity: WEATHER, forecast: "hourly" }],
    });
    expect(own).toMatchObject({ graphSpan: { ms: DAY / 2 }, span: { start: "day" } });
  });

  it("needs a weather entity and a forecast there is", () => {
    expect(() => read({ entity: "sensor.a" })).toThrow(/weather entity/);
    expect(() => read({ forecast: "weekly" })).toThrow(/hourly, daily, twice_daily/);
  });
});

describe("weather icons", () => {
  const conditions: [number, string][] = Array.from({ length: 24 }, (_, hour) => [
    NOW + hour * HOUR,
    hour === 0 ? "sunny" : hour === 6 ? "unheard-of" : "rainy",
  ]);
  const show = { weather_icons: true };

  it("come with the forecast only when asked for", async () => {
    const items = [{ datetime: new Date(NOW).toISOString(), condition: "sunny" }, {}];
    const hass = fakeHass([], () =>
      Promise.resolve({ response: { [WEATHER]: { forecast: items } } }),
    );
    const read = async (raw: Record<string, unknown>) => {
      const series = seriesOf(raw);
      const source = await loadSeries(hass, series, span, "line");
      const context = { hass, ...span, now: NOW, chartType: "line" as const };
      return computeSeries(series, source, context).conditions;
    };
    expect(await read({ show })).toEqual([[NOW, "sunny"]]);
    expect(await read({ show, type: "band" })).toEqual([[NOW, "sunny"]]);
    expect(await read({})).toBeUndefined();
  });

  const built = () => {
    const context = buildContext(
      { series: [{ entity: WEATHER, forecast: "hourly", show }] },
      [computed([[NOW, 1]], { conditions })],
      {
        ...fakeHass([entity(WEATHER, "sunny")]),
        formatEntityState: (_, state) => `It is ${state}`,
      },
    );
    return buildTimeseries({ ...context, span });
  };

  it("are drawn above the chart, as many as fit", () => {
    const item = (built().series as Json[]).find(({ id }) => id === "s0-weather");
    const render = item?.renderItem as (params: object, api: object) => Json | null;
    const drawn = (width: number) =>
      conditions.flatMap((_, dataIndex) => {
        const icon = render(
          { dataIndex, coordSys: { x: 0, y: 40, width } },
          { coord: ([at = 0]: number[]) => [((at - NOW) / (23 * HOUR)) * width, 0] },
        );
        return icon ? [dataIndex] : [];
      });
    expect(drawn(230)).toEqual([0, 4, 8, 12, 16, 20]);
    expect(drawn(2300)).toHaveLength(23);
  });

  it("are named in the tooltip", () => {
    const { formatter } = built().tooltip as { formatter: (items: Json[]) => string };
    expect(formatter([{ axisValue: NOW + 1.5 * HOUR }])).toContain("It is rainy");
    expect(formatter([{ axisValue: NOW - HOUR }])).not.toContain("It is");
    expect(formatter([{ axisValue: NOW + 30 * HOUR }])).not.toContain("It is");
  });
});
