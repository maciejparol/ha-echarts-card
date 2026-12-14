import { color as zcolor } from "echarts/core";
import { valueAt } from "../data/stats";
import { alpha } from "../theme";
import type { Point } from "../types";
import {
  baseOption,
  legendOption,
  tooltipRow,
  tooltipStyle,
  tooltipTitle,
  visible,
  type BuildContext,
  type Json,
} from "./common";
import { bandsOf, type Band } from "./distribution";
import { niceCeil } from "./single";

const COMPASS = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
];
const SECTOR = 360 / COMPASS.length;
const UNDER_SCALE = ["N", "NNW"].map((point) => COMPASS.indexOf(point));
const UNDER_INNER_SCALE = COMPASS.indexOf("NW");
const SCALE_ROOM = 0.13;
const RAMP = ["#06B6D4", "#3B82F6", "#8B5CF6", "#EC4899", "#EF4444"];
const SPEED_BANDS = 5;

export const bearing = (value: unknown): number | null => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? ((value % 360) + 360) % 360 : null;
  }
  if (typeof value !== "string") return null;
  const text = value.trim().toUpperCase();
  const point = COMPASS.indexOf(text);
  if (point >= 0) return point * SECTOR;
  return text === "" ? null : bearing(Number(text));
};

export const sectorOf = (degrees: number): number =>
  Math.round(degrees / SECTOR) % COMPASS.length;

const directions = (context: BuildContext, index: number): Point[] => {
  const computed = context.data[index];
  if (computed?.states) {
    return computed.states.map((state): Point => [state.t, bearing(state.s)]);
  }
  return (computed?.points ?? []).map(([at, value]): Point => [at, bearing(value)]);
};

interface Gust {
  sector: number;
  speed: number | null;
  ms: number;
}

export const gusts = (
  direction: readonly Point[],
  speed: readonly Point[] | undefined,
  end: number,
): Gust[] => {
  const times = [
    ...new Set(
      [...direction, ...(speed ?? [])].map(([at]) => at).filter((at) => at < end),
    ),
  ].sort((a, b) => a - b);
  const result: Gust[] = [];
  times.forEach((at, position) => {
    const ms = Math.min(times[position + 1] ?? end, end) - at;
    const degrees = valueAt(direction, at);
    if (ms <= 0 || degrees === null) return;
    const value = speed ? valueAt(speed, at) : null;
    if (speed && value === null) return;
    result.push({ sector: sectorOf(degrees), speed: value, ms });
  });
  return result;
};

const autoBands = (context: BuildContext, index: number, top: number): Band[] => {
  const { fmt } = context;
  const step = niceCeil(Math.max(top, 1) / SPEED_BANDS);
  return Array.from({ length: SPEED_BANDS }, (_, band): Band => {
    const from = band * step;
    const last = band === SPEED_BANDS - 1;
    return {
      from: band === 0 ? undefined : from,
      to: last ? undefined : from + step,
      color: zcolor.lerp(band / (SPEED_BANDS - 1), RAMP),
      label: last
        ? `≥ ${fmt.value(from, context.units[index])}`
        : `${fmt.number(from)}–${fmt.number(from + step)}`,
    };
  });
};

const bandIndex = (bands: Band[], speed: number): number => {
  let found = 0;
  bands.forEach((band, index) => {
    if (band.from !== undefined && speed >= band.from) found = index;
  });
  return found;
};

interface SectorItem {
  value: number;
  ms: number;
}

export const buildWindRose = (context: BuildContext): Json => {
  const { config, colors, names, theme, fmt } = context;
  const [direction, speed] = visible(context);
  if (!direction) return { ...baseOption(context), series: [] };
  const end = Math.min(context.now, context.span.end);
  const items = gusts(
    directions(context, direction.index),
    speed ? (context.data[speed.index]?.points ?? []) : undefined,
    end,
  );
  const total = items.reduce((sum, item) => sum + item.ms, 0);
  const top = Math.max(0, ...items.map((item) => item.speed ?? 0));
  const bands: Band[] = speed
    ? speed.thresholds.length
      ? bandsOf(context, speed)
      : autoBands(context, speed.index, top)
    : [
        {
          color: colors[direction.index] ?? theme.primary,
          label: names[direction.index] ?? direction.entity,
        },
      ];
  const time = bands.map(() => new Array<number>(COMPASS.length).fill(0));
  for (const item of items) {
    const band = item.speed === null ? 0 : bandIndex(bands, item.speed);
    const row = time[band];
    if (row) row[item.sector] = (row[item.sector] ?? 0) + item.ms;
  }
  const showLegend = config.show.legend ?? bands.length > 1;
  const shareOf = (sector: number) =>
    total ? time.reduce((sum, row) => sum + (row[sector] ?? 0), 0) / total : 0;
  const longest = Math.max(0, ...COMPASS.map((_, sector) => shareOf(sector)));
  const room = longest * SCALE_ROOM;
  const under = Math.max(0, ...UNDER_SCALE.map(shareOf));
  const underInner = Math.max(under, shareOf(UNDER_INNER_SCALE));
  const clear = (value: number) =>
    value > (value * 2 <= longest ? underInner : under) + room;

  return {
    ...baseOption(context),
    legend: {
      ...legendOption(
        context,
        bands.map((band) => band.label),
      ),
      show: showLegend,
    },
    polar: {
      center: ["50%", showLegend ? "56%" : "50%"],
      radius: ["6%", showLegend ? "72%" : "80%"],
    },
    angleAxis: {
      type: "category",
      data: COMPASS,
      startAngle: 90 + SECTOR / 2,
      clockwise: true,
      boundaryGap: true,
      axisLine: { lineStyle: { color: alpha(theme.divider, 0.9) } },
      axisTick: { show: false },
      axisLabel: {
        color: theme.secondary,
        fontSize: 10,
        formatter: (name: string) => (name.length === 1 ? `{strong|${name}}` : name),
        rich: { strong: { color: theme.text, fontWeight: 700, fontSize: 12 } },
      },
      splitLine: {
        show: config.show.gridLines,
        lineStyle: { color: alpha(theme.divider, 0.6), type: [3, 4] },
      },
    },
    radiusAxis: {
      type: "value",
      min: 0,
      splitNumber: 3,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: theme.secondary,
        fontSize: 9,
        verticalAlign: "top",
        formatter: (value: number) => (clear(value) ? fmt.percent(value) : ""),
      },
      splitLine: {
        show: config.show.gridLines,
        lineStyle: { color: alpha(theme.divider, 0.7), type: [3, 4] },
      },
    },
    series: bands.map((band, position): Json => ({
      id: `${direction.id}-${position}`,
      name: band.label,
      type: "bar",
      coordinateSystem: "polar",
      stack: "wind",
      barCategoryGap: "12%",
      itemStyle: {
        color: band.color,
        borderColor: theme.background,
        borderWidth: 1,
        borderRadius: 3,
      },
      emphasis: { focus: "series" },
      data: (time[position] ?? []).map((ms): SectorItem => ({
        value: total ? ms / total : 0,
        ms,
      })),
    })),
    tooltip: {
      ...tooltipStyle(theme),
      trigger: "item",
      formatter: (params: {
        dataIndex?: number;
        seriesName?: string;
        color?: string;
        data?: SectorItem;
      }) =>
        tooltipTitle(COMPASS[params.dataIndex ?? 0] ?? "") +
        tooltipRow(
          typeof params.color === "string" ? params.color : theme.primary,
          params.seriesName ?? "",
          `${fmt.percent(params.data?.value ?? 0)} · ${fmt.duration(params.data?.ms ?? 0)}`,
        ),
    },
  };
};
