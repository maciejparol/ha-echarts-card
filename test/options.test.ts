import * as echarts from "echarts";
import { describe, expect, it } from "vitest";
import type { Json } from "../src/options/common";
import { buildOption } from "../src/options";
import { CHART_TYPES } from "../src/types";
import { bandsOf, binsFor } from "../src/options/distribution";
import { dateKey, segments } from "../src/options/grid";
import { hierarchy } from "../src/options/hierarchy";
import { niceCeil } from "../src/options/single";
import { axisBound } from "../src/options/timeseries";
import { DAY, HOUR, NOW, buildContext, computed } from "./fixtures";

const START = NOW - DAY;

type SeriesList = Json[];
const seriesOf = (option: Json): SeriesList => option.series as SeriesList;
const ids = (option: Json) => seriesOf(option).map((item) => item.id);

const line = computed([
  [START, 1],
  [START + HOUR, 3],
  [NOW, 2],
]);

describe("axisBound", () => {
  it("reads numbers, soft and relative bounds", () => {
    expect(axisBound(undefined, "min")).toBeUndefined();
    expect(axisBound("auto", "min")).toBeUndefined();
    expect(axisBound(5, "min")).toBe(5);
    expect(axisBound("7", "max")).toBe(7);
    const soft = axisBound("~10", "min") as (extent: {
      min: number;
      max: number;
    }) => number;
    expect(soft({ min: 12, max: 30 })).toBe(10);
    expect(soft({ min: 5, max: 30 })).toBe(5);
    const relative = axisBound("|+2|", "max") as (extent: {
      min: number;
      max: number;
    }) => number;
    expect(relative({ min: 0, max: 30 })).toBe(32);
    expect(() => axisBound("lots", "max")).toThrow(/yaxis max/);
  });
});

