import { beforeEach, describe, expect, it, vi } from "vitest";

interface Fake {
  handlers: Map<string, (event: unknown) => void>;
  dispatchAction: ReturnType<typeof vi.fn>;
  convertToPixel: ReturnType<typeof vi.fn>;
  containPixel: (finder: unknown, point: number[]) => boolean;
  setOption: ReturnType<typeof vi.fn>;
  resize: ReturnType<typeof vi.fn>;
  pixel: [number, number] | undefined;
  size: [number, number];
  getHeight: () => number;
  getWidth: () => number;
  getOption: () => Record<string, unknown>;
  getModel: () => { getSeriesByType: () => unknown[] };
  zoom: { startValue?: number; endValue?: number };
  mouse: Map<string, (event: { offsetX: number; offsetY: number }) => void>;
  setCursorStyle: ReturnType<typeof vi.fn>;
}

const fakes = vi.hoisted(() => [] as Fake[]);

vi.mock("echarts/core", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  use: () => undefined,
  init: () => {
    const fake: Fake = {
      handlers: new Map(),
      dispatchAction: vi.fn(),
      convertToPixel: vi.fn((_finder: unknown, value: number | number[]) =>
        Array.isArray(value) ? fake.pixel : value / 1000,
      ),
      containPixel: (_finder: unknown, [x = 0, y = 0]: number[]) =>
        x >= 0 && x <= 400 && y >= 0 && y <= 200,
      setOption: vi.fn(),
      resize: vi.fn(),
      pixel: undefined,
      size: [400, 200],
      getHeight: () => fake.size[1],
      getWidth: () => fake.size[0],
      getOption: () => ({ dataZoom: [fake.zoom] }),
      getModel: () => ({ getSeriesByType: () => [] }),
      zoom: {},
      mouse: new Map(),
      setCursorStyle: vi.fn(),
    };
    fakes.push(fake);
    return {
      ...fake,
      on: (event: string, handler: (event: unknown) => void) => {
        fake.handlers.set(event, handler);
      },
      getZr: () => ({
        on: (
          event: string,
          handler: (event: { offsetX: number; offsetY: number }) => void,
        ) => {
          fake.mouse.set(event, handler);
        },
        setCursorStyle: fake.setCursorStyle,
      }),
      dispose: vi.fn(),
    };
  },
}));

const openCurtain = vi.fn();
const drawCurtain = vi.fn<typeof import("../src/curtain").drawCurtain>(
  () => openCurtain,
);
vi.mock("../src/curtain", () => ({ drawCurtain }));

const { createChart } = await import("../src/echarts");

const timeOption = { xAxis: { type: "time" }, dataZoom: [{ type: "inside" }] };

const charts = (count: number, group = "home") =>
  Array.from({ length: count }, () => {
    const chart = createChart(document.createElement("div"), "canvas");
    chart.setOption(timeOption);
    chart.setGroup(group);
    return chart;
  });

describe("groups of charts", () => {
  beforeEach(() => {
    fakes.length = 0;
  });

  it("moves the cursor of the others to the same time", () => {
    charts(3);
    const [first, second, third] = fakes;
    first?.handlers.get("updateAxisPointer")?.({
      axesInfo: [{ axisDim: "x", value: 120_000 }],
    });
    for (const other of [second, third]) {
      expect(other?.dispatchAction).toHaveBeenCalledWith({
        type: "updateAxisPointer",
        currTrigger: "mousemove",
        x: 120,
        y: 100,
      });
    }
    expect(first?.dispatchAction).not.toHaveBeenCalled();
    first?.handlers.get("updateAxisPointer")?.({ axesInfo: [] });
    expect(second?.dispatchAction).toHaveBeenCalledWith({ type: "hideTip" });
  });

  it("zooms the others to the same window", () => {
    charts(2);
    const [first, second] = fakes;
    if (first) first.zoom = { startValue: 10, endValue: 20 };
    first?.handlers.get("dataZoom")?.({});
    expect(second?.dispatchAction).toHaveBeenCalledWith({
      type: "dataZoom",
      startValue: 10,
      endValue: 20,
    });
  });

  it("leaves out charts of other groups, without time or that left", () => {
    const [, other] = charts(2);
    charts(1, "garden");
    const gauge = createChart(document.createElement("div"), "canvas");
    gauge.setOption({ series: [] });
    gauge.setGroup("home");
    other?.dispose();
    const [first, second, garden, dial] = fakes;
    first?.handlers.get("updateAxisPointer")?.({
      axesInfo: [{ axisDim: "x", value: 1000 }],
    });
    expect(second?.dispatchAction).not.toHaveBeenCalled();
    expect(garden?.dispatchAction).not.toHaveBeenCalled();
    expect(dial?.dispatchAction).not.toHaveBeenCalled();
  });
});

