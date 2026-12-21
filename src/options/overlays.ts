import { durations, linearFit, movingAverage, weightedQuantiles } from "../data/stats";
import { valuesOf } from "../data/aggregate";
import type { Computed } from "../data/series";
import { statOf } from "../data/summary";
import type { Key } from "../localize";
import { alpha } from "../theme";
import type { Track } from "../tracks";
import type { Point, Series, Stat } from "../types";
import { formatSeriesValue, lineData, type BuildContext, type Json } from "./common";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const tag = (context: BuildContext, color: string): Json => ({
  color,
  fontSize: 10,
  fontWeight: 600,
  backgroundColor: alpha(context.theme.background, 0.85),
  borderColor: alpha(color, 0.5),
  borderWidth: 1,
  borderRadius: 6,
  padding: [2, 6],
});

export const averageId = (series: Series): string => `${series.id}-average`;

export const sampled = (series: Series): boolean =>
  series.type === "line" || series.type === "area";

export const trendOf = (
  points: readonly Point[],
): { from: Point; to: Point; slopePerMs: number } | undefined => {
  const known = points.filter((point): point is [number, number] => point[1] !== null);
  const first = known[0]?.[0];
  const last = known[known.length - 1]?.[0];
  if (first === undefined || last === undefined || last <= first) return undefined;
  const fit = linearFit(known.map(([at, value]) => [(at - first) / HOUR, value]));
  if (!fit) return undefined;
  const at = (time: number): number =>
    fit.intercept + (fit.slope * (time - first)) / HOUR;
  return {
    from: [first, at(first)],
    to: [last, at(last)],
    slopePerMs: fit.slope / HOUR,
  };
};

const STAT_TEXT: Readonly<Partial<Record<Stat, Key>>> = {
  min: "min",
  max: "max",
  avg: "mean",
  time_avg: "mean",
  median: "median",
  sum: "total",
  diff: "change",
  range: "range",
};

export const statLabel = ({ t }: Pick<BuildContext, "t">, stat: Stat): string => {
  const key = STAT_TEXT[stat];
  return key ? t(key) : `P${stat.slice(1)}`;
};

const percentileValues = (
  series: Series,
  points: readonly Point[],
  end: number,
): [share: number, value: number][] => {
  if (!series.percentiles.length) return [];
  const weights: [number, number][] = sampled(series)
    ? durations(points, end)
    : valuesOf(points).map((value): [number, number] => [value, 1]);
  const values = weightedQuantiles(
    weights,
    series.percentiles.map((share) => share / 100),
  );
  return series.percentiles.flatMap((share, position): [number, number][] => {
    const value = values[position] ?? null;
    return value === null ? [] : [[share, value]];
  });
};

export const overlayItems = (
  context: BuildContext,
  series: Series,
  computed: Computed,
  color: string,
  yAxisIndex: number,
): Json[] => {
  const { names, span, now, t } = context;
  const index = series.index;
  const name = names[index];
  const points = computed.points;
  const items: Json[] = [];

  if (series.movingAverageMs !== undefined) {
    items.push({
      id: averageId(series),
      name,
      type: "line",
      yAxisIndex,
      z: 4,
      ...lineData(
        context,
        series,
        movingAverage(points, series.movingAverageMs, sampled(series)),
      ),
      showSymbol: false,
      symbol: "circle",
      symbolSize: 6,
      smooth: 0.3,
      smoothMonotone: "x",
      lineStyle: {
        color,
        width: series.strokeWidth + 0.5,
        cap: "round",
        join: "round",
        shadowBlur: context.config.effects.glow ? 12 : 0,
        shadowColor: alpha(color, 0.5),
        shadowOffsetY: context.config.effects.glow ? 5 : 0,
      },
      itemStyle: { color, borderColor: context.theme.background, borderWidth: 2 },
      emphasis: { disabled: true },
      track: {
        color: () => color,
        border: context.theme.background,
        size: 9,
      } satisfies Track,
    });
  }

  if (series.trendline) {
    const trend = trendOf(points);
    if (trend) {
      const perHour = span.end - span.start <= 2 * DAY;
      const slope = trend.slopePerMs * (perHour ? HOUR : DAY);
      const arrow = slope > 0 ? "▲" : slope < 0 ? "▼" : "=";
      items.push({
        id: `${series.id}-trend`,
        name,
        type: "line",
        yAxisIndex,
        z: 4,
        silent: true,
        data: [trend.from, trend.to],
        symbol: "none",
        endLabel: {
          show: true,
          align: "right",
          verticalAlign: "bottom",
          distance: 0,
          offset: [-2, -5],
          ...tag(context, color),
          formatter: () =>
            `${t("trend")} ${arrow} ${formatSeriesValue(context, index, Math.abs(slope))}/${perHour ? "h" : "d"}`,
        },
        lineStyle: { color: alpha(color, 0.85), width: 1.5, type: [8, 5] },
        emphasis: { disabled: true },
      });
    }
  }

  const levels = percentileValues(series, points, Math.min(now, span.end));
  if (levels.length) {
    const values = levels.map(([, value]) => value);
    const low = Math.min(...values);
    const high = Math.max(...values);
    items.push({
      id: `${series.id}-percentiles`,
      name,
      type: "line",
      yAxisIndex,
      data: [],
      silent: true,
      markLine: {
        silent: true,
        symbol: ["none", "none"],
        animation: false,
        lineStyle: { color: alpha(color, 0.7), type: [2, 4], width: 1 },
        data: levels.map(([share, value]) => ({
          yAxis: value,
          name: share === 50 ? t("median") : `P${share}`,
        })),
        label: {
          position: "insideStartTop",
          ...tag(context, color),
          formatter: (params: { name?: string; value?: unknown }) =>
            `${params.name ?? ""}  ${formatSeriesValue(context, index, Number(params.value))}`,
        },
      },
      markArea:
        levels.length > 1 && high > low
          ? {
              silent: true,
              itemStyle: { color: alpha(color, context.theme.dark ? 0.08 : 0.06) },
              data: [[{ yAxis: low }, { yAxis: high }]],
            }
          : undefined,
    });
  }

  const drawn = series.stack === undefined && !computed.upper && !computed.boxes;
  const lines = (drawn ? series.show.chart_stats : []).flatMap((stat) => {
    const value = statOf(computed, stat, Math.min(now, span.end), sampled(series));
    return value === null ? [] : [{ yAxis: value, name: statLabel(context, stat) }];
  });
  if (lines.length) {
    items.push({
      id: `${series.id}-stats`,
      name,
      type: "line",
      yAxisIndex,
      data: [],
      silent: true,
      markLine: {
        silent: true,
        symbol: ["none", "none"],
        animation: false,
        lineStyle: { color: alpha(color, 0.8), type: [6, 4], width: 1 },
        data: lines,
        label: {
          position: "insideEndTop",
          ...tag(context, color),
          formatter: (params: { name?: string; value?: unknown }) =>
            `${params.name ?? ""}  ${formatSeriesValue(context, index, Number(params.value))}`,
        },
      },
    });
  }
  return items;
};
