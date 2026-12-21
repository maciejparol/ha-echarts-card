import { graphic } from "echarts/core";
import { groupBy, reduce } from "../data/aggregate";
import { extent } from "../data/stats";
import { language } from "../format";
import { firstWeekday } from "../ha";
import { startOf } from "../span";
import { alpha, readableOn } from "../theme";
import type { Func, Point, Series } from "../types";
import {
  baseOption,
  formatSeriesValue,
  thresholdPieces,
  tooltipRow,
  tooltipStyle,
  tooltipTitle,
  visible,
  type BuildContext,
  type Json,
} from "./common";
import { timeAxis } from "./timeseries";

const HOUR = 3_600_000;

export const dateKey = (at: number): string => {
  const date = new Date(at);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const bucketize = <K>(points: readonly Point[], key: (at: number) => K, func: Func) => {
  const groups = new Map<K, number[]>();
  for (const [at, value] of points) {
    if (value === null) continue;
    const name = key(at);
    const values = groups.get(name);
    if (values) values.push(value);
    else groups.set(name, [value]);
  }
  return new Map([...groups].map(([name, values]) => [name, reduce(values, func)]));
};

const weighed = (
  { span, now }: BuildContext,
  points: Point[],
  func: Func,
  ms: number,
): Point[] =>
  func === "time_avg"
    ? groupBy(points, {
        func,
        duration: { months: 0, ms },
        fill: "null",
        start: startOf(span.start, "day"),
        end: span.end,
        now,
      })
    : points;

const visualMap = (
  context: BuildContext,
  series: Series,
  color: string,
  values: number[],
): Json => {
  const { theme, fmt } = context;
  const common = {
    orient: "horizontal",
    left: "center",
    bottom: 0,
    itemWidth: 10,
    itemHeight: 110,
    textStyle: { color: theme.secondary, fontSize: 10 },
    seriesIndex: 0,
  };
  if (series.thresholds.length) {
    return {
      ...common,
      type: "piecewise",
      itemWidth: 12,
      itemHeight: 8,
      itemGap: 6,
      pieces: thresholdPieces(context, series),
    };
  }
  const [min, max] = extent(values) ?? [0, 1];
  return {
    ...common,
    type: "continuous",
    min,
    max: max > min ? max : min + 1,
    calculable: false,
    text: [
      formatSeriesValue(context, series.index, max),
      formatSeriesValue(context, series.index, min),
    ],
    formatter: (value: number) => fmt.compact(value, context.decimals[series.index]),
    inRange: {
      color: [alpha(color, theme.dark ? 0.12 : 0.08), alpha(color, 0.5), color],
    },
  };
};

const empty = (context: BuildContext): Json => ({ ...baseOption(context), series: [] });

const onlySeries = (context: BuildContext): Series | undefined => {
  const [series, ...rest] = visible(context);
  if (rest.length) {
    throw new Error(
      `${context.config.chartType} draws one series; give ${rest.map((other) => other.entity).join(", ")} a card of its own, or leave it out of the chart with show: { in_chart: false }`,
    );
  }
  return series;
};

export const buildHeatmap = (context: BuildContext): Json => {
  const { data, colors, names, theme, fmt, span } = context;
  const series = onlySeries(context);
  const computed = series && data[series.index];
  if (!series || !computed) return empty(context);
  const color = colors[series.index] ?? theme.primary;
  const func = series.aggregate ?? series.groupBy?.func ?? "avg";

  const days: number[] = [];
  for (
    let day = startOf(span.start, "day");
    day < span.end;
    day = startOf(day + 26 * HOUR, "day")
  ) {
    days.push(day);
  }
  const rowOf = new Map(days.map((day, row) => [dateKey(day), row]));
  const cells = bucketize(
    weighed(context, computed.points, func, HOUR),
    (at) => `${dateKey(at)}|${new Date(at).getHours()}`,
    func,
  );
  const cellData: [number, number, number][] = [];
  for (const [key, value] of cells) {
    const [day = "", hour = "0"] = key.split("|");
    const row = rowOf.get(day);
    if (row !== undefined && value !== null) cellData.push([Number(hour), row, value]);
  }
  const hourLabels = Array.from({ length: 24 }, (_, hour) =>
    fmt.time(new Date(2026, 0, 5, hour).getTime()),
  );

  return {
    ...baseOption(context),
    grid: { left: 6, right: 6, top: 6, bottom: 56 },
    xAxis: {
      type: "category",
      data: hourLabels,
      splitArea: { show: false },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: theme.secondary, fontSize: 10, hideOverlap: true },
    },
    yAxis: {
      type: "category",
      data: days.map((day) => `${fmt.weekday(day)} ${fmt.date(day)}`),
      inverse: true,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: theme.secondary, fontSize: 10 },
    },
    visualMap: visualMap(
      context,
      series,
      color,
      cellData.map((cell) => cell[2]),
    ),
    tooltip: {
      ...tooltipStyle(theme),
      trigger: "item",
      formatter: (params: { value?: [number, number, number] }) => {
        const [hour = 0, row = 0, value = null] = params.value ?? [];
        const day = days[row] ?? span.start;
        const from = new Date(day).setHours(hour);
        return (
          tooltipTitle(
            `${fmt.weekday(from)} ${fmt.date(from)}, ${fmt.time(from)}–${fmt.time(from + HOUR)}`,
          ) +
          tooltipRow(
            color,
            names[series.index] ?? series.entity,
            formatSeriesValue(context, series.index, value),
          )
        );
      },
    },
    series: [
      {
        id: series.id,
        type: "heatmap",
        data: cellData,
        itemStyle: { borderRadius: 4, borderColor: theme.background, borderWidth: 2 },
        emphasis: {
          itemStyle: {
            shadowBlur: 12,
            shadowColor: alpha(color, 0.7),
            borderColor: color,
          },
        },
        progressive: 0,
      },
    ],
  };
};