describe("the layer over the chart", () => {
  beforeEach(() => {
    fakes.length = 0;
  });

  const track = { color: () => "red", border: "white", size: 10, beat: "red" };
  const lineOption = (extra: Record<string, unknown> = {}) => ({
    ...timeOption,
    animation: true,
    animationDuration: 900,
    animationDurationUpdate: 450,
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "line", lineStyle: { color: "gray", type: [4, 4] } },
    },
    series: [
      {
        id: "s0",
        name: "Power",
        data: [
          [1000, 1],
          [2000, 2],
        ],
        track,
      },
    ],
    ...extra,
  });
  const draw = (option: Record<string, unknown> = lineOption()) => {
    const host = document.createElement("div");
    const chart = createChart(host, "canvas");
    const [fake] = fakes;
    if (!fake) throw new Error("no chart");
    fake.pixel = [100, 50];
    chart.setOption(option);
    const point = (value?: number) => {
      fake.handlers.get("updateAxisPointer")?.({
        axesInfo: value === undefined ? [] : [{ axisDim: "x", value }],
      });
    };
    const count = (name: string) => host.querySelectorAll(name).length;
    const cursor = () => host.querySelector<HTMLElement>(".cursor");
    return { chart, fake, host, point, count, cursor };
  };

  it("draws the pointer line and the dots instead of the chart", () => {
    const { fake, point, count, cursor } = draw();
    expect(fake.setOption.mock.calls[0]?.[0]).toMatchObject({
      axisPointer: { triggerEmphasis: false },
      tooltip: { trigger: "axis", axisPointer: { type: "none" } },
    });
    expect(cursor()?.hidden).toBe(true);
    point(2000);
    expect(cursor()?.hidden).toBe(false);
    expect(cursor()?.style.height).toBe("200px");
    expect(count(".spot")).toBe(1);
    point(1500);
    expect(count(".spot")).toBe(0);
    point();
    expect(cursor()?.hidden).toBe(true);
  });

  it("leaves another kind of pointer to the chart", () => {
    const { fake, point, count, cursor } = draw(
      lineOption({ tooltip: { axisPointer: { type: "cross" } } }),
    );
    expect(fake.setOption.mock.calls[0]?.[0]).toMatchObject({
      tooltip: { axisPointer: { type: "cross" } },
    });
    point(2000);
    expect(cursor()?.hidden).toBe(true);
    expect(count(".spot")).toBe(1);
  });

  it("lets a chart of columns highlight what is under the pointer", () => {
    const { fake } = draw(
      lineOption({ series: [{ id: "s0", type: "bar", data: [] }] }),
    );
    expect(fake.setOption.mock.calls[0]?.[0]).toMatchObject({
      axisPointer: { triggerEmphasis: true },
    });
  });

  it("pulses at the latest point until the series is hidden in the legend", () => {
    const { fake, point, count } = draw();
    point(2000);
    expect(count(".beat")).toBe(1);
    fake.handlers.get("legendselectchanged")?.({ selected: { Power: false } });
    expect(count(".beat")).toBe(0);
    expect(count(".spot")).toBe(0);
    fake.handlers.get("legendselectchanged")?.({ selected: { Power: true } });
    expect(count(".beat")).toBe(1);
  });

  it("keeps a series hidden when the period changes, but not in a new card", () => {
    const { chart, fake } = draw();
    const legend = { show: true, selected: { Solar: false } };
    const drawn = () =>
      (fake.setOption.mock.lastCall?.[0] as { legend?: unknown } | undefined)?.legend;
    fake.handlers.get("legendselectchanged")?.({ selected: { Power: false } });
    chart.setOption(lineOption({ legend }), { notMerge: true, keepHidden: true });
    expect(drawn()).toEqual({ show: true, selected: { Solar: false, Power: false } });
    fake.handlers.get("legendselectchanged")?.({ selected: { Solar: true } });
    chart.setOption(lineOption({ legend }));
    expect(drawn()).toMatchObject({ selected: { Solar: true } });
    chart.setOption(lineOption({ legend }), { notMerge: true });
    expect(drawn()).toEqual(legend);
  });

  it("drops what is outside the plot", () => {
    const { chart, fake, count } = draw();
    fake.pixel = [500, 50];
    chart.resize();
    expect(count(".beat")).toBe(0);
  });

  it("moves the pulse together with the line", () => {
    const { chart, host } = draw();
    const glide = () =>
      host.querySelector<HTMLElement>(".live")?.style.getPropertyValue("--glide");
    expect(glide()).toBe("0ms");
    chart.setOption(lineOption());
    expect(glide()).toBe("450ms");
    chart.resize();
    expect(glide()).toBe("0ms");
  });

  it("takes a click on a dot for its series, and any other for what is there", () => {
    const { chart, fake, point } = draw();
    const clicks: unknown[] = [];
    chart.on("click", (params) => clicks.push(params));
    chart.onMove(() => undefined);
    const click = (offsetX: number, offsetY: number) => {
      fake.handlers.get("click")?.({ seriesId: "bar", event: { offsetX, offsetY } });
      fake.mouse.get("click")?.({ offsetX, offsetY });
    };
    point(2000);
    click(103, 52);
    expect(clicks).toEqual([{ seriesId: "s0", at: [103, 52] }]);
    click(140, 52);
    expect(clicks[1]).toMatchObject({ seriesId: "bar", at: [140, 52] });
    expect(clicks).toHaveLength(2);
    fake.mouse.get("mousemove")?.({ offsetX: 140, offsetY: 52 });
    expect(fake.setCursorStyle).not.toHaveBeenCalled();
    fake.mouse.get("mousemove")?.({ offsetX: 103, offsetY: 52 });
    expect(fake.setCursorStyle).toHaveBeenCalledWith("pointer");
  });
});

