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

describe("the labels of mark lines and of now", () => {
  const labels = (end: number) => {
    const context = buildContext(
      {
        series: [{ entity: "sensor.t" }],
        mark_lines: [{ value: 21.5, name: "Target" }],
      },
      [line],
    );
    const option = buildOption({ ...context, span: { start: START, end } });
    const items = option.series as Json[];
    return {
      line: items.find((item) => item.id === "mark-line-0")?.fitLine as Json,
      now: items.find((item) => item.fitNow)?.fitNow as Json | undefined,
    };
  };

  it("say how much room they need", () => {
    const { line: target, now } = labels(NOW + DAY);
    expect(target.value).toBe(21.5);
    expect(target.width).toBeGreaterThan(40);
    expect(now).toMatchObject({ at: NOW, from: START, to: NOW + DAY });
    expect(now?.width).toBeGreaterThan(10);
  });

  it("have no now where the chart does not show it", () => {
    expect(labels(NOW).now).toBeUndefined();
  });
});

describe("mark lines until now", () => {
  const END = NOW + DAY;

  const itemOf = (raw: Record<string, unknown>, span = { start: START, end: END }) => {
    const context = buildContext(
      {
        series: [{ entity: "sensor.t" }],
        mark_lines: [{ value: 20, name: "Target", ...raw }],
      },
      [line],
    );
    return (buildOption({ ...context, span }).series as Json[]).find(
      (item) => item.id === "mark-line-0",
    );
  };

  interface Drawn {
    children: [
      { shape: { x1: number; x2: number; y1: number } },
      { x: number; y: number; style: { text: string; verticalAlign: string } },
    ];
  }

  const drawn = (y: number, view = { start: START, end: END }, width = 400) => {
    const render = itemOf({ extend_to: "now" })?.renderItem as (
      params: unknown,
      api: unknown,
    ) => Drawn | null;
    const coord = ([at = 0]: number[]) => [
      40 + ((at - view.start) / (view.end - view.start)) * width,
      y,
    ];
    return render({ coordSys: { x: 40, y: 10, width, height: 200 } }, { coord });
  };

  it("stop there, with the label before now", () => {
    const [stroke, label] = drawn(150)?.children ?? [];
    expect(stroke?.shape).toEqual({ x1: 40, y1: 150, x2: 240, y2: 150 });
    expect(label?.style).toMatchObject({
      text: "Target  20",
      verticalAlign: "bottom",
    });
    expect(label?.x).toBeGreaterThan(40);
    expect(label?.x).toBeLessThan(235);
  });

  it("keep the label inside the chart, and off the label of now", () => {
    const low = drawn(150)?.children[1];
    const top = drawn(12)?.children[1];
    expect(top?.style.verticalAlign).toBe("top");
    expect(top?.x).toBeLessThan(low?.x ?? 0);
  });

  it("put the label after now when there is no room before it", () => {
    expect(drawn(150, { start: NOW - HOUR, end: END })?.children[1].x).toBe(61);
    const tight = { start: NOW - HOUR, end: NOW + HOUR / 10 };
    expect(drawn(150, tight, 60)?.children[1].x).toBe(45);
  });

  it("stay in view when the chart is zoomed", () => {
    const before = drawn(150, { start: START, end: START + HOUR })?.children[0];
    expect(before?.shape).toMatchObject({ x1: 40, x2: 440 });
    expect(drawn(150, { start: NOW + HOUR, end: END })).toBeNull();
    expect(drawn(300)).toBeNull();
  });

  it("run to the end of the window otherwise", () => {
    expect(itemOf({})?.markLine).toBeDefined();
    expect(itemOf({ extend_to: "end" })?.markLine).toBeDefined();
    const past = { start: START - DAY, end: START };
    expect(itemOf({ extend_to: "now" }, past)?.markLine).toBeDefined();
    const future = { start: NOW + HOUR, end: END };
    expect(itemOf({ extend_to: "now" }, future)).toBeUndefined();
    expect(() => itemOf({ extend_to: "later" })).toThrow(
      'Invalid extend_to of mark_lines "later"; use one of: end, now',
    );
  });
});

describe("mark lines beyond the data", () => {
  const draw = (extra: Record<string, unknown>, end = NOW) => {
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
    const option = buildOption({ ...context, span: { start: START, end } });
    chart.setOption({ ...option, animation: false });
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

  it.each(["end", "now"])("stay on the axis when the toolbox zooms in", (extend_to) => {
    const chart = draw(
      {
        show: { toolbox: true },
        mark_lines: [{ entity: "sensor.peak", name: "Peak", extend_to }],
      },
      NOW + 6 * HOUR,
    );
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

describe("mark lines in another unit", () => {
  const marks = (
    unit: string,
    state: string,
    config: Parameters<typeof buildContext>[0],
  ): [unknown, unknown, string][] => {
    const hass = fakeHass([
      entity("sensor.limit", state, { unit_of_measurement: unit }),
    ]);
    const context = buildContext(config, [line, line], hass);
    return (buildOption(context).series as Json[])
      .filter((series) => String(series.id).startsWith("mark-line"))
      .map((item) => {
        const mark = item.markLine as Json;
        const label = (mark.label as Json).formatter as () => string;
        return [(mark.data as Json[])[0]?.yAxis, item.yAxisIndex, label()];
      });
  };
  const limit = [{ entity: "sensor.limit", name: "Limit" }];
  const power = { entity: "sensor.power", unit: "kW" };
  const heat = { entity: "sensor.t", unit: "°C" };

  it("are converted to the unit of the axis", () => {
    expect(marks("W", "1200", { series: [power], mark_lines: limit })).toEqual([
      [1.2, 0, "Limit  1.2 kW"],
    ]);
    expect(
      marks("kW", "4.2", {
        series: [{ entity: "sensor.power", unit: "W" }],
        mark_lines: limit,
      }),
    ).toEqual([[4200, 0, "Limit  4,200 W"]]);
  });

  it("find the axis they can be converted to", () => {
    expect(marks("W", "1200", { series: [heat, power], mark_lines: limit })).toEqual([
      [1.2, 1, "Limit  1.2 kW"],
    ]);
  });

  it("prefer the axis of their own unit", () => {
    const watts = { entity: "sensor.other", unit: "W" };
    expect(marks("W", "1200", { series: [power, watts], mark_lines: limit })).toEqual([
      [1200, 1, "Limit  1,200 W"],
    ]);
  });

  it("follow a chosen axis", () => {
    expect(
      marks("W", "1200", {
        yaxis: [{ id: "watts" }, { id: "kilowatts" }],
        series: [
          { entity: "sensor.other", unit: "W", yaxis_id: "watts" },
          { ...power, yaxis_id: "kilowatts" },
        ],
        mark_lines: [{ entity: "sensor.limit", name: "Limit", yaxis_id: "kilowatts" }],
      }),
    ).toEqual([[1.2, 1, "Limit  1.2 kW"]]);
  });

  it("keep a value that has no conversion", () => {
    expect(marks("%", "60", { series: [power], mark_lines: limit })).toEqual([
      [60, 0, "Limit  60%"],
    ]);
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