describe("time series", () => {
  it("draws a line over the window, with a pulse at its latest point", () => {
    const option = buildOption(
      buildContext({ series: [{ entity: "sensor.a" }] }, [line]),
    );
    expect(ids(option)).toEqual(["s0", "s0-pulse"]);
    const [main] = seriesOf(option);
    expect(main).toMatchObject({
      type: "line",
      data: line.points,
      areaStyle: undefined,
    });
    expect(main).not.toHaveProperty("animation");
    expect(main).not.toHaveProperty("sampling");
    expect(option.xAxis).toMatchObject({ type: "time", min: START, max: NOW });
    expect((option.legend as Json).show).toBe(false);
  });

  it("shows neither now nor a pulse in a past period of a range_selector", () => {
    const draw = (range: object, end: number) => {
      const context = buildContext(
        { series: [{ entity: "sensor.a" }], show: { now_marker: true }, ...range },
        [
          computed([
            [end - HOUR, 1],
            [end, 2],
          ]),
        ],
      );
      const option = buildOption({ ...context, span: { start: end - DAY, end } });
      return [ids(option), Boolean(seriesOf(option)[0]?.markLine)];
    };
    const range = { range_selector: { presets: ["last_24h"] } };
    expect(draw(range, NOW)).toEqual([["s0", "s0-pulse"], true]);
    expect(draw(range, NOW - DAY)).toEqual([["s0"], false]);
    expect(draw({}, NOW - DAY)).toEqual([["s0", "s0-pulse"], true]);
  });

  it("keeps a lone column as narrow as the ones to come", () => {
    const data = (...times: number[][]) =>
      seriesOf(
        buildOption(
          buildContext(
            {
              series: times.map((_, i) => ({ entity: `sensor.${i}`, type: "column" })),
            },
            times.map((list) => computed(list.map((at) => [at, 1]))),
          ),
        ),
      ).map((item) => (item.data as unknown[]).length);
    expect(data([START])).toEqual([2]);
    expect(data([START], [START])).toEqual([2, 2]);
    expect(data([START], [START + HOUR])).toEqual([1, 1]);
    expect(data([START], [])).toEqual([2, 0]);
  });

  it("leaves the pulse and the pointer to the layer over the chart", () => {
    const option = buildOption(
      buildContext({ series: [{ entity: "sensor.a" }] }, [line]),
    );
    const [main, pulse] = seriesOf(option);
    expect(main).toMatchObject({ silent: true, track: { size: 10 } });
    expect((main?.track as Json).beat).toBe((pulse?.itemStyle as Json).color);
    expect(pulse).toMatchObject({ type: "scatter", silent: true });
  });

  it("draws new states at once, unless they are to be animated", () => {
    const update = (chart_type: string, type = "line", effects = {}) => {
      const { animation, animationDuration, animationDurationUpdate } = buildOption(
        buildContext({ chart_type, effects, series: [{ entity: "sensor.a", type }] }, [
          line,
        ]),
      );
      return [animation, animationDuration, animationDurationUpdate];
    };
    expect(update("line")).toEqual([true, 900, 0]);
    expect(update("line", "column")).toEqual([true, 900, 0]);
    expect(update("gauge")).toEqual([true, 900, 0]);
    expect(update("donut")).toEqual([true, 900, 450]);
    const live = { live_animation: true };
    expect(update("line", "line", live)).toEqual([true, 900, 450]);
    expect(update("line", "column", live)).toEqual([true, 900, 450]);
    expect(update("gauge", "line", live)).toEqual([true, 900, 450]);
    expect(update("line", "line", { ...live, animation: false })[0]).toBe(false);
  });

  it("unrolls lines, areas and bands, and lets the rest grow its own way", () => {
    const entrance = (...types: string[]) =>
      buildOption(
        buildContext(
          { series: types.map((type) => ({ entity: "sensor.a", type })) },
          types.map(() => line),
        ),
      ).entrance;
    expect(entrance("line", "area")).toBe("curtain");
    expect(entrance("line", "column")).toBeUndefined();
    expect(entrance("scatter")).toBeUndefined();
  });

  it("keeps the highlight of columns unless lines would be drawn again with it", () => {
    const emphasis = (...types: string[]) =>
      seriesOf(
        buildOption(
          buildContext(
            { series: types.map((type) => ({ entity: "sensor.a", type })) },
            types.map(() => line),
          ),
        ),
      )
        .filter((item) => item.type === "bar")
        .map((item) => (item.emphasis as Json).disabled);
    expect(emphasis("column")).toEqual([false]);
    expect(emphasis("column", "line")).toEqual([true]);
  });

  describe("with more points than the chart has pixels", () => {
    const busy = computed(
      Array.from({ length: 86_400 }, (_, second): [number, number] => [
        START + second * 1000,
        second === 43_210 ? 900 : (second % 60) / 10,
      ]),
    );
    const average = (option: Json) =>
      seriesOf(option).find((item) => item.id === "s0-average");

    it("draws a few points per column that keep every peak", () => {
      const option = buildOption(
        buildContext({ series: [{ entity: "sensor.a", moving_average: "1h" }] }, [
          busy,
        ]),
      );
      const [main] = seriesOf(option);
      const data = main?.data as [number, number][];
      expect(data.length).toBeLessThanOrEqual(8000);
      expect(data).toContainEqual([START + 43_210_000, 900]);
      expect(data[0]).toEqual(busy.points[0]);
      expect(data.at(-1)).toEqual(busy.points.at(-1));
      expect(main?.sampling).toBeUndefined();
      expect(main?.animation).toBe(false);
      expect((average(option)?.data as unknown[]).length).toBeLessThanOrEqual(8000);
      expect(option.animationDurationUpdate).toBe(0);
    });

    it("as many columns as the card asks for", () => {
      const [main] = seriesOf(
        buildOption({
          ...buildContext({ series: [{ entity: "sensor.a" }] }, [busy]),
          columns: 500,
        }),
      );
      const data = main?.data as [number, number][];
      expect(data.length).toBeLessThanOrEqual(2000);
      expect(data).toContainEqual([START + 43_210_000, 900]);
    });

    it("hands them all over when they can be zoomed into, or are stacked", () => {
      for (const raw of [
        { show: { zoom: true }, series: [{ entity: "sensor.a" }] },
        { series: [{ entity: "sensor.a", stack: "total" }] },
      ]) {
        const [main] = seriesOf(buildOption(buildContext(raw, [busy])));
        expect(main?.data).toBe(busy.points);
        expect(main?.sampling).toBe("lttb");
      }
    });

    it("draws every point when they fit, with none left out", () => {
      const fitting = computed(busy.points.slice(0, 6000));
      const [main] = seriesOf(
        buildOption(buildContext({ series: [{ entity: "sensor.a" }] }, [fitting])),
      );
      expect(main?.data).toBe(fitting.points);
      expect(main?.sampling).toBeUndefined();
      expect(main?.animation).toBe(false);
    });
  });

  it("puts the toolbox on a row of its own, under a legend if there is one", () => {
    const optionOf = (show: Record<string, unknown>, count: number) =>
      buildOption(
        buildContext(
          {
            show,
            series: ["sensor.a", "sensor.b"]
              .slice(0, count)
              .map((entity) => ({ entity })),
          },
          [line, line].slice(0, count),
        ),
      );
    const top = (option: Json, key: string) => (option[key] as { top: number }).top;
    const plain = optionOf({}, 2);
    const both = optionOf({ toolbox: true }, 2);
    const alone = optionOf({ toolbox: true }, 1);
    const hidden = optionOf({ toolbox: true, legend: false }, 2);
    const bare = optionOf({}, 1);
    expect(top(both, "toolbox")).toBeGreaterThan(0);
    expect(top(both, "grid") - top(plain, "grid")).toBe(top(both, "toolbox"));
    expect(both.legend).toMatchObject({ left: "center", top: 0 });
    for (const option of [alone, hidden]) {
      expect(top(option, "toolbox")).toBe(0);
      expect(top(option, "grid")).toBe(top(plain, "grid"));
    }
    expect(top(bare, "grid")).toBeLessThan(top(alone, "grid"));
  });

  it("fills areas and draws columns", () => {
    const option = buildOption(
      buildContext(
        {
          series: [
            { entity: "sensor.a", type: "area" },
            { entity: "sensor.b", type: "column" },
          ],
        },
        [line, line],
      ),
    );
    const [area, column] = seriesOf(option);
    expect(area?.areaStyle).toBeDefined();
    expect(column?.type).toBe("bar");
    expect((option.legend as Json).show).toBe(true);
  });

  it("dashes lines and the edges of areas, with ends that leave the gaps open", () => {
    const series = buildOption(
      buildContext(
        {
          series: [
            { entity: "sensor.a" },
            { entity: "sensor.b", stroke_dash: 5, stroke_width: 4 },
            { entity: "sensor.c", type: "area", stroke_dash: [8, 4] },
          ],
          effects: { pulse: false },
        },
        [line, line, line],
      ),
    ).series as Json[];
    expect(series.map((item) => item.lineStyle)).toMatchObject([
      { type: "solid", cap: "round" },
      { type: 5, cap: "butt", width: 4 },
      { type: [8, 4], cap: "butt", width: 2 },
    ]);
  });

  it("marks the first highest and lowest values with pills sized to their text", () => {
    const option = buildOption(
      buildContext({ series: [{ entity: "sensor.a", show: { extremas: true } }] }, [
        computed([
          [START, 4],
          [START + HOUR, 1],
          [START + 2 * HOUR, null],
          [START + 3 * HOUR, 9],
          [NOW, 9],
        ]),
      ]),
    );
    const marks = (seriesOf(option)[0]?.markPoint as Json).data as Json[];
    expect(marks.map(({ coord, value }) => [coord, value])).toEqual([
      [[START + 3 * HOUR, 9], 9],
      [[START + HOUR, 1], 1],
    ]);
    expect(marks.map((mark) => (mark.label as Json).position)).toEqual([
      "top",
      "bottom",
    ]);
    expect(marks.map((mark) => (mark.pill as Json).extreme)).toEqual(["max", "min"]);
  });

  describe("chosen extremes", () => {
    const points = computed([
      [START, 4],
      [START + HOUR, 1],
      [START + 3 * HOUR, 9],
      [NOW, 5],
    ]);
    const marksOf = (
      extremas: unknown,
      series: Json = {},
      data = points,
      span?: { start: number; end: number },
    ) => {
      const context = buildContext(
        { series: [{ entity: "sensor.a", unit: "kW", ...series, show: { extremas } }] },
        [data],
      );
      const option = buildOption(span ? { ...context, span } : context);
      const mark = seriesOf(option)[0]?.markPoint as Json;
      const { formatter } = mark.label as {
        formatter: (params: { value: unknown; data: Json }) => string;
      };
      return (mark.data as Json[]).map((item) =>
        formatter({ value: item.value, data: item }),
      );
    };

    it("marks only the minimum or the maximum", () => {
      expect(marksOf(true)).toEqual(["9 kW", "1 kW"]);
      expect(marksOf("min")).toEqual(["1 kW"]);
      expect(marksOf("max")).toEqual(["9 kW"]);
    });

    it("adds the time", () => {
      expect(marksOf("time")).toEqual(["9 kW · 15:00", "1 kW · 13:00"]);
      expect(marksOf("min+time")).toEqual(["1 kW · 13:00"]);
      expect(marksOf("max+time")).toEqual(["9 kW · 15:00"]);
    });

    it("adds the date in a window longer than a day", () => {
      const week = { start: NOW - 7 * DAY, end: NOW };
      expect(marksOf("max+time", {}, points, week)).toEqual(["9 kW · Dec 4 15:00"]);
    });

    it("leaves the time out of values that stand for a whole day", () => {
      const week = { start: NOW - 7 * DAY, end: NOW };
      const days = computed([
        [NOW - 3 * DAY, 4],
        [NOW - 2 * DAY, 9],
        [NOW - DAY, 1],
      ]);
      const grouped = { type: "column", group_by: { func: "max", duration: "1d" } };
      const daily = { type: "column", statistics: { type: "max", period: "day" } };
      expect(marksOf("max+time", grouped, days, week)).toEqual(["9 kW · Dec 3"]);
      expect(marksOf("max+time", daily, days, week)).toEqual(["9 kW · Dec 3"]);
      expect(marksOf("max+time", {}, days, week)).toEqual(["9 kW · Dec 3 12:00"]);
    });

    it("sizes the pill to the value with its time", () => {
      const width = (extremas: string) => {
        const option = buildOption(
          buildContext({ series: [{ entity: "sensor.a", show: { extremas } }] }, [
            points,
          ]),
        );
        const [mark] = (seriesOf(option)[0]?.markPoint as Json).data as Json[];
        return (mark?.pill as { width: number }).width;
      };
      expect(width("max+time")).toBeGreaterThan(width("max"));
    });

    it("draws the time of a stacked series where ECharts finds the extreme", () => {
      const option = buildOption(
        buildContext(
          {
            series: ["sensor.a", "sensor.b"].map((entity) => ({
              entity,
              type: "column",
              stack: "total",
              unit: "kW",
              show: { extremas: "max+time" },
            })),
          },
          [points, points],
        ),
      );
      const chart = echarts.init(null, null, {
        renderer: "svg",
        ssr: true,
        width: 600,
        height: 300,
      });
      chart.setOption({ ...option, animation: false });
      const svg = chart.renderToSVGString();
      chart.dispose();
      expect(svg.match(/9 kW · 15:00/g)).toHaveLength(2);
      expect(svg).not.toContain("1 kW ·");
    });
  });

  it("leaves the extremes of a stacked series to ECharts, at the stacked height", () => {
    const option = buildOption(
      buildContext(
        { series: [{ entity: "sensor.a", stack: "total", show: { extremas: true } }] },
        [line],
      ),
    );
    const marks = (seriesOf(option)[0]?.markPoint as Json).data as Json[];
    expect(marks.map((mark) => [mark.type, mark.pill])).toEqual([
      ["max", undefined],
      ["min", undefined],
    ]);
  });

  describe("stacks", () => {
    const stack = (type: string) => ({
      series: [
        { entity: "sensor.a", type, stack: "total" },
        { entity: "sensor.b", type, stack: "total" },
      ],
    });

    it("stacks columns by their time, not by their place in the data", () => {
      const option = buildOption(
        buildContext(stack("column"), [
          computed([
            [START, 1],
            [START + HOUR, 2],
            [START + 2 * HOUR, 3],
          ]),
          computed([
            [START + HOUR, 5],
            [START + 2 * HOUR, 6],
          ]),
        ]),
      );
      const [first, second] = seriesOf(option);
      expect(first?.data).toEqual([
        [START, 1],
        [START + HOUR, 2],
        [START + 2 * HOUR, 3],
      ]);
      expect(second?.data).toEqual([
        [START, null],
        [START + HOUR, 5],
        [START + 2 * HOUR, 6],
      ]);
    });

    it("holds a line's value between its own points, and nowhere beyond them", () => {
      const option = buildOption(
        buildContext(stack("area"), [
          computed([
            [START, 1],
            [START + 2 * HOUR, 3],
          ]),
          computed([
            [START + HOUR, 10],
            [START + 3 * HOUR, 30],
          ]),
        ]),
      );
      const [first, second] = seriesOf(option);
      expect(first?.data).toEqual([
        [START, 1],
        [START + HOUR, 1],
        [START + 2 * HOUR, 3],
        [START + 3 * HOUR, null],
      ]);
      expect(second?.data).toEqual([
        [START, null],
        [START + HOUR, 10],
        [START + 2 * HOUR, 10],
        [START + 3 * HOUR, 30],
      ]);
    });

    it("keeps a gap in a line a gap", () => {
      const option = buildOption(
        buildContext(stack("line"), [
          computed([
            [START, 1],
            [START + HOUR, null],
            [START + 3 * HOUR, 4],
          ]),
          computed([
            [START, 2],
            [START + 2 * HOUR, 2],
          ]),
        ]),
      );
      expect(seriesOf(option)[0]?.data).toEqual([
        [START, 1],
        [START + HOUR, null],
        [START + 2 * HOUR, null],
        [START + 3 * HOUR, 4],
      ]);
    });

    it("hands the points over untouched when the series share their times", () => {
      const a = computed([
        [START, 1],
        [START + HOUR, 2],
      ]);
      const b = computed([
        [START, 3],
        [START + HOUR, 4],
      ]);
      const [first, second] = seriesOf(
        buildOption(buildContext(stack("column"), [a, b])),
      );
      expect(first?.data).toBe(a.points);
      expect(second?.data).toBe(b.points);
    });

    it("puts the pulse of a stacked line on its stack, right after its own series", () => {
      const option = buildOption(
        buildContext(stack("area"), [
          computed([
            [START, 1],
            [NOW, 2],
          ]),
          computed([
            [START, 3],
            [START + HOUR, 4],
            [NOW, 5],
          ]),
        ]),
      );
      expect(ids(option)).toEqual(["s0", "s0-pulse", "s1", "s1-pulse"]);
      const pulses = seriesOf(option).filter((item) => item.type === "scatter");
      for (const pulse of pulses) {
        expect(pulse).toMatchObject({
          stack: "total",
          data: [
            [START, null],
            [START + HOUR, null],
            [NOW, 0],
          ],
        });
      }
    });

    describe("in the tooltip", () => {
      const tip = (raw: Record<string, unknown>, values: number[][]) => {
        const option = buildOption(
          buildContext(
            raw,
            values.map((list) =>
              computed(
                list.map((value, position): [number, number] => [
                  START + position * HOUR,
                  value,
                ]),
              ),
            ),
          ),
        );
        const tooltip = (option.tooltip as Json).formatter as (
          params: Json[],
        ) => string;
        return (position: number) =>
          tooltip(
            seriesOf(option)
              .filter((item) => item.type !== "scatter")
              .map((item) => ({
                seriesId: item.id,
                dataIndex: position,
                axisValue: START + position * HOUR,
                value: (item.data as Json[])[position],
              })),
          );
      };
      const energy = (extra: Record<string, unknown> = {}) => ({
        ...extra,
        series: [
          { entity: "sensor.a", type: "column", stack: "total", unit: "kWh" },
          { entity: "sensor.b", type: "column", stack: "total", unit: "kWh" },
        ],
      });

      it("adds up a stack", () => {
        const text = tip(energy(), [
          [2, 1],
          [5, 3],
        ])(0);
        expect(text).toContain("Total");
        expect(text).toContain("7 kWh");
      });

      it("leaves the total out when asked, or when the units differ", () => {
        expect(
          tip(energy({ show: { stack_total: false } }), [[2], [5]])(0),
        ).not.toContain("Total");
        expect(
          tip(
            {
              series: [
                { entity: "sensor.a", stack: "total", unit: "kWh" },
                { entity: "sensor.b", stack: "total", unit: "W" },
              ],
            },
            [[2], [5]],
          )(0),
        ).not.toContain("Total");
      });

      it("names each stack's total when there are several", () => {
        const text = tip(
          {
            series: [
              { entity: "sensor.a", stack: "up", unit: "W" },
              { entity: "sensor.b", stack: "up", unit: "W" },
              { entity: "sensor.c", stack: "down", unit: "W" },
              { entity: "sensor.d", stack: "down", unit: "W" },
            ],
          },
          [[1], [2], [3], [4]],
        )(0);
        expect(text).toContain("Total · up");
        expect(text).toContain("3 W");
        expect(text).toContain("Total · down");
        expect(text).toContain("7 W");
      });

      it("has no name for the total of a stack without one", () => {
        const all = { type: "column", unit: "W" };
        const text = tip(
          {
            stacked: true,
            series: [
              { ...all, entity: "sensor.a" },
              { ...all, entity: "sensor.b" },
              { ...all, entity: "sensor.c", stack: "out" },
              { ...all, entity: "sensor.d", stack: "out" },
            ],
          },
          [[1], [2], [3], [4]],
        )(0);
        expect(text).toContain("3 W");
        expect(text).toContain("Total · out");
        expect(text).not.toContain("column");
      });

      it("shows each share with its own value, and the total of the values", () => {
        const text = tip(energy({ stack_type: "percent" }), [
          [1, 3],
          [3, 1],
        ])(1);
        expect(text).toContain("75% · 3 kWh");
        expect(text).toContain("25% · 1 kWh");
        expect(text).toContain("4 kWh");
      });
    });

    describe("of everything, with stacked", () => {
      const stacksOf = (
        config: Parameters<typeof buildContext>[0],
        data = [line, line, line, line],
      ) =>
        seriesOf(buildOption(buildContext(config, data)))
          .filter((item) => /^s\d+$/.test(String(item.id)))
          .map((item) => item.stack);
      const column = (entity: string, extra: Record<string, unknown> = {}) => ({
        entity,
        type: "column",
        unit: "W",
        ...extra,
      });

      it("stacks the series of a kind, and only when asked", () => {
        const series = [column("sensor.a"), column("sensor.b")];
        expect(stacksOf({ series })).toEqual([undefined, undefined]);
        const [first, second] = stacksOf({ stacked: true, series });
        expect(first).toBeTruthy();
        expect(second).toBe(first);
      });

      it("keeps kinds, units and axes apart, and leaves a lone series alone", () => {
        const mixed = stacksOf({
          stacked: true,
          series: [
            column("sensor.a"),
            column("sensor.b"),
            { entity: "sensor.c", type: "line", unit: "W" },
            column("sensor.d", { unit: "°C" }),
          ],
        });
        expect(mixed[0]).toBe(mixed[1]);
        expect(mixed.slice(2)).toEqual([undefined, undefined]);
        const [first, second, third] = stacksOf({
          stacked: true,
          yaxis: [{ id: "left" }, { id: "right" }],
          series: [
            column("sensor.a"),
            column("sensor.b", { yaxis_id: "left" }),
            column("sensor.c", { yaxis_id: "right" }),
          ],
        });
        expect(first).toBe(second);
        expect(third).toBeUndefined();
      });

      it("keeps the stacks that are named, by either name", () => {
        const [first, second, third, fourth] = stacksOf({
          stacked: true,
          series: [
            column("sensor.a", { stack_group: "in" }),
            column("sensor.b", { stack: "in" }),
            column("sensor.c"),
            column("sensor.d"),
          ],
        });
        expect([first, second]).toEqual(["in", "in"]);
        expect(third).toBe(fourth);
        expect(third).not.toBe("in");
      });

      it("leaves out what a series is compared with", () => {
        const [first, second, earlier] = stacksOf({
          stacked: true,
          series: [column("sensor.a", { compare: "1d" }), column("sensor.b")],
        });
        expect(first).toBe(second);
        expect(earlier).toBeUndefined();
      });
    });

    it("stacks shares of a hundred, on an axis from 0 to 100%", () => {
      const option = buildOption(
        buildContext(
          {
            stack_type: "percent",
            series: [
              { entity: "sensor.a", type: "column", stack: "total", unit: "kWh" },
              { entity: "sensor.b", type: "column", stack: "total", unit: "kWh" },
              { entity: "sensor.c", unit: "°C" },
            ],
          },
          [
            computed([
              [START, 1],
              [START + HOUR, 0],
            ]),
            computed([
              [START, 3],
              [START + HOUR, 0],
            ]),
            line,
          ],
        ),
      );
      const [first, second, own] = seriesOf(option);
      expect(first?.data).toEqual([
        [START, 25],
        [START + HOUR, null],
      ]);
      expect(second?.data).toEqual([
        [START, 75],
        [START + HOUR, null],
      ]);
      expect(own?.data).toBe(line.points);
      const [shares, degrees] = option.yAxis as Json[];
      expect(shares).toMatchObject({ min: 0, max: 100, interval: 25, scale: false });
      expect(
        (shares?.axisLabel as { formatter: (value: number) => string }).formatter(50),
      ).toBe("50%");
      expect(degrees).toMatchObject({
        min: undefined,
        max: undefined,
        interval: undefined,
      });
    });

    it("aligns each stack on its own", () => {
      const option = buildOption(
        buildContext(
          {
            series: [
              { entity: "sensor.a", type: "column", stack: "one" },
              { entity: "sensor.b", type: "column", stack: "two" },
            ],
          },
          [computed([[START, 1]]), computed([[START + HOUR, 2]])],
        ),
      );
      expect(seriesOf(option).map((item) => item.data)).toEqual([
        [[START, 1]],
        [[START + HOUR, 2]],
      ]);
    });
  });

  it("stacks a band from its lower edge", () => {
    const band = computed([[START, 1]], { upper: [[START, 4]] });
    const option = buildOption(
      buildContext({ series: [{ entity: "sensor.a", type: "band" }] }, [band]),
    );
    expect(ids(option)).toEqual(["s0-base", "s0"]);
    expect(seriesOf(option)[1]?.data).toEqual([[START, 3]]);
  });

  it("centers columns of periods and marks the current one", () => {
    const context = buildContext(
      { series: [{ entity: "sensor.price", type: "column" }] },
      [
        computed(
          [
            [NOW - HOUR, 1],
            [NOW, 2],
            [NOW + HOUR, 3],
          ],
          { step: HOUR },
        ),
      ],
    );
    context.now = NOW + HOUR / 2;
    const option = buildOption(context);
    const [bars] = seriesOf(option);
    const items = bars?.data as Json[];
    expect(items[0]).toMatchObject({
      value: [NOW - HOUR / 2, 1],
      itemStyle: { opacity: 0.4 },
    });
    expect(items[1]).toMatchObject({
      value: [NOW + HOUR / 2, 2],
      itemStyle: { borderWidth: 1.5 },
    });
    expect(items[2]).toEqual([NOW + 1.5 * HOUR, 3]);
    const tooltip = (option.tooltip as Json).formatter as (params: Json[]) => string;
    expect(
      tooltip([{ seriesId: "s0", axisValue: NOW + HOUR / 2, value: [0, 2] }]),
    ).toContain("12:00–13:00");
  });

  it("draws boxes and describes them", () => {
    const box = {
      start: START,
      end: START + DAY,
      min: 1,
      q1: 2,
      median: 3,
      q3: 4,
      max: 5,
    };
    const option = buildOption(
      buildContext({ series: [{ entity: "sensor.a", type: "boxplot", unit: "°C" }] }, [
        computed([[START, 3]], { boxes: [box] }),
      ]),
    );
    const [item] = seriesOf(option);
    expect(item).toMatchObject({ type: "custom", data: [[START + DAY / 2, 1, 5]] });
    const tooltip = (option.tooltip as Json).formatter as (params: Json[]) => string;
    const text = tooltip([
      { seriesId: "s0", dataIndex: 0, axisValue: START + DAY / 2 },
    ]);
    expect(text).toContain("1 – 5 °C");
    expect(text).toContain("Median");
    expect(text).toContain("2 – 4 °C");
  });

  it("colors by thresholds", () => {
    const option = buildOption(
      buildContext(
        {
          series: [
            {
              entity: "sensor.a",
              color_threshold: [
                { value: 20, color: "red" },
                { value: 0, color: "blue" },
              ],
            },
          ],
        },
        [line],
      ),
    );
    expect(option.visualMap).toEqual([
      expect.objectContaining({
        seriesIndex: 0,
        pieces: [
          { color: "blue", lt: 20 },
          { color: "red", gte: 20, lt: 21 },
          { color: "red", gte: 21 },
        ],
      }),
    ]);
  });

  describe("colors a line by", () => {
    const colorsOf = (type: string, thresholds: Json[]): string[] => {
      const chart = echarts.init(null, undefined, {
        renderer: "svg",
        ssr: true,
        width: 480,
        height: 220,
      });
      const context = buildContext(
        {
          series: [{ entity: "sensor.a", type, color_threshold: thresholds }],
          effects: { pulse: false },
        },
        [line],
      );
      chart.setOption({ ...buildOption(context), animation: false });
      const stops = chart.renderToSVGString().matchAll(/stop-color="([^"]+)"/g);
      chart.dispose();
      return [...new Set([...stops].map(([, color]) => color ?? ""))].sort();
    };
    const steps = [
      { value: 0, color: "#0000ff" },
      { value: 2, color: "#00ff00" },
      { value: 2.5, color: "#ff0000" },
    ];

    for (const type of ["line", "area"]) {
      it(`one, two or three thresholds, as ${type}`, () => {
        expect(colorsOf(type, steps.slice(0, 1))).toEqual(["#0000ff"]);
        expect(colorsOf(type, steps.slice(0, 2))).toEqual(["#0000ff", "#00ff00"]);
        expect(colorsOf(type, steps)).toEqual(["#0000ff", "#00ff00", "#ff0000"]);
      });
    }
  });

  it("gives each unit its own axis", () => {
    const option = buildOption(
      buildContext(
        {
          series: [
            { entity: "sensor.t", unit: "°C" },
            { entity: "sensor.h", unit: "%" },
            { entity: "sensor.t2", unit: "°C" },
          ],
        },
        [line, line, line],
      ),
    );
    const axes = option.yAxis as Json[];
    expect(axes.map((axis) => axis.position)).toEqual(["left", "right"]);
    expect(
      seriesOf(option)
        .filter((item) => item.type === "line")
        .map((item) => item.yAxisIndex),
    ).toEqual([0, 1, 0]);
  });

  it("puts series on the axes they name", () => {
    const context = buildContext(
      {
        yaxis: [{ id: "a" }, { id: "b", min: 0 }],
        series: [{ entity: "sensor.a", yaxis_id: "b" }],
      },
      [line],
    );
    expect(seriesOf(buildOption(context))[0]?.yAxisIndex).toBe(1);
    const wrong = buildContext(
      { yaxis: [{ id: "a" }], series: [{ entity: "sensor.a", yaxis_id: "c" }] },
      [line],
    );
    expect(() => buildOption(wrong)).toThrow(/matches no yaxis/);
  });

  it("marks now when the window reaches into the future", () => {
    const context = buildContext({ series: [{ entity: "sensor.a" }] }, [line]);
    context.span = { start: START, end: NOW + DAY };
    expect(seriesOf(buildOption(context))[0]?.markLine).toBeDefined();
  });

  it("merges the user's options last", () => {
    const option = buildOption(
      buildContext(
        {
          series: [{ entity: "sensor.a", echarts: { z: 9 } }],
          echarts_options: { grid: { left: 40 } },
        },
        [line],
      ),
    );
    expect(option.grid).toMatchObject({ left: 40, right: 6 });
    expect(seriesOf(option)[0]?.z).toBe(9);
  });
});

