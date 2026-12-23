import { parseActions } from "./actions";
import {
  calendarDuration,
  lengthOf,
  minus,
  NO_TIME,
  optionalDuration,
  parseDuration,
  type Duration,
} from "./duration";
import { DEFAULT_COLLECTION } from "./energy";
import { isName, parseExpression } from "./expression";
import { byValue } from "./data/formula";
import { isStatistic, type EntityName, type NamePart } from "./ha";
import { mergeSeries } from "./merge";
import { unreadable } from "./pattern";
import { builtIn, BUILT_IN_NAMES, CALENDAR_PRESET, presetConfig } from "./range";
import type { Turn } from "./together";
import {
  ALIGNS,
  CHART_ALIASES,
  CHART_TYPES,
  CURVES,
  EXTREMAS,
  FILLS,
  FORECASTS,
  FUNCS,
  HEADER_MODES,
  HEADER_SIZES,
  LINE_ENDS,
  RANGE_ALIGNS,
  RANGE_POSITIONS,
  RANGE_TYPES,
  SERIES_TYPES,
  SPAN_UNITS,
  STACK_TYPES,
  STAT_PERIODS,
  STAT_TYPES,
  STATS,
  LEVELS,
  type CardConfig,
  type CompareConfig,
  type ChartType,
  type Config,
  type End,
  type EndConfig,
  type Extremas,
  type Generator,
  type NavigationConfig,
  type PeriodLabel,
  type Preset,
  type PresetConfig,
  type RangeSelector,
  type RangeSelectorConfig,
  type Series,
  type SeriesConfig,
  type SeriesType,
  type SpanUnit,
  type Stat,
  type Limit,
  type Threshold,
  type ThresholdConfig,
  type Transform,
} from "./types";

const DEFAULT_SPAN: Readonly<Record<ChartType, string>> = {
  line: "24h",
  pie: "24h",
  donut: "24h",
  rose: "24h",
  gauge: "24h",
  radar: "24h",
  heatmap: "7d",
  calendar: "365d",
  timeline: "24h",
  sankey: "24h",
  xy: "7d",
  histogram: "7d",
  time_in_range: "24h",
  wind_rose: "7d",
  treemap: "24h",
  sunburst: "24h",
};

const DEFAULT_HEIGHT: Readonly<Record<ChartType, number>> = {
  line: 220,
  pie: 260,
  donut: 260,
  rose: 280,
  gauge: 220,
  radar: 280,
  heatmap: 280,
  calendar: 190,
  timeline: 0,
  sankey: 300,
  xy: 260,
  histogram: 240,
  time_in_range: 0,
  wind_rose: 300,
  treemap: 280,
  sunburst: 300,
};

const MIN_UPDATE_INTERVAL = 10_000;

const show = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return `${value}`;
  return JSON.stringify(value);
};

const oneOf = <T extends string>(
  values: readonly T[],
  value: unknown,
  what: string,
): T | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string" && (values as readonly string[]).includes(value)) {
    return value as T;
  }
  throw new Error(`Invalid ${what} "${show(value)}"; use one of: ${values.join(", ")}`);
};

const finite = (value: unknown, what: string): number | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  throw new Error(`${what} must be a number, not "${show(value)}"`);
};

const nameOf = (value: unknown, what: string): EntityName | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object") return show(value);
  const parts = [value].flat() as (Partial<NamePart> | null)[];
  if (parts.some((part) => typeof part?.type !== "string")) {
    throw new Error(
      `name of ${what} must be text, or a list of parts such as { type: area }`,
    );
  }
  return parts.length > 0 ? (parts as NamePart[]) : undefined;
};

