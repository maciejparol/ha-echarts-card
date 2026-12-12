import * as echarts from "echarts";
import { describe, expect, it } from "vitest";
import { normalizeConfig } from "../src/config";
import { statisticsFor } from "../src/data/series";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import { intervals } from "../src/options/marks";
import { DAY, HOUR, NOW, buildContext, computed, entity, fakeHass } from "./fixtures";

const START = NOW - DAY;

const states = computed([], {
  states: [
    { t: START - HOUR, s: "idle" },
    { t: START + HOUR, s: "heating" },
    { t: START + 2 * HOUR, s: "heating" },
    { t: START + 3 * HOUR, s: "idle" },
    { t: START + 20 * HOUR, s: "heating" },
  ],
});
const line = computed([
  [START, 20],
  [NOW, 21],
]);

describe("mark areas", () => {
  it("are series of their own, hidden from the chart", () => {
    const config = normalizeConfig({
      type: "custom:echarts-card",
      series: [{ entity: "sensor.t" }],
      mark_areas: [{ entity: "climate.pump", state: "heating", color: "red" }],
    });
    expect(config.series.map((series) => [series.entity, series.role])).toEqual([
      ["sensor.t", undefined],
      ["climate.pump", "mark_area"],
    ]);
    expect(config.series[1]?.show).toMatchObject({ in_chart: false, in_header: false });
    expect(config.series[1]?.marks).toEqual({ states: ["heating"] });
    expect(() =>
      normalizeConfig({ type: "custom:echarts-card", series: [], mark_areas: {} }),
    ).toThrow(/mark_areas/);
  });

  it("shade the runs of matching states", () => {
    const context = buildContext(
      {
        series: [{ entity: "sensor.t" }],
        mark_areas: [{ entity: "climate.pump", state: "heating", name: "Heating" }],
      },
      [line, states],
    );
    const area = context.config.series[1];
    expect(area && intervals(context, area)).toEqual([
      { from: START + HOUR, to: START + 3 * HOUR, state: "heating" },
      { from: START + 20 * HOUR, to: NOW, state: "heating" },
    ]);
    const option = buildOption(context);
    const item = (option.series as Json[]).find((series) => series.id === "s1");
    expect((item?.markArea as Json).data).toEqual([
      [{ xAxis: START + HOUR }, { xAxis: START + 3 * HOUR }],
      [{ xAxis: START + 20 * HOUR }, { xAxis: NOW }],
    ]);
    expect((option.legend as Json).data).toEqual(["sensor.t", "Heating"]);
    const tooltip = (option.tooltip as Json).formatter as (params: Json[]) => string;
    const row = tooltip([
      { seriesId: "s0", axisValue: START + 2 * HOUR, value: [0, 20] },
    ]);
    expect(row.match(/Heating/g)).toHaveLength(1);
  });

  it("take active states, or values past a limit", () => {
    const onOff = computed([], {
      states: [
        { t: START, s: "on" },
        { t: START + HOUR, s: "off" },
      ],
    });
    const prices = computed([], {
      states: [
        { t: START, s: "0.4" },
        { t: START + HOUR, s: "0.9" },
        { t: START + 2 * HOUR, s: "0.5" },
      ],
    });
    const context = buildContext(
      {
        series: [{ entity: "sensor.t" }],
        mark_areas: [{ entity: "light.a" }, { entity: "sensor.price", above: 0.8 }],
      },
      [line, onOff, prices],
    );
    const [, light, price] = context.config.series;
    expect(light && intervals(context, light)).toEqual([
      { from: START, to: START + HOUR, state: "on" },
    ]);
    expect(price && intervals(context, price)).toEqual([
      { from: START + HOUR, to: START + 2 * HOUR, state: "0.9" },
    ]);
  });
});

