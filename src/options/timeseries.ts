import type { Box } from "../data/aggregate";
import type { Computed } from "../data/series";
import type { Condition } from "../data/forecast";
import { ICON_ROW, UNIT_ROW, weatherItem } from "./weather";
import { lengthOf } from "../duration";
import { LINE_FONT, textWidth, type FitNow } from "../labels";
import { PILL_SYMBOL, pillLabel, pillOf, type Extreme } from "../pills";
import { alpha, fade, type Theme } from "../theme";
import { bucketLength, isPast } from "../range";
import type { Track } from "../tracks";
import type { MarkLine, Point, Series, SeriesType, YAxisConfig } from "../types";
import { isEntityBound } from "../data/thresholds";
import { convert } from "../units";
import { areaItems, areaRows, lineItems, markAreas, type LinePlace } from "./marks";
import { averageId, overlayItems } from "./overlays";
import {
  LARGE,
  baseOption,
  formatSeriesValue,
  legendOption,
  lineData,
  linePieces,
  thresholdColor,
  thresholdPieces,
  tooltipRow,
  tooltipRule,
  tooltipStyle,
  tooltipTitle,
  visible,
  type BuildContext,
  type Json,
} from "./common";

const DAY = 86_400_000;
const UNROLLED: ReadonlySet<SeriesType> = new Set(["line", "area", "band"]);
const PULSE_RECENT = 10 * 60_000;
const AXIS_GAP = 52;
const TOOLBOX_ROW = 16;

interface Extent {
  min: number;
  max: number;
}
type Bound = number | ((extent: Extent) => number) | undefined;

const NUMBER = String.raw`-?\d+(?:\.\d+)?`;
const SOFT = new RegExp(String.raw`^~\s*(${NUMBER})$`);
const RELATIVE = new RegExp(String.raw`^\|\s*([+-]\s*\d+(?:\.\d+)?)\s*\|$`);

export const axisBound = (
  spec: number | string | undefined,
  kind: "min" | "max",
): Bound => {
  if (spec === undefined || spec === "auto" || isEntityBound(spec)) return undefined;
  if (typeof spec === "number") return spec;
  const text = spec.trim();
  const soft = SOFT.exec(text);
  if (soft) {
    const limit = Number(soft[1]);
    return (extent) =>
      kind === "min" ? Math.min(extent.min, limit) : Math.max(extent.max, limit);
  }
  const relative = RELATIVE.exec(text);
  if (relative) {
    const by = Number((relative[1] ?? "0").replace(/\s/g, ""));
    return (extent) => (kind === "min" ? extent.min : extent.max) + by;
  }
  const fixed = Number(text);
  if (text !== "" && Number.isFinite(fixed)) return fixed;
  throw new Error(
    `Invalid yaxis ${kind} "${spec}"; use a number, "~10", "|+2|" or an entity`,
  );
};

interface AxisPlan {
  options: Json[];
  axisOf: Map<number, number>;
  named: boolean;
}

export const planAxes = (
  context: BuildContext,
  shown: Series[],
  percent: ReadonlySet<number> = new Set(),
): AxisPlan => {
  const { config, theme, fmt } = context;
  const axisOf = new Map<number, number>();
  const defs: YAxisConfig[] = config.yaxis.map((axis) => ({ ...axis }));
  if (defs.length > 0) {
    for (const series of shown) {
      const index = series.yaxisId
        ? defs.findIndex((axis) => axis.id === series.yaxisId)
        : 0;
      if (index < 0) {
        throw new Error(
          `yaxis_id "${series.yaxisId ?? ""}" of ${series.entity} matches no yaxis`,
        );
      }
      axisOf.set(series.index, index);
      const axis = defs[index];
      if (axis) axis.unit ??= context.units[series.index];
    }
  } else {
    const units: (string | undefined)[] = [];
    for (const series of shown) {
      const unit = context.units[series.index];
      let index = units.indexOf(unit);
      if (index < 0) index = units.push(unit) - 1;
      axisOf.set(series.index, index);
    }
    defs.push(...(units.length ? units : [undefined]).map((unit) => ({ unit })));
  }

  const named = defs.length > 1;
  let left = 0;
  let right = 0;
  const options = defs.map((axis, index): Json => {
    const opposite = axis.opposite ?? index % 2 === 1;
    const offset = (opposite ? right : left) * AXIS_GAP;
    if (opposite) right += 1;
    else left += 1;
    const on = shown.filter((series) => axisOf.get(series.index) === index);
    const columns = on.some((series) => series.type === "column");
    const shares = on.length > 0 && on.every((series) => percent.has(series.index));
    return {
      type: axis.log ? "log" : "value",
      position: opposite ? "right" : "left",
      offset,
      show: axis.show ?? true,
      name: axis.name ?? (named ? axis.unit : undefined),
      nameGap: 10,
      nameTextStyle: {
        color: theme.secondary,
        fontSize: 11,
        align: opposite ? "right" : "left",
      },
      scale: !columns && !shares,
      min: axisBound(axis.min, "min") ?? (shares ? 0 : undefined),
      max: axisBound(axis.max, "max") ?? (shares ? 100 : undefined),
      splitNumber: 4,
      interval:
        shares && axis.min === undefined && axis.max === undefined ? 25 : undefined,
      axisLabel: {
        color: theme.secondary,
        fontSize: 11,
        formatter: (value: number) =>
          shares ? fmt.percent(value / 100) : fmt.compact(value, axis.decimals),
      },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: {
        show: config.show.gridLines && index === 0,
        lineStyle: { color: alpha(theme.divider, 0.8), type: [3, 4] },
      },
    };
  });
  return { options, axisOf, named };
};

