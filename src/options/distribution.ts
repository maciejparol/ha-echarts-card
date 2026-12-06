import { durations } from "../data/stats";
import { textWidth, type FitLabel } from "../labels";
import { alpha, fade } from "../theme";
import type { Series } from "../types";
import {
  baseOption,
  formatSeriesValue,
  legendOption,
  thresholdColor,
  tooltipRow,
  tooltipStyle,
  tooltipTitle,
  visible,
  type BuildContext,
  type Json,
} from "./common";
import { niceCeil } from "./single";

const TARGET_BINS = 14;
const MAX_BINS = 200;

interface Bins {
  start: number;
  size: number;
  count: number;
}
export const binsFor = (values: readonly number[], size?: number): Bins | undefined => {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (min > max) return undefined;
  const step = size ?? (max > min ? niceCeil((max - min) / TARGET_BINS) : 1);
  const start = Math.floor(min / step) * step;
  const count = Math.floor((max - start) / step + 1e-9) + 1;
  return { start, size: step, count: Math.min(count, MAX_BINS) };
};
const binOf = (bins: Bins, value: number): number =>
  Math.max(
    0,
    Math.min(bins.count - 1, Math.floor((value - bins.start) / bins.size + 1e-9)),
  );
const until = (context: BuildContext): number =>
  Math.min(context.now, context.span.end);

interface BinItem {
  value: number;
  ms: number;
}

export const buildHistogram = (context: BuildContext): Json => {
  const { config, data, colors, names, theme, fmt } = context;
  const shown = visible(context);
  const end = until(context);
  const weighted = shown.map((series) =>
    durations(data[series.index]?.points ?? [], end),
  );
  const bins = binsFor(
    weighted.flatMap((items) => items.map(([value]) => value)),
    config.binSize,
  );
  if (!bins) return { ...baseOption(context), series: [] };
  const first = shown[0]?.index ?? 0;
  const edges = Array.from({ length: bins.count + 1 }, (_, index) =>
    Number((bins.start + index * bins.size).toPrecision(12)),
  );
  const showLegend = config.show.legend ?? shown.length > 1;

  const list = shown.map((series, position): Json => {
    const index = series.index;
    const color = colors[index] ?? theme.primary;
    const time = new Array<number>(bins.count).fill(0);
    let total = 0;
    for (const [value, ms] of weighted[position] ?? []) {
      const bin = binOf(bins, value);
      time[bin] = (time[bin] ?? 0) + ms;
      total += ms;
    }
    return {
      id: series.id,
      name: names[index],
      type: "bar",
      barGap: "12%",
      barCategoryGap: shown.length > 1 ? "28%" : "10%",
      itemStyle: {
        color: config.effects.gradient ? fade(color, 1, 0.55) : color,
        borderRadius: [5, 5, 1, 1],
        opacity: series.opacity,
      },
      emphasis: { focus: "series" },
      data: time.map((ms, bin): BinItem | Json => {
        const item = { value: total ? ms / total : 0, ms };
        if (!series.thresholds.length) return item;
        const middle = (edges[bin] ?? 0) + bins.size / 2;
        const own = thresholdColor(context, series, middle, color);
        return {
          ...item,
          itemStyle: { color: config.effects.gradient ? fade(own, 1, 0.55) : own },
        };
      }),
    };
  });

  return {
    ...baseOption(context),
    grid: { left: 6, right: 6, top: showLegend ? 32 : 12, bottom: 4 },
    legend: {
      ...legendOption(
        context,
        shown.map((series) => names[series.index] ?? series.entity),
      ),
      show: showLegend,
    },
    xAxis: {
      type: "category",
      data: edges.slice(0, -1).map((edge) => fmt.number(edge)),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: alpha(theme.divider, 0.9) } },
      axisLabel: { color: theme.secondary, fontSize: 11, hideOverlap: true },
    },
    yAxis: {
      type: "value",
      splitNumber: 4,
      axisLabel: {
        color: theme.secondary,
        fontSize: 11,
        formatter: (value: number) => fmt.percent(value),
      },
      splitLine: {
        show: config.show.gridLines,
        lineStyle: { color: alpha(theme.divider, 0.8), type: [3, 4] },
      },
    },
    series: list,
    tooltip: {
      ...tooltipStyle(theme),
      trigger: "axis",
      axisPointer: {
        type: "shadow",
        shadowStyle: { color: alpha(theme.divider, 0.35) },
      },
      formatter: (
        params: { dataIndex?: number; seriesIndex?: number; data?: BinItem }[],
      ) => {
        const bin = params[0]?.dataIndex ?? 0;
        const from = edges[bin] ?? 0;
        const to = edges[bin + 1] ?? from;
        const range = `${fmt.number(from)} – ${formatSeriesValue(context, first, to)}`;
        return (
          tooltipTitle(range) +
          params
            .map((param) => {
              const series = shown[param.seriesIndex ?? -1];
              if (!series) return "";
              const share = param.data?.value ?? 0;
              return tooltipRow(
                colors[series.index] ?? theme.primary,
                names[series.index] ?? series.entity,
                `${fmt.percent(share)} · ${fmt.duration(param.data?.ms ?? 0)}`,
              );
            })
            .join("")
        );
      },
    },
  };
};
export interface Band {
  from?: number;
  to?: number;
  color: string;
  label: string;
}
export const bandsOf = (context: BuildContext, series: Series): Band[] => {
  const { fmt } = context;
  const index = series.index;
  const value = (at: number) => formatSeriesValue(context, index, at);
  return series.thresholds.map((threshold, position, all) => {
    const from = position === 0 ? undefined : threshold.value;
    const to = all[position + 1]?.value;
    const label =
      threshold.name ??
      (from === undefined && to === undefined
        ? (context.names[index] ?? series.entity)
        : from === undefined
          ? `< ${value(to ?? 0)}`
          : to === undefined
            ? `≥ ${value(from)}`
            : `${fmt.number(from, context.decimals[index])}–${value(to)}`);
    return { from, to, color: context.resolve(threshold.color), label };
  });
};
const bandOf = (bands: Band[], value: number): number => {
  let found = 0;
  bands.forEach((band, index) => {
    if (band.from !== undefined && value >= band.from) found = index;
  });
  return found;
};

