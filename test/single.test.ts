import { describe, expect, it } from "vitest";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import { PALETTE, alpha } from "../src/theme";
import { NOW, THEME, buildContext, computed } from "./fixtures";

type Formatter = (params: Json) => string;
const seriesOf = (option: Json) => option.series as Json[];
const tooltipOf = (option: Json) =>
  (option.tooltip as { formatter: Formatter }).formatter;
const valued = (...values: (number | null)[]) =>
  values.map((value) => computed(value === null ? [] : [[NOW, value]]));

const A = { entity: "sensor.a", name: "A", unit: "W" };
const B = { entity: "sensor.b", name: "B", unit: "W" };
const C = { entity: "sensor.c", name: "C", unit: "W" };

describe("pie", () => {
  const pie = (raw: Json, values = valued(10, 20)) =>
    buildOption(buildContext({ chart_type: "pie", series: [A, B], ...raw }, values));
  const slices = (option: Json) => seriesOf(option)[0]?.data as Json[];

  it("leaves out a series without a value, and gives a negative one no slice", () => {
    const option = pie(
      { chart_type: "donut", series: [A, B, C] },
      valued(10, null, -5),
    );
    expect(slices(option).map((slice) => [slice.name, slice.value])).toEqual([
      ["A", 10],
      ["C", 0],
    ]);
    expect(option.title).toMatchObject({ text: "10 W", subtext: "Total" });
  });

  it("totals without a unit when the units differ", () => {
    const option = pie({ chart_type: "donut", series: [A, { ...B, unit: "kW" }] });
    expect((option.title as Json).text).toBe("30");
  });

  it("shapes a pie, a donut and a rose", () => {
    const shape = (chart_type: string) => {
      const option = pie({ chart_type });
      const [series] = seriesOf(option);
      return {
        title: option.title !== undefined,
        radius: series?.radius,
        roseType: series?.roseType,
        labels: (series?.label as Json).show,
      };
    };
    expect(shape("pie")).toEqual({
      title: false,
      radius: [0, "74%"],
      roseType: undefined,
      labels: true,
    });
    expect(shape("donut")).toEqual({
      title: true,
      radius: ["58%", "80%"],
      roseType: undefined,
      labels: false,
    });
    expect(shape("rose")).toEqual({
      title: false,
      radius: ["16%", "80%"],
      roseType: "radius",
      labels: true,
    });
  });

  it("centers itself when the legend is hidden", () => {
    expect(seriesOf(pie({}))[0]?.center).toEqual(["50%", "54%"]);
    const hidden = pie({ show: { legend: false } });
    expect((hidden.legend as Json).show).toBe(false);
    expect(seriesOf(hidden)[0]?.center).toEqual(["50%", "50%"]);
  });

  it("shades each slice unless gradients are off", () => {
    expect((slices(pie({}))[0]?.itemStyle as Json).color).toMatchObject({
      type: "linear",
      colorStops: [
        { offset: 0, color: PALETTE[0] },
        { offset: 1, color: alpha(PALETTE[0] ?? "", 0.72) },
      ],
    });
    expect(slices(pie({ effects: { gradient: false } }))[0]?.itemStyle).toEqual({
      color: PALETTE[0],
    });
  });

  it("tells the value and the share of a slice", () => {
    const option = pie({});
    const tooltip = tooltipOf(option);
    const text = tooltip({ dataIndex: 1, percent: 66.67 });
    expect(text).toContain("B");
    expect(text).toContain("20 W");
    expect(text).toContain("66.7%");
    expect(tooltip({})).toBe("");
    const label = (seriesOf(option)[0]?.label as { formatter: Formatter }).formatter;
    expect(label({ name: "A", percent: 25 })).toBe("A\n25%");
  });
});

