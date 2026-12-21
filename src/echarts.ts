import {
  BarChart,
  CustomChart,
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
import { createArcs } from "./arcs";
import { drawCurtain } from "./curtain";
import { fitLabels, fitLineLabels } from "./labels";
import { createLayer, strokeOf, type Mark } from "./layer";
import { fitPills, type PillGeometry } from "./pills";
import { fitRings } from "./rings";
import { beatsOf, spotsAt, tracksOf, type Spot, type Tracked } from "./tracks";

use([
  BarChart,
  CustomChart,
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
    settings?: { notMerge?: boolean; replaceMerge?: string[]; keepHidden?: boolean },
  ): void;
  resize(): void;
  dispose(): void;
  setGroup(group: string | undefined): void;
  on(event: "click" | "mousedown", handler: (params: ChartClick) => void): void;
  onMove(handler: (at: [number, number]) => void): void;
  select(shown: Record<string, boolean>): void;
  onSelect(handler: (shown: Record<string, boolean>) => void): void;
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

interface Position {
  offsetX: number;
  offsetY: number;
}

interface ZoomWindow {
  startValue?: number;
  endValue?: number;
}

interface Motion {
  animation?: boolean;
  animationDuration?: number;
  animationDurationUpdate?: number;
}

const SELECTIONS = [
  "legendselectchanged",
  "legendselectall",
  "legendinverseselect",
] as const;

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

interface Pointer {
  type?: unknown;
  lineStyle?: Record<string, unknown>;
}

const hasData = (series: unknown): boolean =>
  Array.isArray(series) &&
  (series as { data?: unknown }[]).some(
    ({ data }) => Array.isArray(data) && data.length > 0,
  );

const withHidden = (option: Option, selected: Record<string, boolean>): Option => {
  const legend = option.legend as { selected?: object } | undefined;
  if (!legend || Array.isArray(legend)) return option;
  return {
    ...option,
    legend: { ...legend, selected: { ...legend.selected, ...selected } },
  };
};

const UPPER = { zlevel: 1 };
const AT_ONCE = { animationDuration: 0, animationDurationUpdate: 0 };
const MARKS = ["markPoint", "markLine", "markArea"] as const;
const EDGE_STEPS = 12;
const REACH = 8;

const edgeOf = (inside: number, outside: number, fits: (at: number) => boolean) => {
  let near = inside;
  let far = outside;
  for (let step = 0; step < EDGE_STEPS; step += 1) {
    const middle = (near + far) / 2;
    if (fits(middle)) near = middle;
    else far = middle;
  }
  return Math.round(near);
};

export const createChart = (
  element: HTMLElement,
  renderer: "canvas" | "svg",
): Chart => {
  const chart = init(element, undefined, { renderer });
  const layer = createLayer(element);
  const arcs = createArcs(chart);
  let tracks: Tracked[] = [];
  let stroke: ReturnType<typeof strokeOf> | undefined;
  let selected: Record<string, boolean> = {};
  let onSelected: (shown: Record<string, boolean>) => void = () => undefined;
  let hovered: number | undefined;
  let spots: (Mark & { id: string })[] = [];
  let plot: { top: number; height: number } | undefined;
  const member: Member = { chart, time: false, zoom: false };
  let group: string | undefined;

  chart.on("updateAxisPointer", (event: unknown) => {
    if (!member.time) return;
    const at = (event as PointerEvent).axesInfo?.find(
      (info) => info.axisDim === "x",
    )?.value;
    hovered = at;
    hover();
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

  for (const event of SELECTIONS) {
    chart.on(event, (params: unknown) => {
      selected = (params as { selected?: Record<string, boolean> }).selected ?? {};
      onSelected(selected);
      settle();
    });
  }

  chart.on("dataZoom", () => {
    settle();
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
  const hidden = (name: string | undefined) =>
    name !== undefined && selected[name] === false;
  const marksOf = (marks: readonly Spot[]) =>
    marks.flatMap(({ id, at, height, color, border, size }): typeof spots => {
      const pixel = geometry.toPixel(id, [at, height]);
      if (!pixel) return [];
      const [x, y] = pixel;
      const near = [-1, 1].some((right) =>
        [-1, 1].some((down) => geometry.inside(x + right, y + down)),
      );
      return near ? [{ id, x, y, color, border, size }] : [];
    });
  const rows = () => {
    const middle = chart.getHeight() / 2;
    const fits = (y: number) => geometry.inside(chart.getWidth() / 2, y);
    if (!fits(middle)) return { top: 0, height: chart.getHeight() };
    const top = edgeOf(middle, 0, fits);
    return { top, height: edgeOf(middle, chart.getHeight(), fits) - top };
  };
  const hover = () => {
    const x = hovered === undefined ? undefined : axisPixel(hovered);
    if (hovered === undefined || x === undefined) {
      spots = [];
      layer.cursor(undefined, spots);
      return;
    }
    plot ??= rows();
    spots = marksOf(spotsAt(tracks, hovered, hidden));
    layer.cursor(stroke ? { x, ...plot, ...stroke } : undefined, spots);
  };
  const spotUnder = ([x, y]: [number, number]) =>
    spots.findLast((spot) => Math.hypot(spot.x - x, spot.y - y) <= REACH);
  const settle = (glideMs = 0, enterMs = 0) => {
    plot = undefined;
    layer.beats(marksOf(beatsOf(tracks, hidden)), glideMs, enterMs);
    if (hovered !== undefined) hover();
  };
  const lighten = (option: Option): Option => {
    tracks = tracksOf(option);
    stroke = undefined;
    const tooltip = option.tooltip as { axisPointer?: Pointer } | undefined;
    if (!member.time || Array.isArray(tooltip)) return option;
    const pointer = tooltip?.axisPointer;
    const own = pointer?.type === "line";
    if (own) stroke = strokeOf(pointer.lineStyle);
    return {
      ...option,
      axisPointer: {
        triggerEmphasis: tracks.length === 0,
        ...(option.axisPointer as object | undefined),
      },
      ...(own
        ? { tooltip: { ...tooltip, axisPointer: { ...pointer, type: "none" } } }
        : {}),
    };
  };
  let painted: Option | undefined;
  let entered = false;
  let bent = false;
  let openCurtain: (() => void) | undefined;

  const onUpperLayer = (option: Option): Option => ({
    ...option,
    ...(entered && (option as Motion).animationDurationUpdate !== 0 ? {} : AT_ONCE),
    series: (option.series as Record<string, unknown>[]).map((item) => ({
      ...UPPER,
      ...item,
      ...Object.fromEntries(
        MARKS.filter((mark) => item[mark]).map((mark) => [
          mark,
          { ...UPPER, ...(item[mark] as object) },
        ]),
      ),
    })),
  });
  const enter = (option: Option, duration: number) => {
    const upper = element.querySelectorAll("canvas")[1];
    if (!upper) return;
    const left = axisPixel(Number(firstOf(option.xAxis)?.min)) ?? 0;
    openCurtain = drawCurtain(upper, duration, left / chart.getWidth());
  };

  const ringed = (option: Option) =>
    fitRings(option, chart.getWidth(), chart.getHeight());
  const refitRings = () => {
    if (!painted) return;
    const fitted = ringed(painted);
    if (fitted === painted) return;
    const [rings] = fitted.series as { id?: string; data?: unknown }[];
    chart.setOption({
      title: fitted.title,
      series: [{ id: rings?.id, data: rings?.data }],
    });
    arcs.draw();
  };
  const refit = () => {
    if (!painted) return;
    const series = fit(painted);
    if (series.length) chart.setOption({ series });
  };

  return {
    setOption: (next, { keepHidden, ...settings } = {}) => {
      const option =
        keepHidden || !settings.notMerge ? withHidden(next, selected) : next;
      member.time = firstOf(option.xAxis)?.type === "time";
      member.zoom = Array.isArray(option.dataZoom) && option.dataZoom.length > 0;
      if (painted) fit(option);
      if (settings.notMerge) {
        const legend = option.legend as
          { selected?: Record<string, boolean> } | undefined;
        selected = legend?.selected ?? {};
        onSelected(selected);
        entered = false;
      }
      const {
        animation,
        animationDuration = 0,
        animationDurationUpdate,
      } = option as Motion;
      const fitted = ringed(option);
      const { entrance, ...given } = lighten(fitted);
      const curtain =
        entrance === "curtain" &&
        animation &&
        renderer === "canvas" &&
        Array.isArray(option.series);
      const entering = !entered && hasData(option.series);
      if (entering) openCurtain?.();
      chart.setOption(curtain ? onUpperLayer(given) : given, settings);
      if (fitted !== option || bent) arcs.draw();
      bent = fitted !== option;
      painted = option;
      refit();
      if (entering && curtain) enter(option, animationDuration);
      settle(
        animation && !entering ? animationDurationUpdate : 0,
        animation && entering ? animationDuration : 0,
      );
      entered ||= entering;
    },
    resize: () => {
      const size = [chart.getWidth(), chart.getHeight()].join();
      chart.resize();
      if ([chart.getWidth(), chart.getHeight()].join() !== size) refitRings();
      refit();
      settle();
    },
    dispose: () => {
      leave();
      openCurtain?.();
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
        const at: [number, number] = [raw.event?.offsetX ?? 0, raw.event?.offsetY ?? 0];
        if (spotUnder(at)) return;
        handler({
          seriesId: raw.seriesId,
          dataIndex: raw.dataIndex,
          data: raw.data,
          at,
        });
      });
      chart.getZr().on(event, ({ offsetX, offsetY }: Position) => {
        const at: [number, number] = [offsetX, offsetY];
        const spot = spotUnder(at);
        if (spot) handler({ seriesId: spot.id, at });
      });
    },
    select: (shown) => {
      const legend = (painted as { legend?: unknown } | undefined)?.legend;
      if (!legend || Array.isArray(legend)) return;
      selected = { ...selected, ...shown };
      chart.setOption({ legend: { selected } });
      onSelected(selected);
      settle();
    },
    onSelect: (handler) => {
      onSelected = handler;
    },
    onMove: (handler) => {
      chart.getZr().on("mousemove", ({ offsetX, offsetY }: Position) => {
        const at: [number, number] = [offsetX, offsetY];
        if (spotUnder(at)) chart.getZr().setCursorStyle("pointer");
        handler(at);
      });
    },
  };
};
