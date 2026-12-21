import { firstWeekday, type HassEntity, type HomeAssistant } from "../ha";
import { calendarDuration, isZero, type Duration } from "../duration";
import type { Span } from "../span";
import type {
  ChartType,
  Func,
  Point,
  Series,
  SeriesType,
  StatPeriod,
  StatType,
  Statistics,
} from "../types";
import { boxesOf, groupBy, reduce, summarize, valuesOf, type Box } from "./aggregate";
import { addUnits, move, offsetSpan, shift, startOf } from "../span";
import { loadForecast, type Condition } from "./forecast";
import { valueAt } from "./stats";
import {
  fetchHistory,
  fetchStatistics,
  loadStatistics,
  statisticPoints,
  statisticTime,
  toNumber,
  type RawState,
  type StatisticInfo,
  type StatisticRow,
} from "./history";

const DAY = 86_400_000;
const A_DAY = { months: 0, ms: DAY };

export interface HistorySource {
  kind: "history";
  states: RawState[];
  until?: number;
  points?: Point[];
  pointsOf?: Series;
}

export type Source =
  | HistorySource
  | {
      kind: "points";
      points: Point[];
      filling?: Point;
      grid?: { duration: Duration; adds: boolean };
    }
  | { kind: "formula" }
  | { kind: "band"; lower: Point[]; upper: Point[]; conditions?: Condition[] }
  | { kind: "boxes"; boxes: Box[] }
  | { kind: "forecast"; points: Point[]; conditions?: Condition[] }
  | { kind: "attribute" }
  | { kind: "state" };

export interface Computed {
  points: Point[];
  upper?: Point[];
  boxes?: Box[];
  step?: number;
  states?: RawState[];
  extended?: boolean;
  conditions?: Condition[];
  value: number | null;
  first: number | null;
  soFar?: number | null;
}