describe("gauge", () => {
  const gauge = (series: Json[], values: ReturnType<typeof valued>, raw: Json = {}) =>
    buildOption(buildContext({ chart_type: "gauge", series, ...raw }, values));

  describe("of one series", () => {
    const [dial] = seriesOf(gauge([{ ...A, max: 50 }], valued(21.5)));
    const format = (part: unknown) =>
      (part as { formatter: (value: number) => string }).formatter;

    it("shows its value and unit in the middle, and a dash for none", () => {
      expect(format(dial?.detail)(21.5)).toBe("{value|21.5}{unit|W}");
      const [empty] = seriesOf(gauge([{ ...A, min: 5 }], valued(null)));
      expect(empty?.data).toEqual([{ value: 5, name: "A" }]);
      expect(format(empty?.detail)(5)).toBe("{value|—}");
    });

    it("labels only both ends of its scale, a line below them", () => {
      const label = format(dial?.axisLabel);
      expect([0, 25, 50].map(label)).toEqual(["\n0", "", "\n50"]);
    });

    it("colors its value and its track by thresholds", () => {
      const thresholds = [
        { value: 0, color: "#00ff00" },
        { value: 20, color: "#ffa500" },
        { value: 30, color: "#ff0000" },
      ];
      const [colored] = seriesOf(
        gauge([{ ...A, max: 50, color_threshold: thresholds }], valued(25)),
      );
      const progress = colored?.progress as {
        itemStyle: { color: { colorStops: Json[] } };
      };
      expect(progress.itemStyle.color.colorStops.at(-1)?.color).toBe("#ffa500");
      const track = (colored?.axisLine as { lineStyle: { color: unknown } }).lineStyle
        .color;
      expect(track).toEqual([
        [0.4, alpha("#00ff00", 0.25)],
        [0.6, alpha("#ffa500", 0.25)],
        [1, alpha("#ff0000", 0.25)],
      ]);
    });

    it("starts its track at the threshold in force at its minimum, and ends it at its maximum", () => {
      const [dialed] = seriesOf(
        gauge(
          [
            {
              ...A,
              min: 10,
              max: 50,
              color_threshold: [
                { value: 0, color: "#00ff00" },
                { value: 5, color: "#ffa500" },
                { value: 80, color: "#ff0000" },
              ],
            },
          ],
          valued(12),
        ),
      );
      expect(
        (dialed?.axisLine as { lineStyle: { color: unknown } }).lineStyle.color,
      ).toEqual([
        [1, alpha("#ffa500", 0.25)],
        [1, alpha("#ff0000", 0.25)],
      ]);
      expect(
        (dial?.axisLine as { lineStyle: { color: unknown } }).lineStyle.color,
      ).toEqual([[1, alpha(THEME.divider, 0.55)]]);
    });

    it("glows unless told not to", () => {
      const glow = (raw: Json) =>
        (seriesOf(gauge([A], valued(10), raw))[0]?.progress as { itemStyle: Json })
          .itemStyle.shadowBlur;
      expect(glow({})).toBe(18);
      expect(glow({ effects: { glow: false } })).toBe(0);
    });
  });

  describe("of several series", () => {
    const option = gauge([A, B], valued(10, null));

    it("lists each ring with its value in the legend", () => {
      const legend = (option.legend as { formatter: (name: string) => string })
        .formatter;
      expect(legend("A")).toBe("{name|A}\n{value|10 W}");
      expect(legend("B")).toBe("{name|B}\n{value|—}");
      expect(legend("Z")).toBe("Z");
    });

    it("tells the value of the ring under the pointer", () => {
      const tooltip = tooltipOf(option);
      expect(tooltip({ seriesId: "s0" })).toContain("10 W");
      expect(tooltip({ seriesId: "s9" })).toBe("");
    });

    it("draws an empty ring for a missing value, and narrows the rings to fit", () => {
      expect(seriesOf(option)[1]?.data).toEqual([{ value: 0, name: "B" }]);
      const six = Array.from({ length: 6 }, (_, index) => ({
        entity: `sensor.${index}`,
      }));
      const radii = seriesOf(gauge(six, valued(1, 2, 3, 4, 5, 6))).map((ring) =>
        Number.parseFloat(ring.radius as string),
      );
      expect(radii[0]).toBe(92);
      expect(radii.at(-1)).toBeCloseTo(92 - 70 * (5 / 6));
    });

    it("colors each ring by its own thresholds", () => {
      const rings = gauge(
        [A, { ...B, color_threshold: [{ value: 15, color: "#ff0000" }] }],
        valued(10, 20),
      );
      expect(seriesOf(rings).map((ring) => (ring.itemStyle as Json).color)).toEqual([
        PALETTE[0],
        "#ff0000",
      ]);
    });
  });
});

describe("radar", () => {
  const radar = (series: Json[], values: ReturnType<typeof valued>, raw: Json = {}) =>
    buildOption(buildContext({ chart_type: "radar", series, ...raw }, values));

  it("draws a missing value at zero, and keeps a series' own scale", () => {
    const option = radar([A, { ...B, min: -10, max: 40 }], valued(10, null));
    expect((seriesOf(option)[0]?.data as Json[])[0]?.value).toEqual([10, 0]);
    expect((option.radar as Json).indicator).toEqual([
      { name: "A", min: 0, max: 20 },
      { name: "B", min: -10, max: 40 },
    ]);
  });

  it("tells every value in the tooltip, and next to each axis", () => {
    const option = radar([A, B], valued(10, null), { title: "Rooms" });
    const text = tooltipOf(option)({});
    expect(text).toContain("Rooms");
    expect(text).toContain("10 W");
    expect(text).toContain("—");
    const axis = (
      (option.radar as Json).axisName as { formatter: (name: string) => string }
    ).formatter;
    expect(axis("A")).toBe("{name|A}\n{value|10 W}");
    expect(axis("Z")).toBe("Z");
    const [shape] = seriesOf(option)[0]?.data as Json[];
    expect(
      (shape?.label as { formatter: Formatter }).formatter({ value: 1234.5 }),
    ).toBe("1,234.5");
  });
});

