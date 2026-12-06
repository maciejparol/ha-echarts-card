// Loading a series' data, and turning it into what a chart draws.
import type { HassEntity, HomeAssistant } from "../ha";
import type { Span } from "../span";
import type { ChartType, Point, Series, StatPeriod, Statistics } from "../types";
import { boxesOf, groupBy, reduce, valuesOf, type Box } from "./aggregate";
import { startOf } from "../span";
import { valueAt } from "./stats";
import {
  fetchHistory,
  fetchStatistics,
  statisticPoints,
  statisticTime,
  toNumber,
  type RawState,
  type StatisticRow,
} from "./history";

const DAY = 86_400_000;

/** What was loaded for a series. */
export type Source =
  | { kind: "history"; states: RawState[] }
  | { kind: "points"; points: Point[] }
  | { kind: "band"; lower: Point[]; upper: Point[] }
  | { kind: "boxes"; boxes: Box[] }
  | { kind: "attribute" }
  /** Only the current state is shown, which needs no history. */
  | { kind: "state" };

/** A series ready to draw, within the chart's window. */
export interface Computed {
  points: Point[];
  /** The upper edge of a band; `points` is the lower one. */
  upper?: Point[];
  boxes?: Box[];
  step?: number;
  /** The states as text, for state timelines. */
  states?: RawState[];
  extended?: boolean;
  /** The single value: the aggregate when configured, otherwise the latest. */
  value: number | null;
  /** The first value in the window, for the trend in the header. */
  first: number | null;
}

const SINGLE_VALUE: ReadonlySet<ChartType> = new Set([
  "pie",
  "donut",
  "rose",
  "gauge",
  "radar",
  "sankey",
  "treemap",
  "sunburst",
]);

const TEXT: ReadonlySet<ChartType> = new Set(["timeline", "wind_rose"]);

/** Statistics to load: as configured, or chosen for heatmaps and calendars. */
export const statisticsFor = (
  series: Series,
  hass: HomeAssistant,
  chartType: ChartType,
  suited?: StatPeriod,
): Statistics | undefined => {
  const auto =
    chartType === "heatmap" || chartType === "calendar" || chartType === "xy";
  const wanted: Partial<Statistics> | undefined =
    series.statistics ?? (auto && !series.attribute ? {} : undefined);
  if (!wanted || series.generator || series.role === "mark_area") return undefined;
  const stateClass = hass.states[series.entity]?.attributes.state_class;
  const total = stateClass === "total" || stateClass === "total_increasing";
  return {
    type: wanted.type ?? (total ? "change" : "mean"),
    period:
      wanted.period ??
      (chartType === "calendar" || series.type === "boxplot"
        ? "day"
        : chartType === "line" && suited
          ? suited
          : "hour"),
    align: wanted.align ?? "start",
  };
};

const time = (value: unknown): number => {
  if (typeof value === "number") return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string") return Date.parse(value);
  return Number.NaN;
};

/** Reads what a data generator returned: [time, value] pairs or {x, y} objects. */
export const generatedPoints = (output: unknown): Point[] => {
  if (!Array.isArray(output)) {
    throw new Error("A data_generator must return a list of [time, value] pairs");
  }
  const points: Point[] = [];
  for (const item of output as unknown[]) {
    let at = Number.NaN;
    let value: unknown = null;
    if (Array.isArray(item)) {
      const pair = item as unknown[];
      at = time(pair[0]);
      value = pair[1];
    } else if (item && typeof item === "object") {
      const xy = item as { x?: unknown; y?: unknown };
      at = time(xy.x);
      value = xy.y;
    }
    if (!Number.isNaN(at)) points.push([at, toNumber(value)]);
  }
  return points.sort((a, b) => a[0] - b[0]);
};

const shiftPoints = (points: Point[], by: number): Point[] =>
  by ? points.map(([at, value]): Point => [at + by, value]) : points;

const TIME_KEYS = [
  "start",
  "startsAt",
  "start_time",
  "period_start",
  "datetime",
  "time",
  "from",
  "date",
  "x",
];
const VALUE_KEYS = ["value", "price", "total", "pv_estimate", "energy", "power", "y"];

const pointTime = (value: unknown): number => {
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  return time(value);
};

const keyOf = (
  item: Record<string, unknown>,
  own: string | undefined,
  known: readonly string[],
): string | undefined => own ?? known.find((key) => key in item);