const valueOf = (value: unknown): number | null => {
  const raw = Array.isArray(value) ? (value as unknown[])[1] : value;
  return typeof raw === "number" ? raw : null;
};

const extremesOf = (points: readonly Point[]): [Extreme, number, number][] => {
  let max: [number, number] | undefined;
  let min: [number, number] | undefined;
  for (const [at, value] of points) {
    if (value === null) continue;
    if (!max || value > max[1]) max = [at, value];
    if (!min || value < min[1]) min = [at, value];
  }
  return max && min
    ? [
        ["max", ...max],
        ["min", ...min],
      ]
    : [];
};

const DAILY = 23 * 3_600_000;

const extremeTime = (
  { fmt, span }: BuildContext,
  series: Series,
  points: Point[],
): ((at: number) => string) => {
  const every = series.groupBy
    ? lengthOf(series.groupBy.duration)
    : series.statistics
      ? (spacing(points) ?? 0)
      : 0;
  if (every >= DAILY) return (at) => fmt.date(at);
  if (span.end - span.start <= DAY) return (at) => fmt.time(at);
  return (at) => `${fmt.date(at)} ${fmt.time(at)}`;
};

const extremesMark = (
  context: BuildContext,
  series: Series,
  computed: Computed,
  color: string,
): Json => {
  const { theme, t } = context;
  const { extremas } = series.show;
  const chosen = typeof extremas === "string" ? extremas : "";
  const wanted = (extreme: Extreme) =>
    chosen === "" || chosen === "time" || chosen.startsWith(extreme);
  const time = chosen.endsWith("time")
    ? extremeTime(context, series, computed.points)
    : undefined;
  const textOf = (value: number | null, at: number | undefined) => {
    const text = formatSeriesValue(context, series.index, value);
    return time && at !== undefined ? `${text} · ${time(at)}` : text;
  };
  const centered =
    series.stack && series.type === "column" ? (computed.step ?? 0) / 2 : 0;
  return {
    symbol: "circle",
    symbolSize: PILL_SYMBOL,
    itemStyle: { color, borderColor: theme.background, borderWidth: 2 },
    label: {
      show: true,
      formatter: (params: { value?: unknown; data?: { coord?: number[] } }) => {
        const at = params.data?.coord?.[0];
        return textOf(
          valueOf(params.value),
          at === undefined ? undefined : at - centered,
        );
      },
      color: theme.text,
      fontSize: 11,
      fontWeight: 600,
      backgroundColor: alpha(theme.background, 0.85),
      borderColor: alpha(color, 0.6),
      borderWidth: 1,
      borderRadius: 8,
      padding: [3, 7],
    },
    data: series.stack
      ? (["max", "min"] as const)
          .filter(wanted)
          .map((type) => ({ type, name: t(type), label: pillLabel(type) }))
      : extremesOf(computed.points)
          .filter(([extreme]) => wanted(extreme))
          .map(([extreme, at, value]) => ({
            name: t(extreme),
            coord: [at, value],
            value,
            pill: pillOf(extreme, textOf(value, at), theme.font),
            label: pillLabel(extreme),
          })),
  };
};

const bandHeights = (lower: readonly Point[], upper: readonly Point[]): Point[] =>
  lower.map(([at, low], index): Point => {
    const high = upper[index]?.[1] ?? null;
    return [at, low === null || high === null ? null : high - low];
  });

interface BoxRenderApi {
  coord(value: number[]): number[];
  size(value: number[]): number[];
}