describe("the entrance of lines", () => {
  beforeEach(() => {
    fakes.length = 0;
    drawCurtain.mockClear();
    openCurtain.mockClear();
  });

  const option = (points: number[][], extra: Record<string, unknown> = {}) => ({
    xAxis: { type: "time", min: 40_000 },
    entrance: "curtain",
    animation: true,
    animationDuration: 900,
    animationDurationUpdate: 450,
    series: [{ id: "s0", type: "line", data: points }],
    ...extra,
  });
  const point = [[50_000, 1]];
  const start = (renderer: "canvas" | "svg" = "canvas") => {
    const host = document.createElement("div");
    host.innerHTML = "<canvas></canvas><canvas></canvas>";
    const chart = createChart(host, renderer);
    const [fake] = fakes;
    if (!fake) throw new Error("no chart");
    const drawn = (index: number) =>
      fake.setOption.mock.calls[index]?.[0] as Record<string, unknown>;
    return { host, chart, drawn };
  };

  it("waits for the data, then slides the curtain off a finished chart", () => {
    const { host, chart, drawn } = start();
    chart.setOption(option([]));
    expect(drawCurtain).not.toHaveBeenCalled();
    chart.setOption(option(point));
    for (const index of [0, 1]) {
      expect(drawn(index)).toMatchObject({
        animation: true,
        animationDuration: 0,
        animationDurationUpdate: 0,
        series: [{ zlevel: 1 }],
      });
    }
    expect(drawn(1)).not.toHaveProperty("entrance");
    expect(drawCurtain).toHaveBeenCalledExactlyOnceWith(
      host.querySelectorAll("canvas")[1],
      900,
      0.1,
    );
  });

  it("keeps the marks with their line", () => {
    const { chart, drawn } = start();
    const markPoint = { data: [] };
    chart.setOption(
      option([], { series: [{ id: "s0", type: "line", data: point, markPoint }] }),
    );
    expect(drawn(0).series).toEqual([
      {
        id: "s0",
        type: "line",
        zlevel: 1,
        data: point,
        markPoint: { zlevel: 1, data: [] },
      },
    ]);
  });

  it("moves with the data after that, until the card is set up anew", () => {
    const { chart, drawn } = start();
    chart.setOption(option(point));
    chart.setOption(option(point));
    expect(drawn(1)).toMatchObject({
      animationDuration: 900,
      animationDurationUpdate: 450,
      series: [{ zlevel: 1 }],
    });
    expect(drawCurtain).toHaveBeenCalledTimes(1);
    chart.setOption(option(point), { notMerge: true });
    expect(openCurtain).toHaveBeenCalledTimes(1);
    expect(drawCurtain).toHaveBeenCalledTimes(2);
    chart.dispose();
    expect(openCurtain).toHaveBeenCalledTimes(2);
  });

  it("draws nothing more over time when new states come at once", () => {
    const { chart, drawn } = start();
    const still = option(point, { animationDurationUpdate: 0 });
    chart.setOption(still);
    chart.setOption(still);
    expect(drawn(1)).toMatchObject({
      animationDuration: 0,
      animationDurationUpdate: 0,
      series: [{ zlevel: 1 }],
    });
    expect(drawCurtain).toHaveBeenCalledExactlyOnceWith(expect.anything(), 900, 0.1);
  });

  it("leaves other charts, SVG and reduced motion as they are", () => {
    const plain = start();
    plain.chart.setOption(option(point, { entrance: undefined }));
    plain.chart.setOption(option(point, { animation: false }), { notMerge: true });
    plain.chart.setOption(option(point, { series: { type: "line" } }));
    expect(plain.drawn(0)).toMatchObject({ animation: true });
    expect(plain.drawn(0).series).toEqual([{ id: "s0", type: "line", data: point }]);
    expect(plain.drawn(1).series).toEqual([{ id: "s0", type: "line", data: point }]);
    expect(plain.drawn(2).series).toEqual({ type: "line" });
    fakes.length = 0;
    const svg = start("svg");
    svg.chart.setOption(option(point));
    expect(svg.drawn(0)).toMatchObject({ animation: true });
    expect(drawCurtain).not.toHaveBeenCalled();
  });
});

