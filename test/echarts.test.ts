import { beforeEach, describe, expect, it, vi } from "vitest";

interface Fake {
  handlers: Map<string, (event: unknown) => void>;
  dispatchAction: ReturnType<typeof vi.fn>;
  convertToPixel: ReturnType<typeof vi.fn>;
  getHeight: () => number;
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
      convertToPixel: vi.fn((_finder: unknown, value: number) => value / 1000),
      getHeight: () => 200,
      getOption: () => ({ dataZoom: [fake.zoom] }),
      zoom: {},
    };
    fakes.push(fake);
    return {
      ...fake,
      on: (event: string, handler: (event: unknown) => void) => {
        fake.handlers.set(event, handler);
      },
      setOption: vi.fn(),
      resize: vi.fn(),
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