const boxItem = (
  common: Json,
  boxes: Box[],
  color: string,
  theme: Theme,
  glow: boolean,
): Json => ({
  ...common,
  type: "custom",
  clip: true,
  data: boxes.map((box) => [(box.start + box.end) / 2, box.min, box.max]),
  encode: { x: 0, y: [1, 2] },
  renderItem: (params: { dataIndex: number }, api: BoxRenderApi) => {
    const box = boxes[params.dataIndex];
    if (!box) return null;
    const center = (box.start + box.end) / 2;
    const y = (value: number) => api.coord([center, value])[1] ?? 0;
    const x = api.coord([center, box.min])[0] ?? 0;
    const low = y(box.min);
    const high = y(box.max);
    const middle = y(box.median);
    const width = Math.max(
      4,
      Math.min(28, (api.size([box.end - box.start, 0])[0] ?? 0) * 0.62),
    );
    const shadow = { shadowBlur: glow ? 10 : 0, shadowColor: alpha(color, 0.45) };
    if (box.q1 === null || box.q3 === null) {
      return {
        type: "group",
        children: [
          {
            type: "rect",
            shape: {
              x: x - width / 2,
              y: high,
              width,
              height: Math.max(low - high, 2),
              r: width / 2,
            },
            style: {
              fill: alpha(color, 0.3),
              stroke: alpha(color, 0.75),
              lineWidth: 1,
            },
          },
          {
            type: "circle",
            shape: { cx: x, cy: middle, r: Math.min(4, width / 2) },
            style: { fill: color, stroke: theme.background, lineWidth: 1.5, ...shadow },
          },
        ],
      };
    }
    const upper = y(box.q3);
    const lower = y(box.q1);
    const cap = width * 0.35;
    const whisker = { stroke: color, lineWidth: 1.5 };
    return {
      type: "group",
      children: [
        { type: "line", shape: { x1: x, y1: high, x2: x, y2: upper }, style: whisker },
        { type: "line", shape: { x1: x, y1: lower, x2: x, y2: low }, style: whisker },
        {
          type: "line",
          shape: { x1: x - cap, y1: high, x2: x + cap, y2: high },
          style: whisker,
        },
        {
          type: "line",
          shape: { x1: x - cap, y1: low, x2: x + cap, y2: low },
          style: whisker,
        },
        {
          type: "rect",
          shape: {
            x: x - width / 2,
            y: upper,
            width,
            height: Math.max(lower - upper, 1),
            r: 4,
          },
          style: { fill: alpha(color, 0.22), stroke: color, lineWidth: 1.5, ...shadow },
        },
        {
          type: "line",
          shape: { x1: x - width / 2, y1: middle, x2: x + width / 2, y2: middle },
          style: { stroke: color, lineWidth: 2.5, lineCap: "round" },
        },
      ],
    };
  },
});

interface TooltipParam {
  seriesId?: string;
  value?: unknown;
  axisValue?: number;
  dataIndex?: number;
}

interface TimeLabelExtra {
  level?: number;
  time?: { level?: number };
}

const spacing = (points: Point[]): number | undefined => {
  let least: number | undefined;
  for (let index = 1; index < points.length; index += 1) {
    const gap = (points[index]?.[0] ?? 0) - (points[index - 1]?.[0] ?? 0);
    if (gap > 0 && (least === undefined || gap < least)) least = gap;
  }
  return least;
};

const GHOSTS: readonly { strength: number; dash: number[] }[] = [
  { strength: 1, dash: [5, 4] },
  { strength: 0.7, dash: [2, 4] },
  { strength: 0.5, dash: [8, 4, 2, 4] },
];

const ghostOf = ({ compareRank = 0 }: Series) =>
  GHOSTS[Math.min(compareRank, GHOSTS.length - 1)] ?? { strength: 1, dash: [5, 4] };

const ghostItem = (
  context: BuildContext,
  common: Json,
  series: Series,
  computed: Computed,
  color: string,
): Json => {
  const theme = context.theme;
  const { strength, dash } = ghostOf(series);
  if (series.type === "scatter") {
    return {
      ...common,
      type: "scatter",
      z: 2,
      data: computed.points,
      symbolSize: 6,
      itemStyle: {
        color: alpha(color, 0.12 * strength),
        borderColor: alpha(color, 0.6 * strength),
        borderWidth: 1,
      },
    };
  }
  const points = computed.points;
  const step =
    series.type === "column" ? (computed.step ?? spacing(points)) : undefined;
  const middle = computed.step === undefined ? 0 : step;
  const first = points[0];
  const last = points[points.length - 1];
  const drawn =
    step !== undefined && middle !== undefined && first && last
      ? {
          data: [
            [first[0] + middle / 2 - step / 2, first[1]],
            ...points.map(([at, value]) => [at + middle / 2, value]),
            [last[0] + middle / 2 + step / 2, last[1]],
          ],
        }
      : lineData(context, series, points);
  return {
    ...common,
    type: "line",
    z: 2,
    ...drawn,
    showSymbol: false,
    symbol: "circle",
    symbolSize: 6,
    smooth: step === undefined && series.curve === "smooth" ? 0.35 : false,
    smoothMonotone: "x",
    step: step !== undefined ? "middle" : series.curve === "stepline" ? "end" : false,
    connectNulls: false,
    lineStyle: {
      color: alpha(color, 0.75 * strength),
      width: Math.max(1.5, series.strokeWidth - 0.5),
      type: dash,
      cap: "round",
      join: "round",
    },
    itemStyle: { color, borderColor: theme.background, borderWidth: 2 },
    track: { color: () => color, border: theme.background, size: 9 } satisfies Track,
  };
};

const changeText = (
  context: BuildContext,
  index: number,
  current: number,
  earlier: number,
): string => {
  const delta = current - earlier;
  const arrow = delta > 0 ? "▲" : delta < 0 ? "▼" : "=";
  const share =
    earlier === 0 ? "" : ` · ${context.fmt.percent(Math.abs(delta / earlier))}`;
  return `${arrow} ${formatSeriesValue(context, index, Math.abs(delta))}${share}`;
};

const loneColumn = (lists: readonly (readonly Point[])[]): number | undefined => {
  const times = new Set(lists.flatMap((points) => points.map(([at]) => at)));
  const [only] = times;
  return times.size === 1 ? only : undefined;
};

const STACKABLE: ReadonlySet<Series["type"]> = new Set(["line", "area", "column"]);