export const buildCalendar = (context: BuildContext): Json => {
  const { data, colors, names, theme, fmt, span } = context;
  const series = onlySeries(context);
  const computed = series && data[series.index];
  if (!series || !computed) return empty(context);
  const color = colors[series.index] ?? theme.primary;
  const func = series.aggregate ?? series.groupBy?.func ?? "sum";
  const days = bucketize(
    weighed(context, computed.points, func, 24 * HOUR),
    dateKey,
    func,
  );
  const cellData = [...days].flatMap(([day, value]): [string, number][] =>
    value === null ? [] : [[day, value]],
  );
  const lang = language(context.hass);
  const months = new Intl.DateTimeFormat(lang, { month: "short" });
  const weekdays = new Intl.DateTimeFormat(lang, { weekday: "narrow" });

  return {
    ...baseOption(context),
    calendar: {
      range: [dateKey(span.start), dateKey(span.end - 1)],
      top: 22,
      left: 26,
      right: 6,
      bottom: 34,
      cellSize: ["auto", "auto"],
      orient: "horizontal",
      splitLine: { show: false },
      itemStyle: {
        color: alpha(theme.divider, theme.dark ? 0.35 : 0.45),
        borderColor: theme.background,
        borderWidth: 3,
      },
      yearLabel: { show: false },
      monthLabel: {
        color: theme.secondary,
        fontSize: 10,
        nameMap: Array.from({ length: 12 }, (_, month) =>
          months.format(new Date(2026, month, 1)),
        ),
      },
      dayLabel: {
        color: theme.secondary,
        fontSize: 9,
        firstDay: firstWeekday(context.hass),
        nameMap: Array.from({ length: 7 }, (_, day) =>
          weekdays.format(new Date(2026, 0, 4 + day)),
        ),
      },
    },
    visualMap: visualMap(
      context,
      series,
      color,
      cellData.map((cell) => cell[1]),
    ),
    tooltip: {
      ...tooltipStyle(theme),
      trigger: "item",
      formatter: (params: { value?: [string, number] }) => {
        const [day, value = null] = params.value ?? [];
        if (!day) return "";
        const at = new Date(`${day}T12:00:00`).getTime();
        return (
          tooltipTitle(`${fmt.weekday(at)} ${fmt.date(at)}`) +
          tooltipRow(
            color,
            names[series.index] ?? series.entity,
            formatSeriesValue(context, series.index, value),
          )
        );
      },
    },
    series: [
      {
        id: series.id,
        type: "heatmap",
        coordinateSystem: "calendar",
        data: cellData,
        itemStyle: { borderRadius: 3, borderColor: theme.background, borderWidth: 3 },
        emphasis: {
          itemStyle: { shadowBlur: 10, shadowColor: alpha(color, 0.7) },
        },
      },
    ],
  };
};

export const ACTIVE = new Set([
  "on",
  "open",
  "opening",
  "home",
  "playing",
  "heat",
  "heating",
  "cool",
  "cooling",
  "detected",
  "active",
  "unlocked",
  "charging",
  "running",
]);
const INACTIVE = new Set([
  "off",
  "closed",
  "closing",
  "not_home",
  "away",
  "idle",
  "paused",
  "standby",
  "clear",
  "locked",
  "docked",
  "stopped",
]);
const MISSING = new Set(["unavailable", "unknown"]);