describe("sankey", () => {
  const sankey = (series: Json[], values: ReturnType<typeof valued>, raw: Json = {}) =>
    buildOption(buildContext({ chart_type: "sankey", series, ...raw }, values));
  const nodesOf = (option: Json) =>
    (seriesOf(option)[0]?.data as Json[]).map((node) => node.name);

  it("links only what flows, by its size", () => {
    const option = sankey(
      [
        { ...A, source: "Grid" },
        { ...B, source: "House" },
        { ...C, source: "House" },
      ],
      valued(10, null, -5),
    );
    const [flow] = seriesOf(option);
    expect(flow?.links).toEqual([
      { source: "Grid", target: "A", value: 10 },
      { source: "House", target: "C", value: 5 },
    ]);
    expect(nodesOf(option)).toEqual(["A", "C", "Grid", "House"]);
  });

  it("leaves out nodes that nothing flows through, and keeps the others' colors", () => {
    const series = [
      { ...A, source: "Grid" },
      { ...B, source: "Solar" },
      { ...C, source: "Grid" },
    ];
    const colorsOf = (option: Json) =>
      new Map(
        (seriesOf(option)[0]?.data as Json[]).map((node) => [
          node.name,
          (node.itemStyle as Json).color,
        ]),
      );
    const all = colorsOf(sankey(series, valued(10, 20, 5)));
    const some = colorsOf(sankey(series, valued(10, 0, 5)));
    expect([...some.keys()]).toEqual(["A", "C", "Grid"]);
    expect([...some].map(([name]) => all.get(name))).toEqual([...some.values()]);
    expect(nodesOf(sankey(series, valued(0, 0, null)))).toEqual([]);
  });

  it("leaves room for the labels of the last nodes, up to a limit", () => {
    const roomFor = (name: string, source = "Grid") =>
      seriesOf(sankey([{ ...A, name, source }], valued(10)))[0]?.right as number;
    expect(roomFor("Everything else")).toBeGreaterThan(roomFor("Car"));
    expect(roomFor("Car", "A source with a long name")).toBe(roomFor("Car"));
    const long = "Everything else in the house and the garden";
    expect(roomFor(long)).toBe(roomFor(`${long} and the garage`));
    const [flow] = seriesOf(sankey([{ ...A, source: "Grid" }], valued(10)));
    expect(flow?.label).toMatchObject({ overflow: "truncate" });
    expect(roomFor(long)).toBeGreaterThan((flow?.label as { width: number }).width);
  });

  it("turns a battery around with a series for each direction", () => {
    const series = [
      { ...A, name: "House", source: "Battery" },
      { ...B, name: "Battery", source: "House" },
    ];
    const linksOf = (option: Json) => seriesOf(option)[0]?.links;
    expect(linksOf(sankey(series, valued(2, 0)))).toEqual([
      { source: "Battery", target: "House", value: 2 },
    ]);
    expect(linksOf(sankey(series, valued(0, 2)))).toEqual([
      { source: "House", target: "Battery", value: 2 },
    ]);
  });

  it("leaves out flows smaller than min_flow", () => {
    const series = [
      { ...A, source: "Grid" },
      { ...B, source: "A" },
      { ...C, source: "A" },
    ];
    const option = sankey(series, valued(-10, 0.1, 0.09), { min_flow: 0.1 });
    expect(nodesOf(option)).toEqual(["A", "B", "Grid"]);
    expect((seriesOf(option)[0]?.links as Json[]).map((link) => link.value)).toEqual([
      10, 0.1,
    ]);
  });

  it("colors sources from the palette, after the series' own colors", () => {
    const option = sankey(
      [
        { ...A, source: "Grid" },
        { ...B, source: "Solar" },
      ],
      valued(10, 20),
    );
    const colors = (seriesOf(option)[0]?.data as Json[]).map(
      (node) => (node.itemStyle as Json).color,
    );
    expect(colors).toEqual([PALETTE[0], PALETTE[1], PALETTE[2], PALETTE[3]]);
  });

  it("tells a flow and a node in the tooltip and the labels", () => {
    const option = sankey([{ ...A, source: "Grid" }], valued(10));
    const tooltip = tooltipOf(option);
    const edge = tooltip({
      dataType: "edge",
      data: { source: "Grid", target: "A" },
      value: 10,
      color: "#123456",
    });
    expect(edge).toContain("Grid → A");
    expect(edge).toContain("10 W");
    expect(edge).toContain("#123456");
    const node = tooltip({ dataType: "node", name: "Grid", value: 10, color: {} });
    expect(node).toContain("Grid");
    expect(node).toContain(THEME.primary);
    const label = (seriesOf(option)[0]?.label as { formatter: Formatter }).formatter;
    expect(label({ name: "Grid", value: 10 })).toBe("{name|Grid}\n{value|10 W}");
  });

  it("gives numbers without a unit when the units differ", () => {
    const option = sankey(
      [
        { ...A, source: "Grid" },
        { ...B, unit: "kW", source: "Grid" },
      ],
      valued(10, 2),
    );
    const label = (seriesOf(option)[0]?.label as { formatter: Formatter }).formatter;
    expect(label({ name: "Grid", value: 1234 })).toBe("{name|Grid}\n{value|1,234}");
  });
});