const compile = (code: string, what: string, make: () => unknown): unknown => {
  try {
    return make();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid ${what}: ${reason}\n${code}`, { cause: error });
  }
};

const compileTransform = (code: string, entity: string): Transform =>
  compile(code, `transform of ${entity}`, () => {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    return new Function("x", "hass", "entity", code);
  }) as Transform;

const compileGenerator = (code: string, entity: string): Generator =>
  compile(code, `data_generator of ${entity}`, () => {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    return new Function(
      "entity",
      "start",
      "end",
      "hass",
      "series",
      `return (async () => {\n${code}\n})();`,
    );
  }) as Generator;

const limitsOf = (value: unknown, entity: string): Limit[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value))
    throw new Error(`color_threshold of ${entity} must be a list`);
  return (value as Partial<ThresholdConfig>[]).map((item) => {
    const at = finite(item.value, `color_threshold value of ${entity}`);
    const source = item.entity === "" ? undefined : item.entity;
    if ((at === undefined && source === undefined) || typeof item.color !== "string") {
      throw new Error(
        `Each color_threshold of ${entity} needs a color, and a value or an entity`,
      );
    }
    if (source !== undefined && isStatistic(source)) {
      needsEntity("color_threshold", source);
    }
    return {
      value: at,
      entity: source,
      attribute: item.attribute === "" ? undefined : item.attribute,
      transform: item.transform
        ? compileTransform(item.transform, `color_threshold of ${entity}`)
        : undefined,
      color: item.color,
      name: item.name === undefined ? undefined : show(item.name),
    };
  });
};

const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;

const endOf = (raw: unknown, what: string): number | End | undefined => {
  const value = typeof raw === "string" ? raw.trim() : raw;
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && Number.isFinite(Number(value))) return Number(value);
  const { entity, attribute, transform } = (
    typeof value === "object" ? value : { entity: value }
  ) as Partial<EndConfig>;
  if (typeof entity !== "string" || !ENTITY_ID.test(entity)) {
    throw new Error(`${what} must be a number or an entity, not "${show(value)}"`);
  }
  return {
    entity,
    attribute: attribute === "" ? undefined : attribute,
    transform: transform ? compileTransform(transform, what) : undefined,
  };
};

const endsOf = (
  raw: Pick<SeriesConfig, "min" | "max">,
  entity: string,
): Pick<Series, "min" | "max" | "ends"> => {
  const min = endOf(raw.min, `min of ${entity}`);
  const max = endOf(raw.max, `max of ${entity}`);
  const ends = {
    ...(typeof min === "object" ? { min } : {}),
    ...(typeof max === "object" ? { max } : {}),
  };
  return {
    min: typeof min === "number" ? min : undefined,
    max: typeof max === "number" ? max : undefined,
    ends: ends.min || ends.max ? ends : undefined,
  };
};

const thresholdsOf = (limits: readonly Limit[]): Threshold[] =>
  limits
    .flatMap(({ value, color, name }) => {
      if (value === undefined) return [];
      return [name === undefined ? { value, color } : { value, color, name }];
    })
    .sort((a, b) => a.value - b.value);

const positiveDuration = (
  value: string | undefined,
  what: string,
): number | undefined => {
  if (value === undefined) return undefined;
  const ms = parseDuration(value);
  if (ms <= 0) throw new Error(`${what} must be positive`);
  return ms;
};

const percentilesOf = (raw: unknown, entity: string): number[] => {
  if (raw === undefined) return [];
  const list: unknown[] = Array.isArray(raw) ? raw : [raw];
  return list.map((item) => {
    const value = finite(item, `percentiles of ${entity}`);
    if (value === undefined || value < 0 || value > 100) {
      throw new Error(`percentiles of ${entity} must be between 0 and 100`);
    }
    return value;
  });
};

const dashOf = (raw: unknown, entity: string): Series["strokeDash"] => {
  if (raw === undefined || raw === null || raw === 0) return undefined;
  const list: unknown[] = Array.isArray(raw) ? raw : [raw];
  const lengths = list.filter(
    (item): item is number =>
      typeof item === "number" && Number.isFinite(item) && item > 0,
  );
  if (lengths.length === 0 || lengths.length < list.length) {
    throw new Error(
      `stroke_dash of ${entity} must be a length such as 5, or a list of them such as [8, 4]`,
    );
  }
  return Array.isArray(raw) ? lengths : lengths[0];
};

const SPANS = /^\s*[+-]?\s*(\d+)\s*spans?\s*$/i;

const compareOf = (
  raw: string | CompareConfig,
  entity: string,
): Series["compares"][number] => {
  const { offset, name, color } = typeof raw === "object" ? raw : { offset: raw };
  if (offset === undefined) {
    throw new Error(`compare of ${entity} needs an offset, such as 1d`);
  }
  const spans = SPANS.exec(offset)?.[1];
  if (spans !== undefined) {
    if (Number(spans) === 0) throw new Error(`compare of ${entity} must not be zero`);
    return { spans: Number(spans), name, color };
  }
  const given = calendarDuration(offset);
  const length = lengthOf(given);
  if (length === 0) throw new Error(`compare of ${entity} must not be zero`);
  return { duration: length < 0 ? minus(NO_TIME, given) : given, name, color };
};

const COMPARABLE = new Set<SeriesType>(["line", "area", "column", "scatter"]);

const statsOf = (
  raw: string | string[] | undefined,
  known: readonly string[],
  what: string,
): Stat[] =>
  (raw === undefined ? [] : [raw].flat()).map((stat) => {
    const share = /^p(\d+(?:\.\d+)?)$/.exec(show(stat))?.[1];
    if (known.includes(stat) || (share !== undefined && Number(share) <= 100)) {
      return stat as Stat;
    }
    throw new Error(
      `Invalid ${what} "${show(stat)}"; use any of: ${known.join(", ")}, or a percentile such as p95`,
    );
  });

const comparisons = (
  series: Series[],
  chartType: ChartType,
  graphSpan: Duration,
): Series[] => {
  if (chartType !== "line") return [];
  return series
    .filter((item) => !item.forecast && COMPARABLE.has(item.type))
    .flatMap((item) => item.compares.map((given, rank) => ({ item, given, rank })))
    .map(({ item, given, rank }, position): Series => {
      const index = series.length + position;
      const { spans = 0, name, color } = given;
      const compare = {
        duration: given.duration ?? {
          months: graphSpan.months * spans,
          ms: graphSpan.ms * spans,
        },
        name,
        color,
      };
      return {
        ...item,
        index,
        id: `s${index}`,
        name: compare.name,
        color: compare.color ?? item.color,
        stack: undefined,
        offset: minus(item.offset, compare.duration),
        thresholds: [],
        trendline: false,
        role: "compare",
        compares: [],
        compare,
        compareOf: item.index,
        compareRank: rank,
        show: {
          ...item.show,
          in_header: false,
          legend_value: false,
          extremas: false,
          datalabels: false,
          pulse: false,
        },
      };
    });
};

const UPPER_SHOW = {
  in_header: false,
  in_chart: false,
  in_legend: false,
  pulse: false,
};

const uppers = (
  listed: readonly SeriesConfig[],
  series: readonly Series[],
  chartType: ChartType,
): Series[] => {
  if (chartType !== "line") return [];
  let index = series.length;
  return series.flatMap((item): Series[] => {
    const raw = listed[item.index];
    if (!item.upper || !raw || item.role) return [];
    const { entity, attribute } = item.upper;
    const upper = normalizeSeries(
      {
        ...raw,
        entity,
        attribute,
        upper: undefined,
        name: undefined,
        compare: undefined,
        forecast: entity.startsWith("weather.") ? raw.forecast : undefined,
        type: "line",
        show: UPPER_SHOW,
      },
      index,
      chartType,
      "line",
      false,
    );
    index += 1;
    return [{ ...upper, role: "upper", upperOf: item.index }];
  });
};

const upperOf = (
  raw: SeriesConfig,
  entity: string,
  type: SeriesType | undefined,
): Series["upper"] => {
  const given: { entity?: string; attribute?: string } =
    typeof raw.upper === "string" ? { entity: raw.upper } : (raw.upper ?? {});
  const source = given.entity === "" ? undefined : given.entity;
  const attribute = given.attribute === "" ? undefined : given.attribute;
  if (source === undefined && attribute === undefined) return undefined;
  if (type !== undefined && type !== "band") {
    throw new Error(`upper of ${entity} is for type: band, not ${type}`);
  }
  if (raw.data_generator || raw.data_attribute !== undefined) {
    throw new Error(
      `upper of ${entity} does not go with data_generator or data_attribute`,
    );
  }
  return { entity: source ?? entity, attribute };
};

const needsEntity = (what: string, id: string): never => {
  throw new Error(`${what} needs an entity; ${id} is a statistic without one`);
};

const extremasOf = (value: unknown, entity: string): Extremas => {
  if (typeof value === "boolean") return value;
  const chosen = oneOf(EXTREMAS, value, `show.extremas of ${entity}`) ?? "off";
  return chosen === "on" ? true : chosen === "off" ? false : chosen;
};

const NOT_WITH_FORMULA = [
  "entity",
  "attribute",
  "statistics",
  "history_only",
  "offset",
  "transform",
  "upper",
  "forecast",
  "data_generator",
  "data_attribute",
  "data_keys",
] as const satisfies readonly (keyof SeriesConfig)[];

const FROM_ELSEWHERE: ReadonlySet<string> = new Set([...NOT_WITH_FORMULA, "group_by"]);

const baseFor = (
  base: Partial<SeriesConfig>,
  item: SeriesConfig,
): Partial<SeriesConfig> =>
  item.formula === undefined
    ? base
    : Object.fromEntries(
        Object.entries(base).filter(([key]) => !FROM_ELSEWHERE.has(key)),
      );

const formulaText = (raw: SeriesConfig): string | undefined => {
  if (raw.formula === undefined) return undefined;
  const text = show(raw.formula).trim();
  const extra = NOT_WITH_FORMULA.find((key) => raw[key] !== undefined);
  if (extra) {
    throw new Error(
      `${extra} does not go with a formula, of ${text}: set it on the series that the formula uses`,
    );
  }
  return text;
};

const withFormulas = (
  series: readonly Series[],
  listed: readonly SeriesConfig[],
  chartType: ChartType,
): Series[] => {
  const ids = new Map<string, number>();
  for (const [index, { id }] of listed.entries()) {
    if (id === undefined) continue;
    const name = show(id);
    const { entity = "" } = series[index] ?? {};
    if (!isName(name)) {
      throw new Error(
        `id of ${entity}: "${name}" must be one word of letters, digits and _, and not min, max or abs`,
      );
    }
    if (ids.has(name)) throw new Error(`id of ${entity}: two series have "${name}"`);
    ids.set(name, index);
  }
  const result = [...series];
  for (const [index, { formula }] of listed.entries()) {
    const item = result[index];
    if (formula === undefined || !item) continue;
    const what = `formula of ${item.entity}`;
    if (chartType === "timeline" || chartType === "wind_rose") {
      throw new Error(`${what}: not for chart_type ${chartType}`);
    }
    if (!COMPARABLE.has(item.type))
      throw new Error(`${what}: not for type ${item.type}`);
    let expression;
    try {
      expression = parseExpression(show(formula));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`${what}: ${reason}`, { cause: error });
    }
    if (expression.names.length === 0) {
      throw new Error(`${what}: it uses no series; name one by its id`);
    }
    const operands = new Map<string, number>();
    for (const name of expression.names) {
      const at = ids.get(name);
      if (at === undefined) {
        const known = [...ids.keys()].join(", ");
        throw new Error(
          `${what}: no series has the id ${name}${known ? `; use one of: ${known}` : ""}`,
        );
      }
      const used = series[at];
      if (used && !COMPARABLE.has(used.type)) {
        throw new Error(`${what}: ${name} is a ${used.type}, not one line of values`);
      }
      operands.set(name, at);
    }
    result[index] = { ...item, formula: { expression, operands } };
  }

  const reach = (index: number, path: readonly number[], everyPoint: boolean): void => {
    const item = result[index];
    if (!item) return;
    if (path.includes(index)) {
      throw new Error(`formula of ${item.entity}: it uses itself`);
    }
    if (everyPoint && !item.everyPoint) result[index] = { ...item, everyPoint };
    if (!item.formula) return;
    const every = everyPoint || !byValue(item, chartType);
    for (const at of item.formula.operands.values()) reach(at, [...path, index], every);
  };
  for (const index of result.keys()) {
    if (result[index]?.formula) reach(index, [], false);
  }
  return result;
};

const earlierOperands = (series: Series[]): void => {
  for (const [index, ghost] of [...series.entries()]) {
    if (!ghost.formula || !ghost.compare) continue;
    const { duration } = ghost.compare;
    const copies = new Map<number, number>();
    const copied = ({ expression, operands }: NonNullable<Series["formula"]>) => ({
      expression,
      operands: new Map([...operands].map(([name, at]) => [name, copyOf(at)])),
    });
    const copyOf = (at: number): number => {
      const known = copies.get(at);
      if (known !== undefined) return known;
      const item = series[at];
      if (!item) return at;
      const own = series.length;
      copies.set(at, own);
      const copy: Series = {
        ...item,
        index: own,
        id: `s${own}`,
        stack: undefined,
        offset: item.formula ? item.offset : minus(item.offset, duration),
        thresholds: [],
        limits: undefined,
        compares: [],
        role: "operand",
        show: { ...item.show, ...UPPER_SHOW, header_stats: [], chart_stats: [] },
      };
      series.push(copy);
      if (item.formula) series[own] = { ...copy, formula: copied(item.formula) };
      return own;
    };
    series[index] = { ...ghost, formula: copied(ghost.formula) };
  }
};

const normalizeSeries = (
  raw: SeriesConfig,
  index: number,
  chartType: ChartType,
  defaultType: SeriesType,
  pulse: boolean,
): Series => {
  const formula = formulaText(raw);
  const named = formula ?? raw.entity;
  if (formula === undefined && (typeof named !== "string" || !/[.:]/.test(named))) {
    throw new Error(`Series ${index + 1} needs an entity, such as sensor.temperature`);
  }
  const entity = String(named);
  const bare = isStatistic(entity);
  if (bare && raw.attribute !== undefined) needsEntity("attribute", entity);
  if (bare && raw.data_attribute !== undefined) needsEntity("data_attribute", entity);
  if (bare && chartType === "timeline") needsEntity("chart_type timeline", entity);
  const own = oneOf(SERIES_TYPES, raw.type, `type of ${entity}`);
  const upper = upperOf(raw, entity, own);
  const type = own ?? (upper ? "band" : defaultType);
  const ranges = type === "band" && !upper;
  const forecast = oneOf(FORECASTS, raw.forecast, `forecast of ${entity}`);
  if (forecast && !entity.startsWith("weather.")) {
    throw new Error(`forecast needs a weather entity, not ${entity}`);
  }
  const limits = limitsOf(raw.color_threshold, entity);
  const line = type === "line" || type === "area";
  const grouped =
    (raw.group_by?.func as string | undefined) === "raw" ? undefined : raw.group_by;
  const groupBy = grouped && {
    func: oneOf(FUNCS, grouped.func, `group_by func of ${entity}`) ?? "avg",
    duration: calendarDuration(grouped.duration ?? "1h"),
    fill:
      grouped.fill === null
        ? "null"
        : (oneOf(FILLS, grouped.fill, `group_by fill of ${entity}`) ?? "last"),
  };
  if (groupBy && lengthOf(groupBy.duration) <= 0) {
    throw new Error(`group_by duration of ${entity} must be positive`);
  }
  const statistics =
    raw.statistics === true
      ? {}
      : raw.statistics
        ? {
            type: oneOf(
              STAT_TYPES,
              raw.statistics.type,
              `statistics type of ${entity}`,
            ),
            period: oneOf(
              STAT_PERIODS,
              raw.statistics.period,
              `statistics period of ${entity}`,
            ),
            align: oneOf(ALIGNS, raw.statistics.align, `statistics align of ${entity}`),
          }
        : ranges || (bare && !raw.data_generator)
          ? {}
          : undefined;
  const show = raw.show ?? {};
  return {
    index,
    id: `s${index}`,
    entity,
    name: nameOf(raw.name, entity),
    attribute: raw.attribute,
    type,
    curve:
      oneOf(
        CURVES,
        (raw.curve as string | undefined) === "monotoneCubic" ? "smooth" : raw.curve,
        `curve of ${entity}`,
      ) ?? "smooth",
    color: raw.color,
    opacity: finite(raw.opacity, `opacity of ${entity}`),
    strokeWidth: finite(raw.stroke_width, `stroke_width of ${entity}`) ?? 2,
    strokeDash: dashOf(raw.stroke_dash, entity),
    stack: raw.stack ?? raw.stack_group,
    unit: raw.unit,
    yaxisId: raw.yaxis_id,
    offset: optionalDuration(raw.offset),
    compares: (raw.compare === undefined ? [] : [raw.compare].flat()).map((item) =>
      compareOf(item, entity),
    ),
    groupBy,
    statistics,
    historyOnly: raw.history_only === true && !ranges && !(bare && !raw.data_generator),
    transform: raw.transform ? compileTransform(raw.transform, entity) : undefined,
    upper,
    forecast,
    generator: raw.data_generator
      ? compileGenerator(raw.data_generator, entity)
      : undefined,
    dataAttribute:
      raw.data_attribute === undefined
        ? undefined
        : Array.isArray(raw.data_attribute)
          ? raw.data_attribute
          : [raw.data_attribute],
    dataKeys: raw.data_keys ?? {},
    invert: raw.invert ?? false,
    precision: finite(raw.float_precision, `float_precision of ${entity}`),
    thresholds: thresholdsOf(limits),
    limits: limits.some(({ value }) => value === undefined) ? limits : undefined,
    aggregate: oneOf(FUNCS, raw.aggregate, `aggregate of ${entity}`),
    ...endsOf(raw, entity),
    source: Array.isArray(raw.source) ? raw.source.at(-1) : raw.source,
    ancestors: Array.isArray(raw.source) ? raw.source.slice(0, -1) : [],
    stateColors: raw.state_colors ?? {},
    extendTo: raw.extend_to ?? "now",
    trendline: raw.trendline ?? chartType === "xy",
    movingAverageMs: positiveDuration(
      raw.moving_average,
      `moving_average of ${entity}`,
    ),
    percentiles: percentilesOf(raw.percentiles, entity),
    show: {
      in_header: show.in_header ?? chartType === "line",
      in_chart: show.in_chart ?? true,
      in_legend: show.in_legend ?? true,
      in_tooltip: show.in_tooltip ?? true,
      hidden_by_default: show.hidden_by_default ?? false,
      weather_icons: show.weather_icons ?? false,
      legend_value: show.legend_value ?? false,
      extremas: extremasOf(show.extremas, entity),
      datalabels: show.datalabels ?? false,
      pulse: show.pulse ?? (pulse && line),
      header_stats: statsOf(show.header_stats, STATS, `show.header_stats of ${entity}`),
      chart_stats: statsOf(show.chart_stats, LEVELS, `show.chart_stats of ${entity}`),
    },
    echarts: raw.echarts,
    actions: parseActions(raw, entity),
  };
};

const spanUnit = (unit: unknown, what: string): SpanUnit | undefined =>
  unit === "isoWeek" ? unit : oneOf(SPAN_UNITS, unit, what);

const cssSize = (value: number | string | undefined, fallback: number): string =>
  typeof value === "number" ||
  (typeof value === "string" && /^\d+(\.\d+)?$/.test(value))
    ? `${value}px`
    : (value ?? `${fallback}px`);

const zoomOf = (value: unknown): boolean | "slider" => {
  if (value === undefined || value === false || value === "off") return false;
  if (value === true || value === "on") return true;
  if (value === "slider") return value;
  throw new Error(`Invalid show.zoom "${show(value)}"; use one of: on, off, slider`);
};

const compilePeriod = (code: string, name: string): PeriodLabel =>
  compile(code, `range_label of ${name}`, () => {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    return new Function("start", "end", "hass", `return (${code})(start, end, hass);`);
  }) as PeriodLabel;

const EVAL = /^\s*EVAL:/;

const periodOf = (raw: unknown, name: string): Preset["period"] => {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === "object") {
    throw new Error(
      `range_label of ${name} must be text; put it in quotes, such as "{YYYY}"`,
    );
  }
  const text = show(raw);
  if (EVAL.test(text)) return compilePeriod(text.replace(EVAL, ""), name);
  const wrong = unreadable(text);
  if (wrong !== undefined) {
    throw new Error(
      `range_label of ${name}: ${wrong} is not a date; use letters such as {YYYY}, {MMMM}, {D} or {W}`,
    );
  }
  return text;
};

const presetOf = (raw: string | Partial<PresetConfig>): Preset => {
  if (typeof raw === "string") {
    if (raw === CALENDAR_PRESET || builtIn(raw)) return { name: raw };
    throw new Error(
      `range_selector has no preset "${raw}"; use one of: ${BUILT_IN_NAMES.join(", ")}, ${CALENDAR_PRESET}, last_ and a duration such as last_24h, or a name with a config`,
    );
  }
  const { name, label, icon, range_label: period, config } = raw;
  if (name === undefined) throw new Error("Each preset of range_selector needs a name");
  return {
    name: show(name),
    label: label === undefined ? undefined : show(label),
    icon,
    period: periodOf(period, show(name)),
    options: config,
  };
};

const navigationOf = (given: RangeSelectorConfig): RangeSelector["navigation"] => {
  const { navigation } = given;
  if (!navigation) return undefined;
  const nested: NavigationConfig = navigation === true ? {} : navigation;
  const named = (key: keyof NavigationConfig) =>
    `${nested[key] === undefined ? "" : "navigation."}${key} of range_selector`;
  const step = nested.step ?? given.step;
  const showRange = nested.show_range ?? given.show_range;
  const max = finite(nested.max ?? given.max, named("max")) ?? 0;
  if (!Number.isInteger(max) || max < 0) {
    throw new Error(`${named("max")} must be a whole number, 0 or more`);
  }
  const by = step === undefined ? undefined : calendarDuration(step);
  if (by && lengthOf(by) <= 0) {
    throw new Error(`${named("step")} must be positive`);
  }
  return { step: by, showRange: showRange ?? true, max };
};

const rangeOf = (raw: CardConfig, bar: boolean): RangeSelector | undefined => {
  const given = raw.range_selector;
  if (!given) return undefined;
  if (!Array.isArray(given.presets)) {
    throw new Error(
      "range_selector needs a list of presets, such as [today, this_week]",
    );
  }
  const presets = given.presets.map(presetOf);
  const names = presets.map(({ name }) => name);
  const [first] = names;
  if (first === undefined) return undefined;
  const twice = names.find((name, index) => names.indexOf(name) !== index);
  if (twice !== undefined) {
    throw new Error(`range_selector has two presets named "${twice}"`);
  }
  const shared = given.shared ?? bar;
  if (shared && raw.group === undefined) {
    throw new Error("shared of range_selector needs a group, the same on every card");
  }
  const chosen = given.default === undefined ? first : show(given.default);
  if (!names.includes(chosen)) {
    throw new Error(
      `default of range_selector is "${chosen}"; use one of: ${names.join(", ")}`,
    );
  }
  return {
    type: oneOf(RANGE_TYPES, given.type, "type of range_selector") ?? "buttons",
    position:
      oneOf(RANGE_POSITIONS, given.position, "position of range_selector") ?? "top",
    align: oneOf(RANGE_ALIGNS, given.align, "align of range_selector") ?? "end",
    first: chosen,
    adapt: given.adapt_period ?? true,
    shared,
    navigation: navigationOf(given),
    presets,
  };
};

const aheadOf = (
  series: readonly Series[],
): { length: string; start: SpanUnit } | undefined => {
  if (series.length === 0 || series.some(({ forecast }) => !forecast)) return undefined;
  return series.some(({ forecast }) => forecast !== "hourly")
    ? { length: "7d", start: "day" }
    : { length: "48h", start: "hour" };
};

const RAW_KEYS = new Set(["echarts_options", "echarts"]);

const withoutBlanks = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(withoutBlanks);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== "")
      .map(([key, item]) => [key, RAW_KEYS.has(key) ? item : withoutBlanks(item)]),
  );
};

const readConfig = (input: unknown): Config => {
  if (!input || typeof input !== "object") throw new Error("Invalid configuration");
  const raw = withoutBlanks(input) as CardConfig;
  const energyDashboard = raw.energy_dashboard === true;
  const named = raw.chart_type ?? (energyDashboard ? "sankey" : "line");
  const alias =
    typeof named === "string" ? CHART_ALIASES[named.toLowerCase()] : undefined;
  const chartType = alias ?? oneOf(CHART_TYPES, named, "chart_type") ?? "line";
  const defaultType: SeriesType =
    raw.chart_type === "scatter" || chartType === "xy" ? "scatter" : "line";
  if (energyDashboard && chartType !== "sankey") {
    throw new Error("energy_dashboard needs chart_type: sankey");
  }
  const bar =
    !energyDashboard &&
    raw.group !== undefined &&
    (raw.range_selector?.presets?.length ?? 0) > 0 &&
    (raw.series === undefined ||
      (Array.isArray(raw.series) && raw.series.length === 0));
  if (!Array.isArray(raw.series) && !energyDashboard && !bar) {
    throw new Error(
      "Add at least one entry under series, such as - entity: sensor.power",
    );
  }
  const effects = {
    glow: raw.effects?.glow ?? true,
    gradient: raw.effects?.gradient ?? true,
    pulse: raw.effects?.pulse ?? true,
    animation: raw.effects?.animation ?? true,
    liveAnimation: raw.effects?.live_animation ?? false,
  };
  const actions = parseActions(raw, "the card");
  const base = raw.all_series_config ?? {};
  const listed = energyDashboard ? [] : (raw.series ?? []);
  const merged = listed.map((item) => mergeSeries(baseFor(base, item), item));
  const series = withFormulas(
    merged.map((item, index) =>
      normalizeSeries(item, index, chartType, defaultType, effects.pulse),
    ),
    merged,
    chartType,
  );
  for (const item of series) item.actions = { ...actions, ...item.actions };
  const ahead = chartType === "line" ? aheadOf(series) : undefined;
  const graphSpan = calendarDuration(
    raw.graph_span ??
      ahead?.length ??
      (energyDashboard ? "1d" : DEFAULT_SPAN[chartType]),
  );
  if (lengthOf(graphSpan) <= 0) throw new Error("graph_span must be positive");
  const following = raw.energy_date_selection === true;
  const spans = series.find(({ compares }) => compares.some((one) => one.spans));
  if (following && spans) {
    throw new Error(
      `compare of ${spans.entity} needs a duration such as 1d with energy_date_selection, not a span`,
    );
  }
  series.push(...comparisons(series, chartType, graphSpan));
  earlierOperands(series);
  series.push(...uppers(merged, series, chartType));

  if (raw.mark_areas !== undefined && !Array.isArray(raw.mark_areas)) {
    throw new Error("mark_areas must be a list");
  }
  const areas = (raw.mark_areas ?? []).map((area, position): Series => {
    if (isStatistic(area.entity)) needsEntity("mark_areas", area.entity);
    const state = area.state === undefined ? undefined : [area.state].flat().map(show);
    return {
      ...normalizeSeries(
        {
          entity: area.entity,
          name: area.name,
          attribute: area.attribute,
          color: area.color,
          show: { in_chart: false, in_header: false, in_legend: false, pulse: false },
        },
        series.length + position,
        chartType,
        "line",
        false,
      ),
      role: "mark_area",
      marks: {
        states: state,
        above: finite(area.above, `above of ${area.entity}`),
        below: finite(area.below, `below of ${area.entity}`),
      },
    };
  });
  if (raw.mark_lines !== undefined && !Array.isArray(raw.mark_lines)) {
    throw new Error("mark_lines must be a list");
  }
  const markLines = (raw.mark_lines ?? []).map((line) => {
    if (line.entity === undefined && line.value === undefined) {
      throw new Error("Each of mark_lines needs an entity or a value");
    }
    if (line.entity !== undefined && isStatistic(line.entity)) {
      needsEntity("mark_lines", line.entity);
    }
    return {
      entity: line.entity,
      attribute: line.attribute,
      value: finite(line.value, "value of mark_lines"),
      name: nameOf(line.name, line.entity ?? "mark_lines"),
      color: line.color,
      yaxisId: line.yaxis_id,
      extendTo: oneOf(LINE_ENDS, line.extend_to, "extend_to of mark_lines") ?? "end",
    };
  });

  const today = energyDashboard && raw.graph_span === undefined;
  const span =
    raw.span ?? (ahead ? { start: ahead.start } : today ? { start: "day" } : {});
  if (span.start && span.end) throw new Error("Use either span.start or span.end");
  const updateIntervalMs = Math.max(
    MIN_UPDATE_INTERVAL,
    parseDuration(raw.update_interval ?? "15min"),
  );

  const header = raw.header ?? {};
  const showStates = header.show_states ?? (chartType === "line" && !bar);
  const headerMode = oneOf(HEADER_MODES, header.mode, "mode of header") ?? "stacked";
  const title = raw.title;
  const heading = header.title ?? title;
  const rowsHeight =
    chartType === "timeline" ? 44 + series.length * 34 : 52 + series.length * 38;
  const range = rangeOf(raw, bar);
  if (range && raw.energy_date_selection === true) {
    throw new Error("Use either range_selector or energy_date_selection");
  }
  const binSize = finite(raw.bin_size, "bin_size");
  if (binSize !== undefined && binSize <= 0)
    throw new Error("bin_size must be positive");
  const minFlow = finite(raw.min_flow, "min_flow") ?? 0;
  if (minFlow < 0) throw new Error("min_flow must not be negative");

  return {
    raw,
    title,
    chartType,
    graphSpan,
    span: {
      start: spanUnit(span.start, "span.start"),
      end: spanUnit(span.end, "span.end"),
      offset: optionalDuration(span.offset),
    },
    range,
    bar,
    updateIntervalMs,
    height: cssSize(
      raw.height,
      energyDashboard ? 380 : DEFAULT_HEIGHT[chartType] || rowsHeight,
    ),
    renderer: oneOf(["canvas", "svg"], raw.renderer, "renderer") ?? "canvas",
    stacked: raw.stacked ?? false,
    stackType:
      raw.stack_type === "100%"
        ? "percent"
        : (oneOf(STACK_TYPES, raw.stack_type, "stack_type") ?? "normal"),
    colors: raw.colors,
    series: [...series, ...areas],
    yaxis: raw.yaxis ?? [],
    markLines,
    actions,
    header: {
      show: header.show ?? (heading !== undefined || showStates),
      title: heading,
      standard: header.standard_format ?? false,
      size: oneOf(HEADER_SIZES, header.size, "size of header") ?? "medium",
      mode: headerMode,
      showStates,
      colorize: header.colorize_states ?? true,
      showTrend: Boolean(header.show_trend ?? headerMode !== "compact"),
      trendOver: header.show_trend === "window" ? "window" : "compare",
    },
    show: {
      legend: raw.show?.legend,
      zoom: zoomOf(raw.show?.zoom),
      nowMarker: raw.show?.now_marker,
      toolbox: raw.show?.toolbox ?? false,
      gridLines: raw.show?.grid_lines ?? true,
      stackTotal: raw.show?.stack_total ?? true,
      background: raw.show?.background ?? true,
    },
    effects,
    hours12: raw.hours_12,
    group: raw.group === undefined ? undefined : show(raw.group),
    energy:
      raw.energy_date_selection === true
        ? {
            key:
              raw.collection_key === undefined
                ? DEFAULT_COLLECTION
                : show(raw.collection_key),
          }
        : undefined,
    binSize,
    minFlow,
    energyDashboard,
    echartsOptions: raw.echarts_options,
  };
};

export const withPreset = (
  config: Config,
  range: RangeSelector,
  preset: Preset,
): Config => {
  try {
    const shown = readConfig(presetConfig(config.raw, range, preset));
    if (shown.energy) {
      throw new Error("use either range_selector or energy_date_selection");
    }
    const header = config.bar
      ? { ...shown.header, show: shown.header.title !== undefined }
      : shown.header;
    return { ...shown, header, range, bar: config.bar };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`range_selector, preset ${preset.name}: ${reason}`, {
      cause: error,
    });
  }
};

export const followedConfig = (base: Config, turn: Turn): Config => {
  const { preset, window } = turn;
  const own = base.range?.presets.find(({ name }) => name === preset.name);
  const adapt = turn.range.adapt && (turn.picked ?? builtIn(preset.name)) !== undefined;
  const config = withPreset(
    base,
    { ...turn.range, adapt },
    { name: preset.name, window, options: own?.options },
  );
  return { ...config, range: base.range, led: true };
};

export const normalizeConfig = (input: unknown): Config => {
  const config = readConfig(input);
  const { range } = config;
  if (range) for (const preset of range.presets) withPreset(config, range, preset);
  return config;
};
