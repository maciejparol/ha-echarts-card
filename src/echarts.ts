import {
  BarChart,
  CustomChart,
  EffectScatterChart,
  GaugeChart,
  HeatmapChart,
  LineChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  SunburstChart,
  TreemapChart,
} from "echarts/charts";
import {
  AriaComponent,
  CalendarComponent,
  DataZoomInsideComponent,
  DataZoomSliderComponent,
  GridComponent,
  LegendScrollComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  PolarComponent,
  TitleComponent,
  ToolboxComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
  VisualMapPiecewiseComponent,
} from "echarts/components";
import { init, use, type EChartsCoreOption } from "echarts/core";
import { CanvasRenderer, SVGRenderer } from "echarts/renderers";
import { fitLabels, fitLineLabels } from "./labels";
import { fitPills, type PillGeometry } from "./pills";

use([
  BarChart,
  CustomChart,
  EffectScatterChart,
  GaugeChart,
  HeatmapChart,
  LineChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  SunburstChart,
  TreemapChart,
  AriaComponent,
  CalendarComponent,
  DataZoomInsideComponent,
  DataZoomSliderComponent,
  GridComponent,
  LegendScrollComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  PolarComponent,
  TitleComponent,
  ToolboxComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
  VisualMapPiecewiseComponent,
  CanvasRenderer,
  SVGRenderer,
]);

export type Option = EChartsCoreOption;

export interface ChartClick {
  seriesId?: string;
  dataIndex?: number;
  data?: unknown;
  at: [number, number];
}

export interface Chart {
  setOption(
    option: Option,
    settings?: { notMerge?: boolean; replaceMerge?: string[] },
  ): void;
  resize(): void;
  dispose(): void;
  setGroup(group: string | undefined): void;
  on(event: "click" | "mousedown", handler: (params: ChartClick) => void): void;
  onMove(handler: (at: [number, number]) => void): void;
}

type Instance = ReturnType<typeof init>;

interface Member {
  chart: Instance;
  time: boolean;
  zoom: boolean;
}

interface PointerEvent {
  axesInfo?: { axisDim?: string; value?: number }[];
}

interface ZoomWindow {
  startValue?: number;
  endValue?: number;
}

const groups = new Map<string, Set<Member>>();
let sharing = false;

const share = (
  group: string | undefined,
  from: Member,
  action: (other: Member) => void,
): void => {
  if (!group || sharing) return;
  sharing = true;
  try {
    for (const other of groups.get(group) ?? []) {
      if (other !== from) action(other);
    }
  } finally {
    sharing = false;
  }
};

const firstOf = (value: unknown): Record<string, unknown> | undefined => {
  const first: unknown = Array.isArray(value) ? (value as unknown[])[0] : value;
  return first && typeof first === "object"
    ? (first as Record<string, unknown>)
    : undefined;
};

export const createChart = (
  element: HTMLElement,
  renderer: "canvas" | "svg",
): Chart => {
  const chart = init(element, undefined, { renderer });
  const member: Member = { chart, time: false, zoom: false };
  let group: string | undefined;

  chart.on("updateAxisPointer", (event: unknown) => {
    if (!member.time) return;
    const at = (event as PointerEvent).axesInfo?.find(
      (info) => info.axisDim === "x",
    )?.value;
    share(group, member, (other) => {
      if (!other.time) return;
      if (at === undefined) {
        other.chart.dispatchAction({ type: "updateAxisPointer", currTrigger: "leave" });
        other.chart.dispatchAction({ type: "hideTip" });
        return;
      }
      const x = other.chart.convertToPixel({ xAxisIndex: 0 }, at) as unknown;
      if (typeof x !== "number" || !Number.isFinite(x)) return;
      other.chart.dispatchAction({
        type: "updateAxisPointer",
        currTrigger: "mousemove",
        x,
        y: other.chart.getHeight() / 2,
      });
    });
  });

  chart.on("dataZoom", () => {
    if (!member.zoom) return;
    const zoom = firstOf(chart.getOption().dataZoom) as ZoomWindow | undefined;
    if (zoom?.startValue === undefined || zoom.endValue === undefined) return;
    share(group, member, (other) => {
      if (!other.zoom) return;
      other.chart.dispatchAction({
        type: "dataZoom",
        startValue: zoom.startValue,
        endValue: zoom.endValue,
      });
    });
  });

  const leave = () => {
    if (group) groups.get(group)?.delete(member);
  };

  const geometry: PillGeometry = {
    toPixel: (seriesId, coord) => {
      const pixel = chart.convertToPixel({ seriesId }, [...coord]) as unknown;
      return Array.isArray(pixel) && pixel.length === 2 && pixel.every(Number.isFinite)
        ? (pixel as [number, number])
        : undefined;
    },
    inside: (x, y) => chart.containPixel({ gridIndex: 0 }, [x, y]),
  };
  const axisPixel = (value: number) => {
    const pixel = chart.convertToPixel({ xAxisIndex: 0 }, value) as unknown;
    return typeof pixel === "number" && Number.isFinite(pixel) ? pixel : undefined;
  };
  const hasRoom = (yAxisIndex: number, value: number, above: number) => {
    const y = chart.convertToPixel({ yAxisIndex }, value) as unknown;
    return typeof y === "number" && Number.isFinite(y)
      ? chart.containPixel({ gridIndex: 0 }, [chart.getWidth() / 2, y - above])
      : undefined;
  };
  const fit = (option: Option) => [
    ...fitPills(option, geometry),
    ...fitLabels(option, axisPixel),
    ...fitLineLabels(option, { hasRoom, toPixel: axisPixel }),
  ];
  let painted: Option | undefined;

  const refit = () => {
    if (!painted) return;
    const series = fit(painted);
    if (series.length) chart.setOption({ series });
  };

  return {
    setOption: (option, settings) => {
      member.time = firstOf(option.xAxis)?.type === "time";
      member.zoom = Array.isArray(option.dataZoom) && option.dataZoom.length > 0;
      if (painted) fit(option);
      chart.setOption(option, settings);
      painted = option;
      refit();
    },
    resize: () => {
      chart.resize();
      refit();
    },
    dispose: () => {
      leave();
      chart.dispose();
    },
    setGroup: (next) => {
      if (next === group) return;
      leave();
      group = next;
      if (!next) return;
      const members = groups.get(next) ?? new Set<Member>();
      members.add(member);
      groups.set(next, members);
    },
    on: (event, handler) => {
      chart.on(event, (params: unknown) => {
        const raw = params as Omit<ChartClick, "at"> & {
          event?: { offsetX?: number; offsetY?: number };
        };
        handler({
          seriesId: raw.seriesId,
          dataIndex: raw.dataIndex,
          data: raw.data,
          at: [raw.event?.offsetX ?? 0, raw.event?.offsetY ?? 0],
        });
      });
    },
    onMove: (handler) => {
      chart.getZr().on("mousemove", (event: { offsetX: number; offsetY: number }) => {
        handler([event.offsetX, event.offsetY]);
      });
    },
  };
};