describe("pills of the extremes", () => {
  beforeEach(() => {
    fakes.length = 0;
  });

  const withPill = () => ({
    xAxis: { type: "time" },
    series: [
      {
        id: "power",
        markPoint: {
          data: [
            {
              coord: [1000, 5],
              value: 5,
              pill: { extreme: "max", width: 60, height: 20 },
              label: {
                position: "top",
                distance: 8,
                align: "center",
                verticalAlign: "bottom",
              },
            },
          ],
        },
      },
    ],
  });
  const labelOf = (option: unknown) =>
    (option as { series: { markPoint: { data: { label: { align: string } }[] } }[] })
      .series[0]?.markPoint.data[0]?.label.align;

  it("moves a pill that would leave the plot once the chart is drawn", () => {
    const chart = createChart(document.createElement("div"), "canvas");
    const [fake] = fakes;
    if (!fake) throw new Error("no chart");
    const drawn: unknown[] = [];
    fake.setOption.mockImplementation((option: unknown) => drawn.push(labelOf(option)));
    fake.pixel = [398, 100];
    chart.setOption(withPill());
    expect(drawn).toEqual(["center", "right"]);
  });

  it("places the pills of the next option on the drawn chart before drawing it", () => {
    const chart = createChart(document.createElement("div"), "canvas");
    const [fake] = fakes;
    if (!fake) throw new Error("no chart");
    fake.pixel = [398, 100];
    chart.setOption(withPill());
    fake.setOption.mockClear();
    chart.setOption(withPill());
    expect(fake.setOption).toHaveBeenCalledTimes(1);
    expect(labelOf(fake.setOption.mock.calls[0]?.[0])).toBe("right");
  });

  it("places the pills again when the card changes size", () => {
    const chart = createChart(document.createElement("div"), "canvas");
    const [fake] = fakes;
    if (!fake) throw new Error("no chart");
    fake.pixel = [200, 100];
    chart.setOption(withPill());
    expect(fake.setOption).toHaveBeenCalledTimes(1);
    fake.pixel = [2, 100];
    chart.resize();
    expect(fake.resize).toHaveBeenCalled();
    expect(labelOf(fake.setOption.mock.calls[1]?.[0])).toBe("left");
  });
});