describe("single values", () => {
  const values = [computed([[NOW, 10]]), computed([[NOW, 20]])];
  const two = [
    { entity: "sensor.a", name: "A", unit: "W" },
    { entity: "sensor.b", name: "B", unit: "W" },
  ];

  it("shows a donut with the total in the middle", () => {
    const option = buildOption(
      buildContext({ chart_type: "donut", series: two }, values),
    );
    expect(option.title).toMatchObject({ text: "30 W" });
    expect(seriesOf(option)[0]?.data).toEqual([
      expect.objectContaining({ name: "A", value: 10, entity: "sensor.a" }),
      expect.objectContaining({ name: "B", value: 20, entity: "sensor.b" }),
    ]);
  });

  it("shows one gauge, or rings for several", () => {
    const one = buildOption(
      buildContext(
        { chart_type: "gauge", series: [{ entity: "sensor.a", max: 50 }] },
        values,
      ),
    );
    expect(seriesOf(one)[0]).toMatchObject({
      type: "gauge",
      max: 50,
      data: [{ value: 10 }],
    });
    const rings = buildOption(
      buildContext({ chart_type: "gauge", series: two }, values),
    );
    expect(seriesOf(rings).map((item) => item.radius)).toEqual(["92%", "75%"]);
  });

  it("scales a radar to a round number", () => {
    const option = buildOption(
      buildContext({ chart_type: "radar", series: two }, values),
    );
    expect((option.radar as Json).indicator).toEqual([
      { name: "A", min: 0, max: 25 },
      { name: "B", min: 0, max: 25 },
    ]);
  });

  it("links sankey nodes to their sources", () => {
    const option = buildOption(
      buildContext(
        {
          chart_type: "sankey",
          series: [
            { entity: "sensor.a", name: "House", source: "Grid" },
            { entity: "sensor.b", name: "Heat pump", source: "House" },
          ],
        },
        values,
      ),
    );
    const [sankey] = seriesOf(option);
    expect(sankey?.links).toEqual([
      { source: "Grid", target: "House", value: 10 },
      { source: "House", target: "Heat pump", value: 20 },
    ]);
    expect((sankey?.data as Json[]).map((node) => node.name)).toEqual([
      "House",
      "Heat pump",
      "Grid",
    ]);
  });

  it("rounds scales up", () => {
    expect(niceCeil(87)).toBe(100);
    expect(niceCeil(1.2)).toBe(2);
    expect(niceCeil(230)).toBe(250);
    expect(niceCeil(0)).toBe(1);
  });
});

