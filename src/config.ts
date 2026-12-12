import { parseActions } from "./actions";
import {
  calendarDuration,
  lengthOf,
  minus,
  NO_TIME,
  optionalDuration,
  parseDuration,
} from "./duration";
import { DEFAULT_COLLECTION } from "./energy";
import { isStatistic, type EntityName, type NamePart } from "./ha";
import {
  ALIGNS,
  CHART_TYPES,
  CURVES,
  EXTREMAS,
  FILLS,
  FUNCS,
  LINE_ENDS,
  SERIES_TYPES,
  SPAN_UNITS,
  STACK_TYPES,
  STAT_PERIODS,
  STAT_TYPES,
  type CardConfig,
  type ChartType,
  type Config,
  type Extremas,
  type Generator,
  type Series,
  type SeriesConfig,
  type SeriesType,
  type Threshold,
  type Transform,
} from "./types";

export const CHART_ALIASES: Readonly<Record<string, ChartType>> = {
  timeseries: "line",
  scatter: "line",
  doughnut: "donut",
  radialbar: "gauge",
  punchcard: "heatmap",
  history: "timeline",
  correlation: "xy",
  windrose: "wind_rose",
};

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

const thresholds = (value: unknown, entity: string): Threshold[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value))
    throw new Error(`color_threshold of ${entity} must be a list`);
  return (value as Partial<Threshold>[])
    .map((item) => {
      const at = finite(item.value, `color_threshold value of ${entity}`);
      if (at === undefined || typeof item.color !== "string") {
        throw new Error(`Each color_threshold of ${entity} needs a value and a color`);
      }
      return item.name === undefined
        ? { value: at, color: item.color }
        : { value: at, color: item.color, name: show(item.name) };
    })
    .sort((a, b) => a.value - b.value);
};

const merge = (base: Partial<SeriesConfig>, own: SeriesConfig): SeriesConfig => ({
  ...base,
  ...own,
  show: { ...base.show, ...own.show },
  group_by:
    base.group_by || own.group_by ? { ...base.group_by, ...own.group_by } : undefined,
  statistics:
    typeof base.statistics === "object" && typeof own.statistics === "object"
      ? { ...base.statistics, ...own.statistics }
      : (own.statistics ?? base.statistics),
});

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

const compareOf = (raw: SeriesConfig["compare"], entity: string): Series["compare"] => {
  if (raw === undefined) return undefined;
  const { offset, name, color } = typeof raw === "object" ? raw : { offset: raw };
  if (offset === undefined) {
    throw new Error(`compare of ${entity} needs an offset, such as 1d`);
  }
  const given = calendarDuration(offset);
  const length = lengthOf(given);
  if (length === 0) throw new Error(`compare of ${entity} must not be zero`);
  return { duration: length < 0 ? minus(NO_TIME, given) : given, name, color };
};

const COMPARABLE = new Set<SeriesType>(["line", "area", "column", "scatter"]);