const LABEL_SIZE = 11;
const LABEL_ROOM = 10;

const shareLabel = (share: number, text: string, font: string): FitLabel => ({
  span: share,
  width: Math.ceil(textWidth(text, `600 ${LABEL_SIZE}px ${font}`)) + LABEL_ROOM,
});

interface ShareItem {
  value: number;
  ms: number;
  row: number;
}

export const buildTimeInRange = (context: BuildContext): Json => {
  const { config, data, names, theme, fmt } = context;
  const shown = visible(context);
  const end = until(context);
  const rows = shown.map((series) => {
    if (!series.thresholds.length) {
      throw new Error(
        `time_in_range needs a color_threshold for ${series.entity}, such as - { value: 800, color: orange, name: Fair }`,
      );
    }
    const bands = bandsOf(context, series);
    const time = new Array<number>(bands.length).fill(0);
    let total = 0;
    for (const [value, ms] of durations(data[series.index]?.points ?? [], end)) {
      const band = bandOf(bands, value);
      time[band] = (time[band] ?? 0) + ms;
      total += ms;
    }
    return { series, bands, time, total };
  });
  const labels = [
    ...new Set(rows.flatMap((row) => row.bands.map((band) => band.label))),
  ];
  const showLegend = config.show.legend ?? true;

  const list = rows.flatMap((row, position) =>
    row.bands.map((band, bandIndex): Json => {
      const ms = row.time[bandIndex] ?? 0;
      const share = row.total ? ms / row.total : 0;
      return {
        id: `${row.series.id}-${bandIndex}`,
        name: band.label,
        type: "bar",
        stack: "time",
        barWidth: "56%",
        itemStyle: {
          color: band.color,
          borderColor: theme.background,
          borderWidth: 2,
          borderRadius: 6,
        },
        label: {
          show: share > 0,
          position: "inside",
          color: "#ffffff",
          fontSize: LABEL_SIZE,
          fontWeight: 600,
          textBorderColor: alpha("#000000", 0.25),
          textBorderWidth: 2,
          formatter: () => fmt.percent(share),
        },
        fitLabel:
          share > 0 ? shareLabel(share, fmt.percent(share), theme.font) : undefined,
        emphasis: { focus: "self" },
        data: rows.map((_, other): ShareItem | null =>
          other === position ? { value: share, ms, row: position } : null,
        ),
      };
    }),
  );

  return {
    ...baseOption(context),
    grid: { left: 6, right: 6, top: showLegend ? 30 : 6, bottom: 4 },
    legend: {
      ...legendOption(context, labels),
      show: showLegend,
      selectedMode: false,
    },
    xAxis: { type: "value", min: 0, max: 1, show: false },
    yAxis: {
      type: "category",
      inverse: true,
      data: rows.map((row) => names[row.series.index] ?? row.series.entity),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: theme.secondary, fontSize: 12 },
    },
    series: list,
    tooltip: {
      ...tooltipStyle(theme),
      trigger: "item",
      formatter: (params: {
        seriesName?: string;
        color?: string;
        data?: ShareItem;
      }) => {
        const item = params.data;
        const row = item ? rows[item.row] : undefined;
        if (!item || !row) return "";
        return (
          tooltipTitle(names[row.series.index] ?? row.series.entity) +
          tooltipRow(
            typeof params.color === "string" ? params.color : theme.primary,
            params.seriesName ?? "",
            `${fmt.percent(item.value)} · ${fmt.duration(item.ms)}`,
          )
        );
      },
    },
  };
};