const stackAll = (context: BuildContext, shown: Series[]): Series[] => {
  const { config, units } = context;
  if (!config.stacked) return shown;
  const keys = shown.map((series) =>
    series.stack === undefined &&
    series.compareOf === undefined &&
    STACKABLE.has(series.type)
      ? [
          series.type,
          series.yaxisId ?? config.yaxis[0]?.id ?? "",
          units[series.index] ?? "",
        ].join("|")
      : undefined,
  );
  return shown.map((series, position) => {
    const stack = keys[position];
    const alone = keys.indexOf(stack) === keys.lastIndexOf(stack);
    return stack === undefined || alone ? series : { ...series, stack };
  });
};

const onTimes = (points: readonly Point[], times: readonly number[], hold: boolean) => {
  const first = points[0]?.[0] ?? Infinity;
  const last = points[points.length - 1]?.[0] ?? -Infinity;
  let cursor = 0;
  let held: number | null = null;
  return times.map((at): Point => {
    let own: Point | undefined;
    while (cursor < points.length && (points[cursor]?.[0] ?? Infinity) <= at) {
      own = points[cursor];
      cursor += 1;
    }
    if (own) {
      held = own[1];
      if (own[0] === at) return own;
    }
    return [at, hold && at > first && at < last ? held : null];
  });
};

const stackGroups = (
  shown: readonly Series[],
  data: readonly (Computed | undefined)[],
): Map<string, Series[]> => {
  const stacks = new Map<string, Series[]>();
  for (const series of shown) {
    if (series.stack === undefined || series.compareOf !== undefined) continue;
    if (!STACKABLE.has(series.type) || !data[series.index]) continue;
    const members = stacks.get(series.stack);
    if (members) members.push(series);
    else stacks.set(series.stack, [series]);
  }
  return stacks;
};

const alignStacks = (
  stacks: ReadonlyMap<string, Series[]>,
  data: readonly (Computed | undefined)[],
): Map<number, Point[]> => {
  const aligned = new Map<number, Point[]>();
  for (const members of stacks.values()) {
    if (members.length < 2) continue;
    const pointsOf = (series: Series) => data[series.index]?.points ?? [];
    const times = [
      ...new Set(members.flatMap((series) => pointsOf(series).map(([at]) => at))),
    ].sort((a, b) => a - b);
    const shared = (series: Series) => {
      const points = pointsOf(series);
      return (
        points.length === times.length && points.every(([at], i) => at === times[i])
      );
    };
    if (members.every(shared)) continue;
    for (const series of members) {
      aligned.set(
        series.index,
        onTimes(pointsOf(series), times, series.type !== "column"),
      );
    }
  }
  return aligned;
};

const shareStacks = (
  stacks: ReadonlyMap<string, Series[]>,
  pointsOf: (series: Series) => readonly Point[],
): Map<number, Point[]> => {
  const shares = new Map<number, Point[]>();
  for (const members of stacks.values()) {
    const length = Math.max(...members.map((series) => pointsOf(series).length));
    const totals = Array.from({ length }, (_, position) =>
      members.reduce(
        (sum, series) => sum + Math.abs(pointsOf(series)[position]?.[1] ?? 0),
        0,
      ),
    );
    for (const series of members) {
      shares.set(
        series.index,
        pointsOf(series).map(([at, value], position): Point => {
          const total = totals[position] ?? 0;
          return [at, value === null || total === 0 ? null : (value / total) * 100];
        }),
      );
    }
  }
  return shares;
};

const conditionAt = (
  conditions: readonly Condition[],
  at: number,
): string | undefined => {
  const index = conditions.findLastIndex(([start]) => start <= at);
  const found = conditions[index];
  if (!found) return undefined;
  const next = conditions[index + 1]?.[0];
  const before = conditions[index - 1]?.[0] ?? found[0];
  return next !== undefined || at - found[0] <= found[0] - before
    ? found[1]
    : undefined;
};