describe("grids", () => {
  it("puts hours into a heatmap by day", () => {
    const at = new Date(2026, 11, 5, 9).getTime();
    const option = buildOption(
      buildContext({ chart_type: "heatmap", series: [{ entity: "sensor.a" }] }, [
        computed([
          [at, 2],
          [at + 60_000, 4],
        ]),
      ]),
    );
    const data = seriesOf(option)[0]?.data as number[][];
    expect(data).toEqual([[9, 1, 3]]);
  });

  it("keeps the hour labels of a heatmap clear of its color scale", () => {
    const option = buildOption(
      buildContext({ chart_type: "heatmap", series: [{ entity: "sensor.a" }] }, [
        computed([[NOW - HOUR, 2]]),
      ]),
    );
    const LABEL_MARGIN = 8;
    const LINE_HEIGHT = 1.4;
    const SCALE_MARKER = 16;
    const label = (option.xAxis as Json).axisLabel as { fontSize: number };
    const scale = option.visualMap as { bottom: number; itemWidth: number };
    const grid = option.grid as { bottom: number };
    expect(grid.bottom - scale.bottom).toBeGreaterThanOrEqual(
      LABEL_MARGIN + label.fontSize * LINE_HEIGHT + scale.itemWidth + SCALE_MARKER,
    );
  });

  it("draws one series in a heatmap or a calendar, and says so of more", () => {
    for (const chart_type of ["heatmap", "calendar"]) {
      const two = [computed([[NOW - HOUR, 2]]), computed([[NOW - HOUR, 3]])];
      expect(() =>
        buildOption(
          buildContext(
            {
              chart_type,
              series: [{ entity: "sensor.a" }, { entity: "sensor.b" }],
            },
            two,
          ),
        ),
      ).toThrow(`${chart_type} draws one series; give sensor.b a card of its own`);
      expect(() =>
        buildOption(
          buildContext(
            {
              chart_type,
              series: [
                { entity: "sensor.a" },
                { entity: "sensor.b", show: { in_chart: false } },
              ],
            },
            two,
          ),
        ),
      ).not.toThrow();
    }
  });

  it("puts days into a calendar", () => {
    const at = new Date(2026, 11, 4, 9).getTime();
    const option = buildOption(
      buildContext({ chart_type: "calendar", series: [{ entity: "sensor.a" }] }, [
        computed([
          [at, 2],
          [at + HOUR, 3],
        ]),
      ]),
    );
    expect(seriesOf(option)[0]?.data).toEqual([["2026-12-04", 5]]);
    expect((option.calendar as Json).range).toEqual([dateKey(START), dateKey(NOW - 1)]);
  });

  it("joins runs of the same state in a timeline", () => {
    const context = buildContext(
      { chart_type: "timeline", series: [{ entity: "light.a" }] },
      [
        computed([], {
          states: [
            { t: START - HOUR, s: "on" },
            { t: START + HOUR, s: "on" },
            { t: START + 2 * HOUR, s: "off" },
          ],
        }),
      ],
    );
    expect(segments(context).map((item) => [item.state, ...item.value])).toEqual([
      ["on", 0, START, START + 2 * HOUR],
      ["off", 0, START + 2 * HOUR, NOW],
    ]);
  });
});