const hash = (text: string): number => {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
};

const stateColor = (context: BuildContext, series: Series, state: string): string => {
  const own = series.stateColors[state];
  if (own) return context.resolve(own);
  const color = context.colors[series.index] ?? context.theme.primary;
  if (ACTIVE.has(state)) return color;
  if (INACTIVE.has(state)) return alpha(context.theme.secondary, 0.22);
  if (MISSING.has(state)) return alpha(context.theme.divider, 0.5);
  const palette = context.theme.palette;
  return palette[hash(state) % palette.length] ?? color;
};

interface Segment {
  value: [number, number, number];
  state: string;
  label: string;
  color: string;
  entity: string;
}

interface RenderParams {
  dataIndex: number;
  coordSys: { x: number; y: number; width: number; height: number };
}

interface RenderApi {
  coord(value: number[]): number[];
  size(value: number[]): number[];
}

export const segments = (context: BuildContext): Segment[] => {
  const { data, hass, span, now } = context;
  const until = Math.min(now, span.end);
  const result: Segment[] = [];
  visible(context).forEach((series, row) => {
    const states = data[series.index]?.states ?? [];
    const entity = hass.states[series.entity];
    for (let index = 0; index < states.length; index++) {
      const state = states[index];
      if (!state) continue;
      let next = index + 1;
      while (states[next]?.s === state.s) next += 1;
      const from = Math.max(state.t, span.start);
      const to = Math.min(states[next]?.t ?? until, span.end);
      index = next - 1;
      if (to <= from) continue;
      result.push({
        value: [row, from, to],
        state: state.s,
        label:
          entity && hass.formatEntityState && !series.attribute && !series.transform
            ? hass.formatEntityState(entity, state.s)
            : state.s,
        color: stateColor(context, series, state.s),
        entity: series.entity,
      });
    }
  });
  return result;
};

export const buildTimeline = (context: BuildContext): Json => {
  const { theme, fmt, names, t } = context;
  const shown = visible(context);
  const items = segments(context);

  return {
    ...baseOption(context),
    grid: { left: 6, right: 6, top: 4, bottom: 4 },
    xAxis: {
      ...timeAxis(context),
      axisPointer: {
        show: true,
        type: "line",
        triggerTooltip: false,
        label: { show: false },
        lineStyle: { color: alpha(theme.secondary, 0.6), type: [4, 4] },
      },
    },
    yAxis: {
      type: "category",
      data: shown.map((series) => names[series.index] ?? series.entity),
      inverse: true,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: theme.secondary, fontSize: 12 },
    },
    tooltip: {
      ...tooltipStyle(theme),
      trigger: "item",
      formatter: (params: { dataIndex?: number }) => {
        const item = items[params.dataIndex ?? -1];
        if (!item) return "";
        const [row, from, to] = item.value;
        const series = shown[row];
        return (
          tooltipTitle(series ? (names[series.index] ?? series.entity) : "") +
          tooltipRow(item.color, item.label, `${fmt.time(from)}–${fmt.time(to)}`) +
          tooltipRow("transparent", t("duration"), fmt.duration(to - from))
        );
      },
    },
    series: [
      {
        id: "timeline",
        type: "custom",
        encode: { x: [1, 2], y: 0 },
        data: items.map((item) => ({
          value: item.value,
          name: item.label,
          entity: item.entity,
        })),
        renderItem: (params: RenderParams, api: RenderApi) => {
          const item = items[params.dataIndex];
          if (!item) return null;
          const [row, from, to] = item.value;
          const [x0 = 0, y = 0] = api.coord([from, row]);
          const [x1 = 0] = api.coord([to, row]);
          const height = (api.size([0, 1])[1] ?? 20) * 0.64;
          const rect = graphic.clipRectByRect(
            { x: x0, y: y - height / 2, width: x1 - x0, height },
            params.coordSys,
          );
          if (!rect) return null;
          const fits = rect.width > item.label.length * 6.5 + 14;
          return {
            type: "rect",
            transition: ["shape"],
            shape: { ...rect, r: Math.min(6, height / 2) },
            style: { fill: item.color },
            emphasis: {
              style: { shadowBlur: 10, shadowColor: alpha(item.color, 0.8) },
            },
            textContent: fits
              ? {
                  style: {
                    text: item.label,
                    fill: readableOn(item.color, theme),
                    fontSize: 11,
                    fontWeight: 500,
                  },
                }
              : undefined,
            textConfig: fits ? { position: "inside" } : undefined,
          };
        },
      },
    ],
  };
};