describe("labels inside bars", () => {
  beforeEach(() => {
    fakes.length = 0;
  });

  const share = () => ({
    xAxis: { type: "value" },
    series: [{ id: "good", label: { show: true }, fitLabel: { span: 0.1, width: 40 } }],
  });
  const shownOf = (option: unknown) =>
    (option as { series: { label: { show: boolean } }[] }).series[0]?.label.show;

  it("hides a label that does not fit and shows it when the card grows", () => {
    const chart = createChart(document.createElement("div"), "canvas");
    const [fake] = fakes;
    if (!fake) throw new Error("no chart");
    const drawn: unknown[] = [];
    fake.setOption.mockImplementation((option: unknown) => drawn.push(shownOf(option)));
    fake.convertToPixel.mockImplementation(
      (_finder: unknown, value: number) => value * 300,
    );
    chart.setOption(share());
    fake.convertToPixel.mockImplementation(
      (_finder: unknown, value: number) => value * 600,
    );
    chart.resize();
    expect(drawn).toEqual([true, false, true]);
  });
});

describe("names on the rings of a sunburst", () => {
  beforeEach(() => {
    fakes.length = 0;
  });

  it("are fitted again only when the card changes size", () => {
    const chart = createChart(document.createElement("div"), "canvas");
    const [fake] = fakes;
    if (!fake) throw new Error("no chart");
    const drawn: (boolean | undefined)[] = [];
    fake.setOption.mockImplementation((option: unknown) => {
      const { series } = option as {
        series: { data: { label: { show?: boolean } }[] }[];
      };
      drawn.push(series[0]?.data[1]?.label.show);
    });
    fake.size = [100, 100];
    chart.setOption({
      series: [
        {
          id: "sunburst",
          type: "sunburst",
          radius: ["24%", "94%"],
          label: { rotate: "radial", fontSize: 11 },
          data: [
            { name: "House", value: 95, children: [{ name: "Kitchen", value: 95 }] },
            { name: "Workshop", value: 5 },
          ],
        },
      ],
    });
    chart.resize();
    expect(drawn).toEqual([false]);
    fake.resize.mockImplementation(() => {
      fake.size = [600, 600];
    });
    chart.resize();
    expect(drawn).toEqual([false, undefined]);
  });
});

describe("labels of reference lines", () => {
  beforeEach(() => {
    fakes.length = 0;
  });

  it("go below a line that has no room above it", () => {
    const chart = createChart(document.createElement("div"), "canvas");
    const [fake] = fakes;
    if (!fake) throw new Error("no chart");
    const drawn: unknown[] = [];
    fake.setOption.mockImplementation((option: unknown) => {
      const { series } = option as {
        series: { markLine: { label: { position: string } } }[];
      };
      drawn.push(series[0]?.markLine.label.position);
    });
    fake.convertToPixel.mockImplementation(() => 4);
    chart.setOption({
      series: [
        {
          id: "mark-line-0",
          fitLine: { value: 3, width: 60 },
          markLine: { label: { position: "insideEndTop" } },
        },
      ],
    });
    expect(fake.convertToPixel).toHaveBeenCalledWith({ yAxisIndex: 0 }, 3);
    fake.convertToPixel.mockImplementation(() => 40);
    chart.resize();
    expect(drawn).toEqual(["insideEndTop", "insideEndBottom", "insideEndTop"]);
  });
});