describe("correlations", () => {
  const outdoor = computed([
    [START, 0],
    [START + HOUR, 5],
    [START + 2 * HOUR, 10],
  ]);
  const heating = computed([
    [START, 3000],
    [START + HOUR, 2000],
    [START + 2 * HOUR, 1000],
  ]);

  it("plots each series against the first, with a trend line", () => {
    const option = buildOption(
      buildContext(
        {
          chart_type: "xy",
          series: [
            { entity: "sensor.outdoor", unit: "°C" },
            { entity: "sensor.heating", unit: "W" },
          ],
        },
        [outdoor, heating],
      ),
    );
    expect(ids(option)).toEqual(["s1", "s1-trend"]);
    const [points, trend] = seriesOf(option);
    expect(points).toMatchObject({ type: "scatter" });
    expect(points?.data).toEqual([
      [0, 3000, START],
      [5, 2000, START + HOUR],
      [10, 1000, START + 2 * HOUR],
    ]);
    expect(trend?.data).toEqual([
      [0, 3000],
      [10, 1000],
    ]);
    expect(option.xAxis).toMatchObject({ type: "value", name: "sensor.outdoor (°C)" });
    const tooltip = (option.tooltip as Json).formatter as (params: Json) => string;
    expect(tooltip({ seriesId: "s1-trend" })).toContain("-200 W/°C");
    expect(tooltip({ seriesId: "s1", value: [5, 2000, START + HOUR] })).toContain(
      "2,000 W",
    );
  });

  it("leaves the trend line out when asked", () => {
    const option = buildOption(
      buildContext(
        {
          chart_type: "xy",
          series: [{ entity: "sensor.outdoor" }, { entity: "sensor.heating" }],
          all_series_config: { trendline: false },
        },
        [outdoor, heating],
      ),
    );
    expect(ids(option)).toEqual(["s1"]);
  });
});