export const SINGLE_VALUE: ReadonlySet<ChartType> = new Set([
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

export const statisticsFor = (
  series: Series,
  hass: HomeAssistant,
  chartType: ChartType,
  suited?: StatPeriod,
  info?: StatisticInfo,
): Statistics | undefined => {
  const auto =
    chartType === "heatmap" || chartType === "calendar" || chartType === "xy";
  const wanted: Partial<Statistics> | undefined =
    series.statistics ?? (auto && !series.attribute ? {} : undefined);
  if (series.historyOnly) return undefined;
  if (!wanted || series.generator || series.role === "mark_area") return undefined;
  const stateClass = hass.states[series.entity]?.attributes.state_class;
  const total =
    info?.total ?? (stateClass === "total" || stateClass === "total_increasing");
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

type Shown = (at: number) => number;

const shiftPoints = (points: Point[], shown: Shown | undefined): Point[] =>
  shown ? points.map(([at, value]): Point => [shown(at), value]) : points;

const shownAt = (
  { offset }: Series,
  span: Span,
  period?: StatPeriod,
): Shown | undefined => {
  if (isZero(offset)) return undefined;
  const by = span.start - shift(span.start, offset);
  if (offset.ms % DAY === 0) {
    if (period === "month") return (at) => move(at, offset, -1);
    if (period === "day" || period === "week") {
      const days = Math.round(by / DAY);
      return (at) => addUnits(at, "day", days);
    }
  }
  return (at) => at + by;
};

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

const measured = new WeakMap<Series, Series>();

const asMeasured = (series: Series): Series => {
  if (!series.upper) return series;
  const known = measured.get(series);
  if (known) return known;
  const line: Series = { ...series, type: "line" };
  measured.set(series, line);
  return line;
};

export const loadSeries = async (
  hass: HomeAssistant,
  given: Series,
  span: Span,
  chartType: ChartType,
  suited?: StatPeriod,
  info?: StatisticInfo,
  past = false,
): Promise<Source> => {
  const series = asMeasured(given);
  const { start: from, end: to } = offsetSpan(span, series.offset);
  const shown = shownAt(series, span);

  if (series.formula) return { kind: "formula" };

  if (series.dataAttribute) return { kind: "attribute" };

  if (series.forecast) {
    const { points, lowest, conditions } = await loadForecast(
      hass,
      series,
      series.forecast,
    );
    const icons = series.show.weather_icons
      ? {
          conditions: conditions.map(([at, condition]): Condition => [
            shown ? shown(at) : at,
            condition,
          ]),
        }
      : {};
    return series.type === "band"
      ? {
          kind: "band",
          lower: shiftPoints(lowest, shown),
          upper: shiftPoints(points, shown),
          ...icons,
        }
      : { kind: "forecast", points: shiftPoints(points, shown), ...icons };
  }

  if (series.generator) {
    const output = await series.generator(
      hass.states[series.entity],
      new Date(from),
      new Date(to),
      hass,
      series,
    );
    return { kind: "points", points: shiftPoints(generatedPoints(output), shown) };
  }

  const statistics = statisticsFor(series, hass, chartType, suited, info);
  if (statistics) {
    const shown = shownAt(series, span, statistics.period);
    if (series.type === "band") {
      const rows = await loadStatistics(
        hass,
        series.entity,
        from,
        to,
        statistics.period,
        ["min", "max"],
      );
      return {
        kind: "band",
        lower: shiftPoints(statisticPoints(rows, "min", statistics.align), shown),
        upper: shiftPoints(statisticPoints(rows, "max", statistics.align), shown),
      };
    }
    if (series.type === "boxplot") {
      const rows = await loadStatistics(
        hass,
        series.entity,
        from,
        to,
        statistics.period,
        ["min", "mean", "max"],
      );
      return { kind: "boxes", boxes: statisticBoxes(rows, shown) };
    }
    const rows = await loadStatistics(
      hass,
      series.entity,
      from,
      to,
      statistics.period,
      [statistics.type],
    );
    if (rows.length > 0 || series.statistics) {
      const points = statisticPoints(rows, statistics.type, statistics.align);
      const filling =
        series.compareOf === undefined
          ? undefined
          : await fillingBucket(hass, series, rows, statistics, shown);
      return {
        kind: "points",
        points: shiftPoints(points, shown),
        grid: {
          duration: PERIODS[periodOf(rows, statistics.period)],
          adds: statistics.type === "change",
        },
        ...(filling ? { filling } : {}),
      };
    }
  }

  if (
    SINGLE_VALUE.has(chartType) &&
    !past &&
    !series.everyPoint &&
    (series.aggregate ?? "last") === "last" &&
    !series.groupBy &&
    isZero(series.offset)
  ) {
    return { kind: "state" };
  }

  const kept = await fetchHistory(
    hass,
    series.entity,
    from,
    to,
    series.attribute !== undefined,
  );
  const older =
    chartType === "line"
      ? await olderStates(hass, series, from, to, kept[0]?.t ?? to)
      : [];
  const states = older.length ? [...older, ...kept] : kept;
  return {
    kind: "history",
    states: shown ? states.map((state) => ({ ...state, t: shown(state.t) })) : states,
    ...(to < span.end + from - span.start ? { until: shown ? shown(to) : to } : {}),
  };
};

const HOUR = 3_600_000;
const PERIODS: Readonly<Record<StatPeriod, Duration>> = {
  "5minute": calendarDuration("5min"),
  hour: calendarDuration("1h"),
  day: calendarDuration("1d"),
  week: calendarDuration("1w"),
  month: calendarDuration("1month"),
};

const periodOf = (rows: readonly StatisticRow[], period: StatPeriod): StatPeriod => {
  const [row] = rows;
  if (period !== "5minute" || !row) return period;
  const length = statisticTime(row, "end") - statisticTime(row, "start");
  return length >= HOUR ? "hour" : period;
};

const FILLED_BY_HOUR: ReadonlySet<StatPeriod> = new Set(["day", "week", "month"]);

const fillingBucket = async (
  hass: HomeAssistant,
  series: Series,
  rows: readonly StatisticRow[],
  { type, period, align }: Statistics,
  shown: Shown = (at) => at,
): Promise<Point | undefined> => {
  if (type !== "change" || !FILLED_BY_HOUR.has(period)) return undefined;
  const now = Date.now();
  const row = rows.find(
    (item) =>
      shown(statisticTime(item, "start")) <= now &&
      now < shown(statisticTime(item, "end")),
  );
  if (!row) return undefined;
  const start = statisticTime(row, "start");
  const passed = Math.floor((now - shown(start)) / HOUR) * HOUR;
  const at = shown(statisticTime(row, align));
  if (passed <= 0) return [at, null];
  const hours = await fetchStatistics(
    hass,
    series.entity,
    start,
    start + passed,
    "hour",
    ["change"],
  );
  const changes = hours.flatMap(({ change }) =>
    typeof change === "number" ? [change] : [],
  );
  return [at, reduce(changes, "sum")];
};

const MANY_DAYS = 100;
const CONTINUED: ReadonlySet<SeriesType> = new Set([
  "line",
  "area",
  "column",
  "scatter",
]);
const NEEDS_EVERY_STATE: ReadonlySet<Func | undefined> = new Set(["sum", "count"]);

const olderType = (series: Series, hass: HomeAssistant): StatType | undefined => {
  const func = series.groupBy?.func;
  if (
    series.historyOnly ||
    series.role === "mark_area" ||
    series.attribute !== undefined ||
    !CONTINUED.has(series.type) ||
    NEEDS_EVERY_STATE.has(func) ||
    NEEDS_EVERY_STATE.has(series.aggregate)
  ) {
    return undefined;
  }
  const stateClass = hass.states[series.entity]?.attributes.state_class;
  if (stateClass === "total" || stateClass === "total_increasing") return "state";
  if (stateClass !== "measurement") return undefined;
  return func === "min" || func === "max" ? func : "mean";
};

const olderStates = async (
  hass: HomeAssistant,
  series: Series,
  from: number,
  to: number,
  first: number,
): Promise<RawState[]> => {
  const type = olderType(series, hass);
  if (!type || first - from <= HOUR) return [];
  const duration = series.groupBy?.duration;
  const fine = duration?.months === 0 && duration.ms < DAY;
  const period = to - from > MANY_DAYS * DAY && !fine ? "day" : "hour";
  const before = from - (period === "day" ? DAY : HOUR);
  const rows = await fetchStatistics(hass, series.entity, before, to, period, [
    type,
  ]).catch(() => []);
  const align = type === "state" ? "end" : "middle";
  const states = rows.flatMap((row): RawState[] => {
    const value = row[type];
    if (typeof value !== "number" || statisticTime(row, "end") > first) return [];
    return [{ t: statisticTime(row, align), s: String(value) }];
  });
  const inside = states.filter(({ t }) => t > from);
  const carried = states.findLast(({ t }) => t <= from);
  return carried ? [{ ...carried, t: from }, ...inside] : inside;
};

const rawValue = (
  series: Series,
  state: string,
  attributes?: Record<string, unknown>,
) => (series.attribute === undefined ? state : attributes?.[series.attribute]);

const finalValue = (
  series: Series,
  raw: unknown,
  hass: HomeAssistant,
  entity: HassEntity | undefined,
): number | null => {
  const value = toNumber(series.transform ? series.transform(raw, hass, entity) : raw);
  return value !== null && series.invert ? -value : value;
};

const currentValue = (series: Series, hass: HomeAssistant): number | null => {
  const entity = hass.states[series.entity];
  if (!entity) return null;
  return finalValue(
    series,
    rawValue(series, entity.state, entity.attributes),
    hass,
    entity,
  );
};

const search = <T>(
  items: readonly T[],
  timeOf: (item: T) => number,
  at: number,
  after: boolean,
): number => {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    const item = items[middle];
    const time = item === undefined ? Infinity : timeOf(item);
    if (after ? time <= at : time < at) low = middle + 1;
    else high = middle;
  }
  return low;
};

const timeOfPoint = (point: Point): number => point[0];

export const within = (points: readonly Point[], from: number, to: number): Point[] =>
  points.slice(
    search(points, timeOfPoint, from, false),
    search(points, timeOfPoint, to, false),
  );

export const clip = (points: readonly Point[], start: number, end: number): Point[] => {
  const from = search(points, timeOfPoint, start, false);
  const to = search(points, timeOfPoint, end, true);
  const before = points[from - 1];
  const first = from < to ? (points[from]?.[0] ?? Infinity) : Infinity;
  if (!before || first <= start) return points.slice(from, to);
  const inside = points.slice(from - 1, to);
  inside[0] = [start, before[1]];
  return inside;
};

const trim = (source: HistorySource, start: number): void => {
  const states = source.states;
  let first = 0;
  while ((states[first + 1]?.t ?? Infinity) <= start) first += 1;
  if (first === 0) return;
  states.splice(0, first);
  source.points?.splice(0, first);
};

export const addState = (
  source: HistorySource,
  state: RawState,
  start: number,
): void => {
  source.states.push(state);
  trim(source, start);
};

export const extendHistory = async (
  hass: HomeAssistant,
  series: Series,
  source: HistorySource,
  since: number,
  span: Span,
): Promise<HistorySource> => {
  const fresh = await fetchHistory(
    hass,
    series.entity,
    since + series.offset.ms,
    span.end + series.offset.ms,
    series.attribute !== undefined,
    false,
  );
  const kept = search(source.states, (state) => state.t, since, true);
  const states = source.states.slice(0, kept);
  for (const state of fresh) {
    const t = state.t - series.offset.ms;
    if (t > since) states.push(series.offset.ms ? { ...state, t } : state);
  }
  const next: HistorySource = { kind: "history", states };
  trim(next, span.start);
  return next;
};

const historyPoints = (
  series: Series,
  source: HistorySource,
  hass: HomeAssistant,
  entity: HassEntity | undefined,
): Point[] => {
  const point = (state: RawState): Point => [
    state.t,
    finalValue(series, rawValue(series, state.s, state.a), hass, entity),
  ];
  if (series.transform) return source.states.map(point);
  let points = source.points;
  if (!points || source.pointsOf !== series) {
    points = [];
    source.points = points;
    source.pointsOf = series;
  }
  for (let index = points.length; index < source.states.length; index += 1) {
    const state = source.states[index];
    if (state) points.push(point(state));
  }
  return points;
};

export const lastValue = (points: readonly Point[]): number | null => {
  for (let index = points.length - 1; index >= 0; index--) {
    const value = points[index]?.[1];
    if (value !== null && value !== undefined) return value;
  }
  return null;
};

export const firstValue = (points: readonly Point[]): number | null => {
  let first: number | null = null;
  for (const [, value] of points) {
    if (value === null) continue;
    if (first !== null) return first;
    first = value;
  }
  return null;
};

export interface ComputeContext {
  hass: HomeAssistant;
  start: number;
  end: number;
  now: number;
  chartType: ChartType;
  original?: Computed;
  upTo?: number;
}

const ahead = (
  series: Series,
  points: readonly Point[],
  { start, end, now }: ComputeContext,
): Computed => {
  const step = stepOf(points);
  const inside = points.filter(([at]) => at + (step ?? 0) > start && at <= end);
  const value = series.aggregate
    ? summarize(inside, series.aggregate, Math.min(now, end))
    : (valueAt(inside, now) ?? lastValue(inside));
  return { points: inside, step, value, first: firstValue(inside) };
};

export const computeSeries = (
  series: Series,
  source: Source,
  context: ComputeContext,
): Computed => {
  const { original } = context;
  const whole = valuesFrom(asMeasured(series), source, context);
  const computed = original
    ? { ...whole, soFar: valueSoFar(series, source, context, original, whole) }
    : whole;
  if (!("conditions" in source)) return computed;
  const { start, end } = context;
  const conditions = source.conditions?.filter(([at]) => at >= start && at <= end);
  return { ...computed, conditions };
};

const valueSoFar = (
  series: Series,
  source: Source,
  context: ComputeContext,
  original: Computed,
  whole: Computed,
): number | null => {
  const { start, end, now } = context;
  if (original.value === null || now < start) return null;
  if (now >= end || source.kind === "attribute") return whole.value;
  const upTo =
    source.kind === "history"
      ? now
      : original.points.findLast(([, value]) => value !== null)?.[0];
  if (upTo === undefined) return null;
  return valuesFrom(series, source, { ...context, upTo }).value;
};

const until = (points: Point[], upTo: number | undefined): Point[] =>
  upTo === undefined
    ? points
    : points.slice(0, search(points, timeOfPoint, upTo, true));

const withFilling = (points: Point[], filling: Point | undefined): Point[] =>
  filling ? points.map((point) => (point[0] === filling[0] ? filling : point)) : points;

const valuesFrom = (
  series: Series,
  source: Source,
  context: ComputeContext,
): Computed => {
  const { hass, start, end, now, chartType, upTo } = context;
  const entity = hass.states[series.entity];

  if (source.kind === "formula") return { points: [], value: null, first: null };

  if (source.kind === "state") {
    const value = currentValue(series, hass);
    return { points: value === null ? [] : [[now, value]], value, first: null };
  }

  if (source.kind === "band") {
    const lower = clip(source.lower, start, end);
    const upper = clip(source.upper, start, end);
    const mid = valueAt(upper, now) ?? lastValue(upper);
    return { points: lower, upper, value: mid, first: firstValue(upper) };
  }

  if (source.kind === "attribute") {
    const attributes = entity?.attributes ?? {};
    const shown = shownAt(series, context);
    const seen = new Set<number>();
    const points = (series.dataAttribute ?? [])
      .flatMap((name) => attributePoints(attributes[name], series.dataKeys))
      .sort((a, b) => a[0] - b[0])
      .filter(([at]) => !seen.has(at) && seen.add(at))
      .map(([at, raw]): Point => [
        shown ? shown(at) : at,
        raw === null ? null : finalValue(series, raw, hass, entity),
      ]);
    return ahead(series, points, context);
  }

  if (source.kind === "boxes") {
    const boxes = source.boxes.filter((box) => box.end > start && box.start < end);
    return boxSeries(series, boxes);
  }

  if (source.kind === "forecast" && !series.groupBy && series.type !== "boxplot") {
    const points = source.points.map(([at, value]): Point => [
      at,
      value === null ? null : finalValue(series, value, hass, entity),
    ]);
    return ahead(series, points, context);
  }

  let points: Point[];
  let states: RawState[] | undefined;
  let extended = false;
  if (source.kind === "history") {
    points = until(historyPoints(series, source, hass, entity), upTo);
    if (TEXT.has(chartType) || series.role === "mark_area") {
      states = source.states.map((state) => {
        const raw = rawValue(series, state.s, state.a);
        const shown = series.transform ? series.transform(raw, hass, entity) : raw;
        return { t: state.t, s: typeof shown === "string" ? shown : String(shown) };
      });
    }
  } else {
    const filling = source.kind === "points" ? source.filling : undefined;
    const given =
      upTo === undefined
        ? source.points
        : withFilling(until(source.points, upTo), filling);
    points = given.map(([at, value]): Point => {
      if (value === null || (!series.transform && !series.invert)) return [at, value];
      return [at, finalValue(series, value, hass, entity)];
    });
  }

  if (series.type === "boxplot") {
    const anchor = startOf(start, "day");
    return boxSeries(
      series,
      boxesOf(
        clip(points, start, end),
        series.groupBy?.duration ?? A_DAY,
        anchor,
        firstWeekday(hass),
      ),
    );
  }

  if (series.groupBy) {
    points = groupBy(points, { ...series.groupBy, start, end, now });
  } else {
    points = clip(points, start, end);
    const line = series.type === "line" || series.type === "area";
    const edge = source.kind === "history" ? (source.until ?? end) : end;
    const target = Math.min(series.extendTo === "end" ? end : now, end, edge);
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
    ? summarize(points, series.aggregate, Math.min(now, end))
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
    ? reduce(
        valuesOf(points),
        series.aggregate === "time_avg" ? "avg" : series.aggregate,
      )
    : lastValue(points);
  return { points, boxes, value, first: firstValue(points) };
};

const statisticBoxes = (
  rows: readonly StatisticRow[],
  shown: Shown = (at) => at,
): Box[] =>
  rows.flatMap((row): Box[] => {
    const { min, mean, max } = row;
    if (typeof min !== "number" || typeof max !== "number") return [];
    return [
      {
        start: shown(statisticTime(row, "start")),
        end: shown(statisticTime(row, "end")),
        min,
        q1: null,
        median: typeof mean === "number" ? mean : (min + max) / 2,
        q3: null,
        max,
      },
    ];
  });

export const stateTime = (entity: HassEntity): number =>
  Date.parse(entity.last_updated);
