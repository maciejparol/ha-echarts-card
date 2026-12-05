// Picks the builder for the chart type, then merges the user's own ECharts options.
import { deepMerge, evaluate } from "../merge";
import type { ChartType } from "../types";
import type { BuildContext, Json } from "./common";
import { buildHistogram, buildTimeInRange } from "./distribution";
import { buildSunburst, buildTreemap } from "./hierarchy";
import { buildCalendar, buildHeatmap, buildTimeline } from "./grid";
import { buildGauge, buildPie, buildRadar, buildSankey } from "./single";
import { buildTimeseries } from "./timeseries";
import { buildWindRose } from "./wind";
import { buildXY } from "./xy";

export type { BuildContext } from "./common";

const BUILDERS: Readonly<Record<ChartType, (context: BuildContext) => Json>> = {
  line: buildTimeseries,
  pie: buildPie,
  donut: buildPie,
  rose: buildPie,
  gauge: buildGauge,
  radar: buildRadar,
  heatmap: buildHeatmap,
  calendar: buildCalendar,
  timeline: buildTimeline,
  sankey: buildSankey,
  xy: buildXY,
  histogram: buildHistogram,
  time_in_range: buildTimeInRange,
  wind_rose: buildWindRose,
  treemap: buildTreemap,
  sunburst: buildSunburst,
};

/** Merges each series' `echarts` options into the ECharts series with its id. */
const withSeriesOptions = (option: Json, context: BuildContext): Json => {
  const own = new Map(
    context.config.series.flatMap((series) =>
      series.echarts ? [[series.id, evaluate(series.echarts)] as const] : [],
    ),
  );
  if (own.size === 0 || !Array.isArray(option.series)) return option;
  return {
    ...option,
    series: (option.series as Json[]).map((item) => {
      const extra = typeof item.id === "string" ? own.get(item.id) : undefined;
      return extra === undefined ? item : (deepMerge(item, extra) as Json);
    }),
  };
};

export const buildOption = (context: BuildContext): Json => {
  const option = withSeriesOptions(
    BUILDERS[context.config.chartType](context),
    context,
  );
  const extra = context.config.echartsOptions;
  return extra ? (deepMerge(option, evaluate(extra)) as Json) : option;
};