describe("distributions", () => {
  const temperature = computed([
    [START, 20],
    [START + 12 * HOUR, 22],
  ]);

  it("chooses round bins that cover the values", () => {
    expect(binsFor([20, 22])).toEqual({ start: 20, size: 0.2, count: 11 });
    expect(binsFor([20.3, 21.9], 1)).toEqual({ start: 20, size: 1, count: 2 });
    expect(binsFor([5, 5])).toEqual({ start: 5, size: 1, count: 1 });
    expect(binsFor([])).toBeUndefined();
  });

  it("shows the share of time in each bin", () => {
    const option = buildOption(
      buildContext(
        {
          chart_type: "histogram",
          bin_size: 1,
          series: [{ entity: "sensor.t", unit: "°C" }],
        },
        [temperature],
      ),
    );
    expect((option.xAxis as Json).data).toEqual(["20", "21", "22"]);
    const [bars] = seriesOf(option);
    expect(bars?.data).toEqual([
      { value: 0.5, ms: 12 * HOUR },
      { value: 0, ms: 0 },
      { value: 0.5, ms: 12 * HOUR },
    ]);
    const tooltip = (option.tooltip as Json).formatter as (params: Json[]) => string;
    const first = (bars?.data as Json[])[0];
    const text = tooltip([{ dataIndex: 0, seriesIndex: 0, data: first }]);
    expect(text).toContain("20 – 21 °C");
    expect(text).toContain("50% · 12h");
  });

  const co2 = {
    entity: "sensor.co2",
    unit: "ppm",
    color_threshold: [
      { value: 0, color: "green", name: "Good" },
      { value: 800, color: "orange" },
      { value: 1100, color: "red", name: "Bad" },
    ],
  };

  it("names the ranges between thresholds", () => {
    const context = buildContext({ chart_type: "time_in_range", series: [co2] }, []);
    const series = context.config.series[0];
    expect(series && bandsOf(context, series).map((band) => band.label)).toEqual([
      "Good",
      "800–1,100 ppm",
      "Bad",
    ]);
  });

  it("stacks the time in each range", () => {
    const option = buildOption(
      buildContext({ chart_type: "time_in_range", series: [co2] }, [
        computed([
          [START, 500],
          [START + 12 * HOUR, 900],
          [START + 18 * HOUR, 1200],
        ]),
      ]),
    );
    expect(
      seriesOf(option).map((item) => [item.name, (item.data as Json[])[0]?.value]),
    ).toEqual([
      ["Good", 0.5],
      ["800–1,100 ppm", 0.25],
      ["Bad", 0.25],
    ]);
    expect((option.yAxis as Json).data).toEqual(["sensor.co2"]);
  });

  it("labels every range with time in it, sized for the chart to fit", () => {
    const option = buildOption(
      buildContext({ chart_type: "time_in_range", series: [co2] }, [
        computed([
          [START, 500],
          [START + 18 * HOUR, 1200],
        ]),
      ]),
    );
    const items = seriesOf(option);
    expect(items.map((item) => (item.label as Json).show)).toEqual([true, false, true]);
    expect(items.map((item) => (item.fitLabel as Json | undefined)?.span)).toEqual([
      0.75,
      undefined,
      0.25,
    ]);
    expect((items[0]?.fitLabel as Json).width).toBeGreaterThan(10);
  });

  it("asks for thresholds to show time in range", () => {
    expect(() =>
      buildOption(
        buildContext(
          { chart_type: "time_in_range", series: [{ entity: "sensor.a" }] },
          [temperature],
        ),
      ),
    ).toThrow(/color_threshold/);
  });
});