export const attributePoints = (
  raw: unknown,
  keys: { time?: string; value?: string } = {},
): Point[] => {
  const points: Point[] = [];
  const add = (at: unknown, value: unknown) => {
    const when = pointTime(at);
    if (!Number.isNaN(when)) points.push([when, toNumber(value)]);
  };
  if (Array.isArray(raw)) {
    for (const item of raw as unknown[]) {
      if (Array.isArray(item)) {
        add((item as unknown[])[0], (item as unknown[])[1]);
      } else if (item && typeof item === "object") {
        const entry = item as Record<string, unknown>;
        const timeKey = keyOf(entry, keys.time, TIME_KEYS);
        const valueKey = keyOf(entry, keys.value, VALUE_KEYS);
        if (timeKey && valueKey) add(entry[timeKey], entry[valueKey]);
      }
    }
  } else if (raw && typeof raw === "object") {
    for (const [at, value] of Object.entries(raw)) add(at, value);
  }
  return points.sort((a, b) => a[0] - b[0]);
};

const stepOf = (points: readonly Point[]): number | undefined => {
  let step = Infinity;
  for (let index = 1; index < points.length; index++) {
    const gap = (points[index]?.[0] ?? 0) - (points[index - 1]?.[0] ?? 0);
    if (gap > 0 && gap < step) step = gap;
  }
  return Number.isFinite(step) ? step : undefined;
};

/** Loads a series for a window, moved back by the series' offset and shifted forward. */
export const loadSeries = async (
  hass: HomeAssistant,
  series: Series,
  span: Span,
  chartType: ChartType,
  suited?: StatPeriod,
): Promise<Source> => {
  const from = span.start + series.offsetMs;
  const to = span.end + series.offsetMs;
  const shift = -series.offsetMs;

  if (series.dataAttribute) return { kind: "attribute" };

  if (series.generator) {
    const output = await series.generator(
      hass.states[series.entity],
      new Date(from),
      new Date(to),
      hass,
      series,
    );
    return { kind: "points", points: shiftPoints(generatedPoints(output), shift) };
  }

  const statistics = statisticsFor(series, hass, chartType, suited);
  if (statistics) {
    if (series.type === "band") {
      const rows = await fetchStatistics(
        hass,
        series.entity,
        from,
        to,
        statistics.period,
        ["min", "max"],
      );
      return {
        kind: "band",
        lower: shiftPoints(statisticPoints(rows, "min", statistics.align), shift),
        upper: shiftPoints(statisticPoints(rows, "max", statistics.align), shift),
      };
    }
    if (series.type === "boxplot") {
      const rows = await fetchStatistics(
        hass,
        series.entity,
        from,
        to,
        statistics.period,
        ["min", "mean", "max"],
      );
      return { kind: "boxes", boxes: statisticBoxes(rows, shift) };
    }
    const rows = await fetchStatistics(
      hass,
      series.entity,
      from,
      to,
      statistics.period,
      [statistics.type],
    );
    // Heatmaps and calendars fall back to the history of entities without statistics.
    if (rows.length > 0 || series.statistics) {
      const points = statisticPoints(rows, statistics.type, statistics.align);
      return { kind: "points", points: shiftPoints(points, shift) };
    }
  }

  if (
    SINGLE_VALUE.has(chartType) &&
    (series.aggregate ?? "last") === "last" &&
    !series.groupBy &&
    series.offsetMs === 0
  ) {
    return { kind: "state" };
  }

  const states = await fetchHistory(
    hass,
    series.entity,
    from,
    to,
    series.attribute !== undefined,
  );
  return {
    kind: "history",
    states: shift ? states.map((state) => ({ ...state, t: state.t + shift })) : states,
  };
};

/** The raw value of a state or of the series' attribute, before the transform. */
const rawValue = (
  series: Series,
  state: string,
  attributes?: Record<string, unknown>,
) => (series.attribute === undefined ? state : attributes?.[series.attribute]);

/** A value after the series' transform and inversion. */
export const finalValue = (
  series: Series,
  raw: unknown,
  hass: HomeAssistant,
  entity: HassEntity | undefined,
): number | null => {
  const value = toNumber(series.transform ? series.transform(raw, hass, entity) : raw);
  return value !== null && series.invert ? -value : value;
};

/** The current value of a series, from the live state. */
export const currentValue = (series: Series, hass: HomeAssistant): number | null => {
  const entity = hass.states[series.entity];
  if (!entity) return null;
  return finalValue(
    series,
    rawValue(series, entity.state, entity.attributes),
    hass,
    entity,
  );
};

/** Keeps the points in a window; the last one before it is moved to its start. */
export const clip = (points: readonly Point[], start: number, end: number): Point[] => {
  let before: Point | undefined;
  const inside: Point[] = [];
  for (const point of points) {
    if (point[0] < start) before = point;
    else if (point[0] <= end) inside.push(point);
  }
  if (before && (inside[0]?.[0] ?? Infinity) > start)
    inside.unshift([start, before[1]]);
  return inside;
};

const lastValue = (points: readonly Point[]): number | null => {
  for (let index = points.length - 1; index >= 0; index--) {
    const value = points[index]?.[1];
    if (value !== null && value !== undefined) return value;
  }
  return null;
};