const comparisons = (series: Series[], chartType: ChartType): Series[] => {
  if (chartType !== "line") return [];
  return series
    .filter((item) => item.compare && COMPARABLE.has(item.type))
    .map((item, position): Series => {
      const index = series.length + position;
      const compare = item.compare ?? { duration: NO_TIME };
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
        compareOf: item.index,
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

const needsEntity = (what: string, id: string): never => {
  throw new Error(`${what} needs an entity; ${id} is a statistic without one`);
};

const extremasOf = (value: unknown, entity: string): Extremas => {
  if (typeof value === "boolean") return value;
  const chosen = oneOf(EXTREMAS, value, `show.extremas of ${entity}`) ?? "off";
  return chosen === "on" ? true : chosen === "off" ? false : chosen;
};

const normalizeSeries = (
  raw: SeriesConfig,
  index: number,
  chartType: ChartType,
  defaultType: SeriesType,
  pulse: boolean,
): Series => {
  const named = raw.entity as unknown;
  if (typeof named !== "string" || !/[.:]/.test(named)) {
    throw new Error(`Series ${index + 1} needs an entity, such as sensor.temperature`);
  }
  const entity = named;
  const bare = isStatistic(entity);
  if (bare && raw.attribute !== undefined) needsEntity("attribute", entity);
  if (bare && raw.data_attribute !== undefined) needsEntity("data_attribute", entity);
  if (bare && chartType === "timeline") needsEntity("chart_type timeline", entity);
  const type = oneOf(SERIES_TYPES, raw.type, `type of ${entity}`) ?? defaultType;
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
        : type === "band" || (bare && !raw.data_generator)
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
    compare: compareOf(raw.compare, entity),
    groupBy,
    statistics,
    transform: raw.transform ? compileTransform(raw.transform, entity) : undefined,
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
    thresholds: thresholds(raw.color_threshold, entity),
    aggregate: oneOf(FUNCS, raw.aggregate, `aggregate of ${entity}`),
    min: finite(raw.min, `min of ${entity}`),
    max: finite(raw.max, `max of ${entity}`),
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
      legend_value: show.legend_value ?? false,
      extremas: extremasOf(show.extremas, entity),
      datalabels: show.datalabels ?? false,
      pulse: show.pulse ?? (pulse && line),
    },
    echarts: raw.echarts,
    actions: parseActions(raw, entity),
  };
};

const spanUnit = (unit: string | undefined): string | undefined =>
  unit === "isoWeek" ? "week" : unit;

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

export const normalizeConfig = (input: unknown): Config => {
  if (!input || typeof input !== "object") throw new Error("Invalid configuration");
  const raw = withoutBlanks(input) as CardConfig;
  const named = raw.chart_type ?? "line";
  const alias =
    typeof named === "string" ? CHART_ALIASES[named.toLowerCase()] : undefined;
  const chartType = alias ?? oneOf(CHART_TYPES, named, "chart_type") ?? "line";
  const defaultType: SeriesType =
    raw.chart_type === "scatter" || chartType === "xy" ? "scatter" : "line";
  if (!Array.isArray(raw.series)) {
    throw new Error(
      "Add at least one entry under series, such as - entity: sensor.power",
    );
  }
  const effects = {
    glow: raw.effects?.glow ?? true,
    gradient: raw.effects?.gradient ?? true,
    pulse: raw.effects?.pulse ?? true,
    animation: raw.effects?.animation ?? true,
  };
  const actions = parseActions(raw, "the card");
  const base = raw.all_series_config ?? {};
  const series: Series[] = raw.series.map((item, index) =>
    normalizeSeries(merge(base, item), index, chartType, defaultType, effects.pulse),
  );
  for (const item of series) item.actions = { ...actions, ...item.actions };
  series.push(...comparisons(series, chartType));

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

  const graphSpan = calendarDuration(raw.graph_span ?? DEFAULT_SPAN[chartType]);
  if (lengthOf(graphSpan) <= 0) throw new Error("graph_span must be positive");
  const span = raw.span ?? {};
  if (span.start && span.end) throw new Error("Use either span.start or span.end");
  const updateIntervalMs = Math.max(
    MIN_UPDATE_INTERVAL,
    parseDuration(raw.update_interval ?? "15min"),
  );

  const header = raw.header ?? {};
  const showStates = header.show_states ?? chartType === "line";
  const title = raw.title;
  const heading = header.title ?? title;
  const rowsHeight =
    chartType === "timeline" ? 44 + series.length * 34 : 52 + series.length * 38;
  const binSize = finite(raw.bin_size, "bin_size");
  if (binSize !== undefined && binSize <= 0)
    throw new Error("bin_size must be positive");

  return {
    raw,
    title,
    chartType,
    graphSpan,
    span: {
      start: oneOf(SPAN_UNITS, spanUnit(span.start), "span.start"),
      end: oneOf(SPAN_UNITS, spanUnit(span.end), "span.end"),
      offset: optionalDuration(span.offset),
    },
    updateIntervalMs,
    height: cssSize(raw.height, DEFAULT_HEIGHT[chartType] || rowsHeight),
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
      showStates,
      colorize: header.colorize_states ?? true,
      showTrend: header.show_trend ?? true,
    },
    show: {
      legend: raw.show?.legend,
      zoom: zoomOf(raw.show?.zoom),
      nowMarker: raw.show?.now_marker,
      toolbox: raw.show?.toolbox ?? false,
      gridLines: raw.show?.grid_lines ?? true,
      stackTotal: raw.show?.stack_total ?? true,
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
    echartsOptions: raw.echarts_options,
  };
};