describe("hierarchies", () => {
  const rooms = [
    { entity: "sensor.house", name: "House", unit: "W" },
    { entity: "sensor.kitchen", name: "Kitchen", unit: "W", source: "Ground floor" },
    { entity: "sensor.living", name: "Living", unit: "W", source: "Ground floor" },
    {
      entity: "sensor.office",
      name: "Office",
      unit: "W",
      source: "House",
      color: "red",
    },
  ];
  const values = [3000, 800, 400, 600].map((value) => computed([[NOW, value]]));

  it("nests series under their source, with what is left as other", () => {
    const tree = hierarchy(
      buildContext(
        {
          chart_type: "treemap",
          series: [
            ...rooms,
            {
              entity: "sensor.floor",
              name: "Ground floor",
              unit: "W",
              source: "House",
            },
          ],
        },
        [...values, computed([])],
      ),
    );
    const shape = (node: {
      name: string;
      value: number;
      children: unknown[];
    }): unknown =>
      node.children.length
        ? [node.name, node.value, node.children.map((child) => shape(child as never))]
        : [node.name, node.value];
    expect(tree.map(shape)).toEqual([
      [
        "House",
        3000,
        [
          ["Office", 600],
          [
            "Ground floor",
            1200,
            [
              ["Kitchen", 800],
              ["Living", 400],
            ],
          ],
          ["Other", 1200],
        ],
      ],
    ]);
    expect(tree[0]?.children[0]?.color).toBe("#EF4444");
  });

  it("nests groups without entities by a list of sources", () => {
    const tree = hierarchy(
      buildContext(
        {
          chart_type: "treemap",
          series: [
            { entity: "sensor.house", name: "House" },
            {
              entity: "sensor.kitchen",
              name: "Kitchen",
              source: ["House", "Ground floor"],
            },
          ],
        },
        [computed([[NOW, 1000]]), computed([[NOW, 400]])],
      ),
    );
    expect(tree[0]?.children.map((node) => [node.name, node.value])).toEqual([
      ["Ground floor", 400],
      ["Other", 600],
    ]);
    expect(tree[0]?.children[0]?.children.map((node) => node.name)).toEqual([
      "Kitchen",
    ]);
  });

  it("keeps apart groups of the same name in different places", () => {
    const tree = hierarchy(
      buildContext(
        {
          chart_type: "sunburst",
          series: [
            { entity: "sensor.a", name: "Lamp", source: ["Ground floor", "Bathroom"] },
            { entity: "sensor.b", name: "Lamp", source: ["First floor", "Bathroom"] },
            { entity: "sensor.c", name: "Fan", source: ["First floor", "Bathroom"] },
          ],
        },
        [computed([[NOW, 10]]), computed([[NOW, 20]]), computed([[NOW, 5]])],
      ),
    );
    const shape = (node: {
      name: string;
      value: number;
      children: unknown[];
    }): unknown =>
      node.children.length
        ? [node.name, node.value, node.children.map((child) => shape(child as never))]
        : [node.name, node.value];
    expect(tree.map(shape)).toEqual([
      ["Ground floor", 10, [["Bathroom", 10, [["Lamp", 10]]]]],
      [
        "First floor",
        25,
        [
          [
            "Bathroom",
            25,
            [
              ["Lamp", 20],
              ["Fan", 5],
            ],
          ],
        ],
      ],
    ]);
  });

  it("breaks cycles of sources", () => {
    const tree = hierarchy(
      buildContext(
        {
          chart_type: "sunburst",
          series: [
            { entity: "sensor.a", name: "A", source: "B" },
            { entity: "sensor.b", name: "B", source: "A" },
          ],
        },
        [computed([[NOW, 1]]), computed([[NOW, 2]])],
      ),
    );
    expect(tree.map((node) => [node.name, node.value])).toEqual([["A", 2]]);
    expect(tree[0]?.children.map((node) => node.name)).toEqual(["B"]);
  });

  it("gives each value of a treemap its width, to show it whole or not at all", () => {
    interface Label {
      formatter: (params: { name: string; value: number }) => string;
      rich: { value: { width: number } };
    }
    interface Tile {
      name: string;
      label: Label;
      upperLabel: Label;
      children?: Tile[];
    }
    const ground = { entity: "sensor.floor", name: "Ground floor", source: "House" };
    const option = buildOption(
      buildContext(
        { chart_type: "treemap", series: [...rooms, { ...ground, unit: "W" }] },
        [...values, computed([])],
      ),
    );
    const [treemap] = option.series as (Omit<Tile, "name"> & { data: Tile[] })[];
    const tile = (name: string) => treemap?.data.find((item) => item.name === name);
    const office = tile("Office");
    const floor = tile("Ground floor");
    expect(office?.label.rich.value.width).toBeGreaterThan(0);
    expect(floor?.upperLabel.rich.value.width).toBeGreaterThan(
      office?.upperLabel.rich.value.width ?? Infinity,
    );
    expect(floor?.children?.[0]?.label.rich.value.width).toBeGreaterThan(0);
    expect(treemap?.label.formatter({ name: "Office", value: 600 })).toBe(
      "{name|Office}\n{value|600 W}",
    );
    expect(treemap?.upperLabel.formatter({ name: "Ground floor", value: 1200 })).toBe(
      "{name|Ground floor}{value|  1,200 W}",
    );
  });

  it("puts the total in the middle of a sunburst", () => {
    const option = buildOption(
      buildContext({ chart_type: "sunburst", series: rooms }, values),
    );
    expect(option.title).toMatchObject({ text: "4,200 W" });
    expect(seriesOf(option)[0]).toMatchObject({ type: "sunburst", nodeClick: false });
  });
});

describe("buildOption", () => {
  it.each(CHART_TYPES)("builds %s with no series yet", (chart_type) => {
    expect(() =>
      buildOption(buildContext({ chart_type, series: [] }, [])),
    ).not.toThrow();
  });
});