const firstValue = (points: readonly Point[]): number | null => {
  for (const [, value] of points) if (value !== null) return value;
  return null;
};

export interface ComputeContext {
  hass: HomeAssistant;
  start: number;
  end: number;
  now: number;
  chartType: ChartType;
}

/** Turns what was loaded into the points, the value and the states a chart draws. */
export const computeSeries = (
  series: Series,
  source: Source,
  context: ComputeContext,
): Computed => {
  const { hass, start, end, now, chartType } = context;
  const entity = hass.states[series.entity];

  if (source.kind === "state") {
    const value = currentValue(series, hass);
    return { points: value === null ? [] : [[now, value]], value, first: value };
  }

  if (source.kind === "band") {
    const lower = clip(source.lower, start, end);
    const upper = clip(source.upper, start, end);
    const mid = lastValue(upper);
    return { points: lower, upper, value: mid, first: firstValue(upper) };
  }

  if (source.kind === "attribute") {
    const attributes = entity?.attributes ?? {};
    const seen = new Set<number>();
    const points = (series.dataAttribute ?? [])
      .flatMap((name) => attributePoints(attributes[name], series.dataKeys))
      .sort((a, b) => a[0] - b[0])
      .filter(([at]) => !seen.has(at) && seen.add(at))
      .map(([at, raw]): Point => [
        at - series.offsetMs,
        raw === null ? null : finalValue(series, raw, hass, entity),
      ]);
    const step = stepOf(points);
    const shown = points.filter(([at]) => at + (step ?? 0) > start && at <= end);
    const current = valueAt(shown, now);
    const value = series.aggregate
      ? reduce(valuesOf(shown), series.aggregate)
      : (current ?? lastValue(shown));
    return { points: shown, step, value, first: firstValue(shown) };
  }

  if (source.kind === "boxes") {
    const boxes = source.boxes.filter((box) => box.end > start && box.start < end);
    return boxSeries(series, boxes);
  }

  let points: Point[];
  let states: RawState[] | undefined;
  let extended = false;
  if (source.kind === "history") {
    points = source.states.map((state): Point => [
      state.t,
      finalValue(series, rawValue(series, state.s, state.a), hass, entity),
    ]);
    if (TEXT.has(chartType) || series.role === "mark_area") {
      states = source.states.map((state) => {
        const raw = rawValue(series, state.s, state.a);
        const shown = series.transform ? series.transform(raw, hass, entity) : raw;
        return { t: state.t, s: typeof shown === "string" ? shown : String(shown) };
      });
    }
  } else {
    points = source.points.map(([at, value]): Point => {
      if (value === null || (!series.transform && !series.invert)) return [at, value];
      return [at, finalValue(series, value, hass, entity)];
    });
  }

  if (series.type === "boxplot") {
    const anchor = startOf(start, "day");
    return boxSeries(
      series,
      boxesOf(clip(points, start, end), series.groupBy?.durationMs ?? DAY, anchor),
    );
  }

  if (series.groupBy) {
    points = groupBy(points, { ...series.groupBy, start, end });
  } else {
    points = clip(points, start, end);
    const line = series.type === "line" || series.type === "area";
    const target = series.extendTo === "end" ? end : Math.min(now, end);
    const last = points[points.length - 1];
    if (
      source.kind === "history" &&
      line &&
      series.extendTo !== false &&
      last &&
      last[1] !== null &&
      last[0] < target
    ) {
      points.push([target, last[1]]);
      extended = true;
    }
  }

  const value = series.aggregate
    ? reduce(valuesOf(points), series.aggregate)
    : lastValue(points);
  return {
    points,
    states,
    value,
    first: firstValue(points),
    ...(extended ? { extended } : {}),
  };
};

const boxSeries = (series: Series, boxes: Box[]): Computed => {
  const points = boxes.map((box): Point => [box.start, box.median]);
  const value = series.aggregate
    ? reduce(valuesOf(points), series.aggregate)
    : lastValue(points);
  return { points, boxes, value, first: firstValue(points) };
};

const statisticBoxes = (rows: readonly StatisticRow[], shift: number): Box[] =>
  rows.flatMap((row): Box[] => {
    const { min, mean, max } = row;
    if (typeof min !== "number" || typeof max !== "number") return [];
    return [
      {
        start: statisticTime(row, "start") + shift,
        end: statisticTime(row, "end") + shift,
        min,
        q1: null,
        median: typeof mean === "number" ? mean : (min + max) / 2,
        q3: null,
        max,
      },
    ];
  });

/** When a series' data were recorded, to tell which state is newer. */
export const stateTime = (entity: HassEntity): number =>
  Date.parse(entity.last_updated);
