import { beforeEach, describe, expect, it, vi } from "vitest";

interface Fake {
  handlers: Map<string, (event: unknown) => void>;
  dispatchAction: ReturnType<typeof vi.fn>;
  convertToPixel: ReturnType<typeof vi.fn>;
  containPixel: (finder: unknown, point: number[]) => boolean;
  setOption: ReturnType<typeof vi.fn>;
  resize: ReturnType<typeof vi.fn>;
  pixel: [number, number] | undefined;
  getHeight: () => number;
  getWidth: () => number;
  getOption: () => Record<string, unknown>;
  zoom: { startValue?: number; endValue?: number };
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
      getHeight: () => 200,
      getWidth: () => 400,
      getOption: () => ({ dataZoom: [fake.zoom] }),
      zoom: {},
    };
    fakes.push(fake);
    return {
      ...fake,
      on: (event: string, handler: (event: unknown) => void) => {
        fake.handlers.set(event, handler);
      },
      dispose: vi.fn(),
    };
  },
}));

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