describe("mark lines", () => {
  it("draw a value, or an entity's state or attribute, on the axis of its unit", () => {
    const hass = fakeHass([
      entity("climate.room", "heat", { temperature: 21.5 }),
      entity("sensor.limit", "60", {
        unit_of_measurement: "%",
        friendly_name: "Limit",
      }),
    ]);
    const context = buildContext(
      {
        series: [
          { entity: "sensor.t", unit: "°C" },
          { entity: "sensor.h", unit: "%" },
        ],
        mark_lines: [
          { value: 25, name: "Hot", color: "red" },
          { entity: "climate.room", attribute: "temperature", name: "Target" },
          { entity: "sensor.limit" },
          { entity: "sensor.missing" },
        ],
      },
      [line, line],
      hass,
    );
    const marks = (buildOption(context).series as Json[]).filter((series) =>
      String(series.id).startsWith("mark-line"),
    );
    expect(
      marks.map((mark) => [(mark.markLine as Json).data, mark.yAxisIndex]),
    ).toEqual([
      [[{ yAxis: 25 }], 0],
      [[{ yAxis: 21.5 }], 0],
      [[{ yAxis: 60 }], 1],
    ]);
    const label = ((marks[2]?.markLine as Json).label as Json)
      .formatter as () => string;
    expect(label()).toBe("Limit  60%");
    const hot = ((marks[0]?.markLine as Json).label as Json).formatter as () => string;
    expect(hot()).toBe("Hot  25 °C");
    expect(() =>
      normalizeConfig({ type: "custom:echarts-card", series: [], mark_lines: [{}] }),
    ).toThrow(/entity or a value/);
  });
});

describe("mark lines beyond the data", () => {
  const draw = (extra: Record<string, unknown>) => {
    const hass = fakeHass([
      entity("sensor.peak", "3.4", { unit_of_measurement: "kW" }),
    ]);
    const context = buildContext(
      {
        series: [{ entity: "sensor.power", unit: "kW", type: "column" }],
        mark_lines: [{ entity: "sensor.peak", name: "Peak" }],
        ...extra,
      },
      [
        computed([
          [START, 0.4],
          [START + 6 * HOUR, 2.57],
          [START + 12 * HOUR, 1.2],
        ]),
      ],
      hass,
    );
    const chart = echarts.init(null, undefined, {
      renderer: "svg",
      ssr: true,
      width: 480,
      height: 220,
    });
    chart.setOption({ ...buildOption(context), animation: false });
    return chart;
  };

  it("stretch the axis to the line", () => {
    const chart = draw({});
    expect(chart.renderToSVGString()).toContain("Peak  3.4 kW");
    chart.dispose();
  });

  it("stretch a soft limit, and stay out of a fixed one", () => {
    const soft = draw({ yaxis: [{ max: "~3" }] });
    expect(soft.renderToSVGString()).toContain("Peak  3.4 kW");
    soft.dispose();
    const fixed = draw({ yaxis: [{ max: 3 }] });
    expect(fixed.renderToSVGString()).not.toContain("Peak");
    fixed.dispose();
  });

  it("stay on the axis when the toolbox zooms in", () => {
    const chart = draw({ show: { toolbox: true } });
    chart.dispatchAction({
      type: "dataZoom",
      dataZoomIndex: 0,
      startValue: START + 5 * HOUR,
      endValue: START + 7 * HOUR,
    });
    expect(chart.renderToSVGString()).toContain("Peak  3.4 kW");
    chart.dispose();
  });
});

describe("mark areas and statistics", () => {
  it("load the history of states even where the chart takes statistics", () => {
    const config = normalizeConfig({
      type: "custom:echarts-card",
      chart_type: "heatmap",
      series: [{ entity: "sensor.energy" }],
      mark_areas: [{ entity: "climate.pump" }],
    });
    const hass = fakeHass();
    const [energy, pump] = config.series;
    expect(energy && statisticsFor(energy, hass, "heatmap")).toBeDefined();
    expect(pump && statisticsFor(pump, hass, "heatmap")).toBeUndefined();
  });
});
