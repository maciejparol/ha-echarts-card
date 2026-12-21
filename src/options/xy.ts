import { extent, linearFit, pairUp, type Fit, type Pair } from "../data/stats";
import { withUnit } from "../format";
import { alpha } from "../theme";
import {
  LARGE,
  baseOption,
  formatSeriesValue,
  legendOption,
  thresholdColor,
  thresholdPieces,
  tooltipRow,
  tooltipStyle,
  tooltipTitle,
  visible,
  type BuildContext,
  type Json,
} from "./common";
import { planAxes } from "./timeseries";

const TREND = "-trend";

interface ItemParams {
  seriesId?: string;
  value?: unknown;
}

const axisTitle = (name: string | undefined, unit: string | undefined): string =>
  unit ? `${name ?? ""} (${unit})` : (name ?? "");

export const buildXY = (context: BuildContext): Json => {
  const { config, data, colors, names, units, theme, fmt, t } = context;
  const [xSeries, ...shown] = visible(context);
  if (!xSeries) return { ...baseOption(context), series: [] };
  const xIndex = xSeries.index;
  const xPoints = data[xIndex]?.points ?? [];
  const axes = planAxes(context, shown);
  const glow = config.effects.glow;

  const list: Json[] = [];
  const visualMaps: Json[] = [];
  const fits = new Map<string, Fit>();
  const byId = new Map(shown.map((series) => [series.id, series]));

  for (const series of shown) {
    const index = series.index;
    const color = colors[index] ?? theme.primary;
    const yAxisIndex = axes.axisOf.get(index) ?? 0;
    const pairs: Pair[] = pairUp(xPoints, data[index]?.points ?? []);
    const thresholds = series.thresholds.length > 0;
    if (thresholds) {
      visualMaps.push({
        type: "piecewise",
        show: false,
        seriesIndex: list.length,
        dimension: 1,
        pieces: thresholdPieces(context, series),
      });
    }
    list.push({
      id: series.id,
      name: names[index],
      type: "scatter",
      yAxisIndex,
      data: pairs,
      symbolSize: pairs.length > 500 ? 5 : 8,
      large: pairs.length > LARGE,
      itemStyle: {
        color: thresholds ? undefined : color,
        opacity: series.opacity ?? 0.72,
        shadowBlur: glow ? 6 : 0,
        shadowColor: alpha(color, 0.5),
      },
      emphasis: { focus: "series", scale: 1.6 },
      z: 3,
    });

    const fit = series.trendline ? linearFit(pairs) : undefined;
    if (!fit) continue;
    fits.set(series.id, fit);
    const [from, to] = extent(pairs.map((pair) => pair[0])) ?? [0, 0];
    list.push({
      id: `${series.id}${TREND}`,
      name: names[index],
      type: "line",
      yAxisIndex,
      data: [
        [from, fit.intercept + fit.slope * from],
        [to, fit.intercept + fit.slope * to],
      ],
      symbol: "none",
      triggerLineEvent: true,
      lineStyle: {
        color,
        width: 2,
        type: [6, 4],
        shadowBlur: glow ? 10 : 0,
        shadowColor: alpha(color, 0.5),
      },
      emphasis: { disabled: true },
      z: 4,
    });
  }

  const yAxes = axes.options.map((axis, position) => {
    const edge = { ...axis, axisLine: { show: false, onZero: false } };
    return position === 0 && !axes.named && shown[0]
      ? {
          ...edge,
          name: axisTitle(names[shown[0].index], units[shown[0].index]),
          nameTextStyle: { color: theme.secondary, fontSize: 11, align: "left" },
        }
      : edge;
  });
  const legendNames = shown
    .filter((series) => series.show.in_legend)
    .map((series) => names[series.index] ?? series.entity);
  const showLegend =
    config.show.legend ??
    (legendNames.length > 1 || shown.some(({ show }) => show.hidden_by_default));

  const tooltip = (params: ItemParams): string => {
    const id = params.seriesId ?? "";
    const trend = id.endsWith(TREND);
    const series = byId.get(trend ? id.slice(0, -TREND.length) : id);
    if (!series) return "";
    const index = series.index;
    const color = colors[index] ?? theme.primary;
    const name = names[index] ?? series.entity;
    const fit = fits.get(series.id);
    if (trend && fit) {
      const unit =
        units[index] && units[xIndex]
          ? `${units[index]}/${units[xIndex]}`
          : units[index];
      return (
        tooltipTitle(`${t("trend")}: ${name}`) +
        tooltipRow(color, t("slope"), withUnit(fmt.number(fit.slope), unit)) +
        tooltipRow("transparent", "R²", fmt.number(fit.r2, 2))
      );
    }
    const value = params.value as Pair | undefined;
    if (!value) return "";
    const [x, y, at] = value;
    return (
      tooltipTitle(fmt.dateTime(at)) +
      tooltipRow(
        colors[xIndex] ?? theme.primary,
        names[xIndex] ?? xSeries.entity,
        formatSeriesValue(context, xIndex, x),
      ) +
      tooltipRow(
        series.thresholds.length ? thresholdColor(context, series, y, color) : color,
        name,
        formatSeriesValue(context, index, y),
      )
    );
  };

  return {
    ...baseOption(context),
    grid: {
      left: 6,
      right: 10,
      top: (showLegend ? 32 : 10) + 18,
      bottom: 26,
    },
    xAxis: {
      type: "value",
      scale: true,
      name: axisTitle(names[xIndex], units[xIndex]),
      nameLocation: "middle",
      nameGap: 26,
      nameTextStyle: { color: theme.secondary, fontSize: 11 },
      splitNumber: 5,
      axisLabel: {
        color: theme.secondary,
        fontSize: 11,
        formatter: (value: number) => fmt.compact(value),
      },
      axisLine: {
        show: true,
        onZero: false,
        lineStyle: { color: alpha(theme.divider, 0.9) },
      },
      axisTick: { show: false },
      splitLine: {
        show: config.show.gridLines,
        lineStyle: { color: alpha(theme.divider, 0.8), type: [3, 4] },
      },
    },
    yAxis: yAxes,
    series: list,
    visualMap: visualMaps,
    legend: { ...legendOption(context, legendNames), show: showLegend },
    tooltip: { ...tooltipStyle(theme), trigger: "item", formatter: tooltip },
  };
};