export const buildTimeseries = (source: BuildContext): Json => {
  const shown = stackAll(source, visible(source));
  const stacks = stackGroups(shown, source.data);
  const stacked = alignStacks(stacks, source.data);
  const pointsOf = (series: Series) =>
    stacked.get(series.index) ?? source.data[series.index]?.points ?? [];
  const shares =
    source.config.stackType === "percent"
      ? shareStacks(stacks, pointsOf)
      : new Map<number, Point[]>();
  const context: BuildContext = shares.size
    ? {
        ...source,
        units: source.units.map((unit, index) => (shares.has(index) ? "%" : unit)),
        decimals: source.decimals.map((decimals, index) =>
          shares.has(index) ? 0 : decimals,
        ),
      }
    : source;
  const { config, data, colors, names, theme, fmt, t, span, now } = context;
  const axes = planAxes(context, shown, new Set(shares.keys()));
  const glow = config.effects.glow;
  const gradient = config.effects.gradient;

  const list: Json[] = [];
  const pulses: Json[] = [];
  const visualMaps: Json[] = [];
  const byId = new Map<string, Series>();
  const averages = new Map<string, Series>();
  const past = isPast(config, span, now);
  const away = config.range !== undefined && (past || span.start > now);
  let marker = !away && (config.show.nowMarker ?? span.end > now + 60_000);

  const lines = shown.some(({ type }) => type === "line" || type === "area");
  const lone = loneColumn(
    shown.flatMap(({ type, index }) =>
      type === "column" ? [stacked.get(index) ?? data[index]?.points ?? []] : [],
    ),
  );

  const forecast = shown.find(({ index }) => data[index]?.conditions?.length);
  const conditions = (forecast && data[forecast.index]?.conditions) ?? [];
  if (forecast) {
    list.push(
      weatherItem(
        forecast.id,
        names[forecast.index],
        axes.axisOf.get(forecast.index) ?? 0,
        conditions,
        axes.named ? UNIT_ROW : 0,
      ),
    );
  }

  for (const series of shown) {
    const index = series.index;
    const computed = data[index];
    if (!computed) continue;
    const share = shares.get(index);
    const points = share ?? stacked.get(index) ?? computed.points;
    const color = colors[index] ?? theme.primary;
    const yAxisIndex = axes.axisOf.get(index) ?? 0;
    const thresholds = series.thresholds.length > 0 && !share;
    const smooth = series.curve === "smooth" ? 0.35 : false;
    byId.set(series.id, series);

    const label = series.show.datalabels
      ? {
          show: true,
          position: "top",
          fontSize: 10,
          color: theme.secondary,
          formatter: (params: { value?: unknown }) =>
            formatSeriesValue(context, index, valueOf(params.value)),
        }
      : undefined;
    const common: Json = {
      id: series.id,
      name: names[index],
      yAxisIndex,
      z: 3,
      label,
      silent: series.type === "line" || series.type === "area",
      emphasis: { focus: "series", disabled: lines && series.type === "column" },
      blur: {
        lineStyle: { opacity: 0.2 },
        areaStyle: { opacity: 0.05 },
        itemStyle: { opacity: 0.25 },
      },
    };

    if (series.compareOf !== undefined) {
      list.push(ghostItem(context, common, series, computed, color));
      continue;
    }

    let item: Json;
    let pulse: Json | undefined;
    if (series.type === "column") {
      const step = computed.step;
      const ahead = step !== undefined && points.some(([at]) => at > now);
      item = {
        ...common,
        type: "bar",
        data: step
          ? points.map(([at, value]) => {
              const centered = [at + step / 2, value];
              if (!ahead) return centered;
              if (at + step <= now)
                return { value: centered, itemStyle: { opacity: 0.4 } };
              if (at > now) return centered;
              return {
                value: centered,
                itemStyle: {
                  borderColor: theme.text,
                  borderWidth: 1.5,
                  shadowBlur: 14,
                  shadowColor: alpha(color, 0.8),
                },
              };
            })
          : lone !== undefined && points.length > 0
            ? [...points, [lone + bucketLength(span), null]]
            : points,
        stack: series.stack,
        barMaxWidth: 28,
        barMinWidth: 2,
        itemStyle: {
          color: thresholds ? undefined : gradient ? fade(color, 1, 0.5) : color,
          borderRadius: [6, 6, 2, 2],
          opacity: series.opacity,
        },
      };
    } else if (series.type === "scatter") {
      item = {
        ...common,
        type: "scatter",
        data: computed.points,
        large: computed.points.length > LARGE,
        symbolSize: 7,
        itemStyle: {
          color: thresholds ? undefined : color,
          opacity: series.opacity ?? 0.85,
          shadowBlur: glow ? 8 : 0,
          shadowColor: alpha(color, 0.5),
        },
      };
    } else if (series.type === "boxplot") {
      item = boxItem(common, computed.boxes ?? [], color, theme, glow);
    } else if (series.type === "band") {
      const stack = `band-${series.id}`;
      list.push({
        id: `${series.id}-base`,
        name: names[index],
        type: "line",
        yAxisIndex,
        data: computed.points,
        stack,
        stackStrategy: "all",
        smooth,
        symbol: "none",
        lineStyle: { opacity: 0 },
        silent: true,
        tooltip: { show: false },
        z: 1,
      });
      item = {
        ...common,
        type: "line",
        data: bandHeights(computed.points, computed.upper ?? []),
        stack,
        stackStrategy: "all",
        smooth,
        symbol: "none",
        lineStyle: { opacity: 0 },
        areaStyle: { color: alpha(color, series.opacity ?? 0.28) },
        z: 1,
      };
    } else {
      const area = series.type === "area";
      const opacity = series.opacity ?? (gradient ? 0.42 : 0.3);
      item = {
        ...common,
        type: "line",
        ...lineData(context, series, points),
        stack: series.stack,
        showSymbol: false,
        symbol: "circle",
        symbolSize: 7,
        smooth,
        smoothMonotone: "x",
        step: series.curve === "stepline" ? "end" : false,
        connectNulls: false,
        lineStyle: {
          width: series.strokeWidth,
          color: thresholds ? undefined : color,
          opacity: series.movingAverageMs === undefined ? 1 : 0.4,
          type: series.strokeDash ?? "solid",
          cap: series.strokeDash === undefined ? "round" : "butt",
          join: "round",
          shadowBlur: glow && series.movingAverageMs === undefined ? 14 : 0,
          shadowColor: alpha(color, 0.5),
          shadowOffsetY: glow && series.movingAverageMs === undefined ? 6 : 0,
        },
        itemStyle: { color, borderColor: theme.background, borderWidth: 2 },
        areaStyle: area
          ? thresholds
            ? { opacity: series.opacity ?? 0.22 }
            : { color: gradient ? fade(color, opacity, 0.02) : alpha(color, opacity) }
          : undefined,
      };

      const track: Track = {
        color: thresholds
          ? (value) => thresholdColor(context, series, value, color)
          : () => color,
        border: theme.background,
        size: 10,
      };
      if (series.show.in_tooltip) item.track = track;

      const lastIndex = points.findLastIndex(([, value]) => value !== null);
      const last = points[lastIndex];
      if (
        series.show.pulse &&
        !past &&
        last &&
        last[0] >= span.start &&
        Math.abs(last[0] - Math.min(now, span.end)) < PULSE_RECENT
      ) {
        const pulseColor = thresholds
          ? thresholdColor(context, series, last[1], color)
          : color;
        if (!context.still) track.beat = pulseColor;
        pulse = {
          id: `${series.id}-pulse`,
          name: names[index],
          type: "scatter",
          yAxisIndex,
          data:
            series.stack === undefined
              ? [last]
              : points
                  .slice(0, lastIndex + 1)
                  .map(([at], position) => [at, position === lastIndex ? 0 : null]),
          stack: series.stack,
          symbolSize: 8,
          z: 6,
          silent: true,
          tooltip: { show: false },
          legendHoverLink: false,
          itemStyle: { color: pulseColor, shadowBlur: 12, shadowColor: pulseColor },
        };
      }
    }

    if (series.show.extremas && series.type !== "band" && series.type !== "boxplot") {
      item.markPoint = extremesMark(context, series, computed, color);
    }

    if (marker) {
      const fitNow: FitNow = {
        at: now,
        from: span.start,
        to: span.end,
        width: Math.ceil(textWidth(t("now"), `${LINE_FONT}px ${theme.font}`)),
      };
      item.fitNow = fitNow;
      item.markLine = {
        silent: true,
        symbol: ["none", "none"],
        animation: false,
        data: [{ xAxis: now }],
        lineStyle: { color: alpha(theme.primary, 0.75), type: [4, 4], width: 1 },
        label: {
          formatter: t("now"),
          color: theme.primary,
          fontSize: LINE_FONT,
          position: "insideEndTop",
        },
      };
      marker = false;
    }

    if (thresholds) {
      visualMaps.push({
        type: "piecewise",
        show: false,
        seriesIndex: list.length,
        dimension: 1,
        pieces:
          item.type === "line"
            ? linePieces(context, series)
            : thresholdPieces(context, series),
      });
    }
    list.push(item);
    if (series.movingAverageMs !== undefined) averages.set(averageId(series), series);
    list.push(
      ...overlayItems(
        context,
        series,
        share ? { ...computed, points } : computed,
        color,
        yAxisIndex,
      ),
    );
    if (pulse) (series.stack === undefined ? pulses : list).push(pulse);
  }

  const placeLine = (
    line: MarkLine,
    value: number,
    unit: string | undefined,
  ): LinePlace => {
    const unitOf = (series: Series) => context.units[series.index];
    const axisOf = (series: Series) => axes.axisOf.get(series.index) ?? 0;
    const named = line.yaxisId
      ? config.yaxis.findIndex((axis) => axis.id === line.yaxisId)
      : -1;
    const fitting =
      unit === undefined
        ? undefined
        : (shown.find((series) => unitOf(series) === unit) ??
          shown.find((series) => convert(value, unit, unitOf(series)) !== undefined));
    const axis = named >= 0 ? named : fitting ? axisOf(fitting) : 0;
    const onAxis = shown.filter((series) => axisOf(series) === axis);
    if (unit === undefined) {
      return { axis, value, unit: onAxis[0] && unitOf(onAxis[0]) };
    }
    const scale = onAxis.some((series) => unitOf(series) === unit)
      ? unit
      : onAxis.map(unitOf).find((other) => convert(value, unit, other) !== undefined);
    return { axis, value: convert(value, unit, scale) ?? value, unit: scale ?? unit };
  };
  list.push(...areaItems(context), ...lineItems(context, placeLine));

  const legendSeries = [
    ...shown.filter((series) => series.show.in_legend),
    ...markAreas(context),
  ];
  const nameOf = (series: Series) => names[series.index] ?? series.entity;
  const legendNames = [...new Set(legendSeries.map(nameOf))];
  const legendData = legendNames.map((name) =>
    legendSeries.find((series) => nameOf(series) === name)?.compareOf === undefined
      ? name
      : { name, itemStyle: { opacity: 0.45 } },
  );
  const showLegend =
    config.show.legend ??
    (legendNames.length > 1 || shown.some(({ show }) => show.hidden_by_default));
  const toolboxRow = showLegend && config.show.toolbox ? TOOLBOX_ROW : 0;
  const slider = config.show.zoom === "slider";

  const realOf = (series: Series, position: number | undefined): number | null =>
    pointsOf(series)[position ?? -1]?.[1] ?? null;

  const stackTotals = (items: TooltipParam[]): string[] =>
    [...stacks].flatMap(([stack, members]) => {
      const [first, ...rest] = members;
      if (!first || rest.length === 0) return [];
      const unit = source.units[first.index];
      if (rest.some((series) => source.units[series.index] !== unit)) return [];
      const values = items.flatMap((param) => {
        const series = param.seriesId ? byId.get(param.seriesId) : undefined;
        if (!series || !members.includes(series)) return [];
        const value = shares.has(series.index)
          ? realOf(series, param.dataIndex)
          : valueOf(param.value);
        return value === null ? [] : [value];
      });
      if (values.length === 0) return [];
      const named = stacks.size > 1 && config.series[first.index]?.stack !== undefined;
      const label = named ? `${t("total")} · ${stack}` : t("total");
      const sum = values.reduce((all, value) => all + value, 0);
      return [
        tooltipRow("transparent", label, formatSeriesValue(source, first.index, sum)),
      ];
    });

  const tooltip = (params: TooltipParam | TooltipParam[]): string => {
    const items = Array.isArray(params) ? params : [params];
    const at = items[0]?.axisValue;
    const period = items
      .map((param): { start: number; end: number } | undefined => {
        const series = param.seriesId ? byId.get(param.seriesId) : undefined;
        if (!series) return undefined;
        if (series.type === "boxplot") {
          return data[series.index]?.boxes?.[param.dataIndex ?? -1];
        }
        const step = series.type === "column" ? data[series.index]?.step : undefined;
        const middle = param.axisValue;
        return step === undefined || middle === undefined
          ? undefined
          : { start: middle - step / 2, end: middle + step / 2 };
      })
      .find((found) => found !== undefined);
    const rows = items.flatMap((param) => {
      const averaged = param.seriesId ? averages.get(param.seriesId) : undefined;
      if (averaged && !averaged.show.in_tooltip) return [];
      if (averaged) {
        return [
          tooltipRow(
            alpha(colors[averaged.index] ?? theme.primary, 0.6),
            t("moving_average"),
            formatSeriesValue(context, averaged.index, valueOf(param.value)),
          ),
        ];
      }
      const series = param.seriesId ? byId.get(param.seriesId) : undefined;
      if (!series?.show.in_tooltip) return [];
      const index = series.index;
      const color = colors[index] ?? theme.primary;
      const name = names[index] ?? series.entity;
      if (series.type === "boxplot") {
        const box = data[index]?.boxes?.[param.dataIndex ?? -1];
        if (!box) return [];
        const decimals = context.decimals[index];
        const value = (number: number) => formatSeriesValue(context, index, number);
        const range = (from: number, to: number) =>
          `${fmt.number(from, decimals)} – ${value(to)}`;
        const rows = [
          tooltipRow(color, name, range(box.min, box.max)),
          tooltipRow(
            "transparent",
            box.q1 === null ? t("mean") : t("median"),
            value(box.median),
          ),
        ];
        if (box.q1 !== null && box.q3 !== null) {
          rows.push(tooltipRow("transparent", "Q1 – Q3", range(box.q1, box.q3)));
        }
        return rows;
      }
      if (series.type === "band") {
        const computed = data[index];
        const position = param.dataIndex ?? -1;
        const low = computed?.points[position]?.[1] ?? null;
        const high = computed?.upper?.[position]?.[1] ?? null;
        const range =
          low === null || high === null
            ? "—"
            : `${fmt.number(low, context.decimals[index])} – ${formatSeriesValue(context, index, high)}`;
        return [tooltipRow(color, name, range)];
      }
      if (series.compareOf !== undefined) {
        const earlier = valueOf(param.value);
        const rows = [
          tooltipRow(
            alpha(color, 0.5 * ghostOf(series).strength),
            name,
            formatSeriesValue(context, index, earlier),
          ),
        ];
        const original = series.compareOf;
        const match = items.find(
          (other) =>
            other.seriesId !== undefined &&
            byId.get(other.seriesId)?.index === original,
        );
        const current = match ? valueOf(match.value) : null;
        const latest = data[original]?.points.at(-1)?.[0];
        const reach =
          latest === undefined ? -Infinity : latest + (data[original]?.step ?? 0);
        if (current !== null && earlier !== null && at !== undefined && at <= reach) {
          rows.push(
            tooltipRow(
              "transparent",
              t("change"),
              changeText(context, original, current, earlier),
            ),
          );
        }
        return rows;
      }
      const value = valueOf(param.value);
      if (shares.has(index)) {
        const real = realOf(series, param.dataIndex);
        return [
          tooltipRow(
            color,
            name,
            `${value === null ? "—" : fmt.percent(value / 100)} · ${formatSeriesValue(source, index, real)}`,
          ),
        ];
      }
      const dot = series.thresholds.length
        ? thresholdColor(context, series, value, color)
        : color;
      return [tooltipRow(dot, name, formatSeriesValue(context, index, value))];
    });
    const totals = config.show.stackTotal ? stackTotals(items) : [];
    const title = period
      ? period.end - period.start >= DAY
        ? `${fmt.weekday(period.start)} ${fmt.date(period.start)}`
        : `${fmt.dateTime(period.start)}–${fmt.time(period.end)}`
      : at === undefined
        ? ""
        : fmt.dateTime(at);
    const areas = at === undefined ? [] : areaRows(context, at);
    const weather = at === undefined ? undefined : conditionAt(conditions, at);
    if (forecast && weather) {
      const entity = context.hass.states[forecast.entity];
      const text = entity && context.hass.formatEntityState?.(entity, weather);
      areas.unshift(tooltipRow("transparent", text ?? weather, ""));
    }
    if (rows.length + totals.length + areas.length === 0) return "";
    return (
      (title ? tooltipTitle(title) : "") +
      rows.join("") +
      (totals.length ? tooltipRule(theme.secondary) + totals.join("") : "") +
      areas.join("")
    );
  };

  return {
    ...baseOption(context),
    ...(config.effects.liveAnimation ? {} : { animationDurationUpdate: 0 }),
    entrance: shown.every(({ type }) => UNROLLED.has(type)) ? "curtain" : undefined,
    grid: {
      left: 6,
      right: 6,
      top:
        (showLegend || config.show.toolbox ? 32 : 12) +
        (axes.named ? 16 : 0) +
        (forecast ? ICON_ROW + (axes.named ? UNIT_ROW - 16 : 0) : 0) +
        toolboxRow,
      bottom: slider ? 46 : 4,
    },
    xAxis: timeAxis(context),
    yAxis: axes.options,
    series: [...list, ...pulses],
    visualMap: visualMaps,
    legend: {
      ...legendOption(context, legendData),
      show: showLegend,
      formatter: (name: string) => {
        const series = shown.find((item) => names[item.index] === name);
        if (!series?.show.legend_value) return name;
        const value = data[series.index]?.value ?? null;
        return `${name}  ${formatSeriesValue(context, series.index, value)}`;
      },
    },
    tooltip: {
      ...tooltipStyle(theme),
      trigger: "axis",
      axisPointer: {
        type: "line",
        lineStyle: { color: alpha(theme.secondary, 0.6), type: [4, 4] },
        label: { show: false },
      },
      formatter: tooltip,
    },
    dataZoom: config.show.zoom
      ? [
          {
            type: "inside",
            xAxisIndex: 0,
            filterMode: "none",
            zoomOnMouseWheel: "ctrl",
            moveOnMouseMove: true,
            preventDefaultMouseMove: false,
          },
          ...(slider
            ? [
                {
                  type: "slider",
                  xAxisIndex: 0,
                  filterMode: "none",
                  height: 20,
                  bottom: 6,
                  borderColor: "transparent",
                  backgroundColor: alpha(theme.divider, 0.25),
                  fillerColor: alpha(theme.primary, 0.18),
                  handleStyle: { color: theme.primary, borderColor: theme.primary },
                  moveHandleStyle: { color: alpha(theme.primary, 0.5) },
                  dataBackground: {
                    lineStyle: { color: alpha(theme.primary, 0.6) },
                    areaStyle: { color: alpha(theme.primary, 0.12) },
                  },
                  selectedDataBackground: {
                    lineStyle: { color: theme.primary },
                    areaStyle: { color: alpha(theme.primary, 0.25) },
                  },
                  textStyle: { color: theme.secondary, fontSize: 10 },
                  labelFormatter: (value: number) => fmt.dateTime(value),
                },
              ]
            : []),
        ]
      : [],
    toolbox: {
      show: config.show.toolbox,
      right: 0,
      top: toolboxRow,
      padding: 5,
      itemSize: 14,
      iconStyle: { borderColor: theme.secondary },
      emphasis: { iconStyle: { borderColor: theme.primary } },
      feature: {
        dataZoom: {
          yAxisIndex: "none",
          title: { zoom: t("tool.zoom"), back: t("tool.zoom_back") },
        },
        restore: { title: t("tool.restore") },
        saveAsImage: {
          title: t("tool.image"),
          backgroundColor: theme.background,
          pixelRatio: 2,
          name: config.title ?? "chart",
        },
        myTable: {
          show: true,
          title: t("tool.table"),
          icon: "path://M3,3H21V21H3Z M3,9H21 M3,15H21 M9,3V21",
          onclick: context.tools.table,
        },
        myCsv: {
          show: true,
          title: t("tool.csv"),
          icon: "path://M5,3H14L19,8V21H5Z M14,3V8H19 M8,12H16 M8,15H16 M8,18H13",
          onclick: context.tools.csv,
        },
      },
    },
  };
};

export const timeAxis = (context: BuildContext): Json => {
  const { theme, fmt, span } = context;
  const long = span.end - span.start > 2 * DAY;
  return {
    type: "time",
    min: span.start,
    max: span.end,
    axisLine: { show: true, lineStyle: { color: alpha(theme.divider, 0.9) } },
    axisTick: { show: false },
    splitLine: { show: false },
    axisPointer: { label: { show: false } },
    axisLabel: {
      color: theme.secondary,
      fontSize: 11,
      hideOverlap: true,
      formatter: (value: number, _index: number, extra?: TimeLabelExtra) => {
        if (long) return fmt.date(value);
        const level = extra?.time?.level ?? extra?.level ?? 0;
        return level > 0 ? `{strong|${fmt.date(value)}}` : fmt.time(value);
      },
      rich: { strong: { fontWeight: 600, color: theme.text, fontSize: 11 } },
    },
  };
};
