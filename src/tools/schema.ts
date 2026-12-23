import { UNIT_MS } from "../duration";
import type { NamePart } from "../ha";
import { SERIES_ACTIONS } from "../choose";
import { BUILT_IN_NAMES, CALENDAR_PRESET } from "../range";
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
  SERIES_TYPES,
  LEVELS,
  LINE_ENDS,
  RANGE_ALIGNS,
  RANGE_POSITIONS,
  RANGE_TYPES,
  SPAN_UNITS,
  STACK_TYPES,
  STAT_PERIODS,
  STAT_TYPES,
  STATS,
  type CardConfig,
  type CompareConfig,
  type EndConfig,
  type NavigationConfig,
  type PresetConfig,
  type RangeSelectorConfig,
  type SeriesChange,
  type SeriesConfig,
  type ThresholdConfig,
  type YAxisConfig,
} from "../types";

export type JsonType =
  "string" | "number" | "integer" | "boolean" | "object" | "array" | "null";

export interface Schema {
  $schema?: string;
  $id?: string;
  $ref?: string;
  title?: string;
  description?: string;
  markdownDescription?: string;
  default?: unknown;
  examples?: unknown[];
  type?: JsonType | JsonType[];
  enum?: unknown[];
  const?: unknown;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  items?: Schema;
  minItems?: number;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
  anyOf?: Schema[];
  allOf?: Schema[];
  if?: Schema;
  then?: Schema;
  else?: Schema;
  definitions?: Record<string, Schema>;
  errorMessage?: string;
  patternErrorMessage?: string;
  deprecationMessage?: string;
}

type Props<T> = { [K in keyof Required<T>]: Schema };

export const CARD_TYPE = "custom:echarts-card";

const anyCase = (word: string): string =>
  word.replace(
    /[a-z]/gi,
    (letter) => `[${letter.toLowerCase()}${letter.toUpperCase()}]`,
  );

const UNITS = Object.keys(UNIT_MS)
  .sort((a, b) => b.length - a.length)
  .map(anyCase)
  .join("|");

const NUMBER = String.raw`-?\d+(?:\.\d+)?`;

const object = (properties: Record<string, Schema>, required?: string[]): Schema => ({
  type: "object",
  properties,
  ...(required ? { required } : {}),
  additionalProperties: false,
});

const list = (items: Schema): Schema => ({ type: "array", items });

const ref = (name: string): Schema => ({ $ref: `#/definitions/${name}` });

const flag: Schema = { type: "boolean" };
const text: Schema = { type: ["string", "number"] };
const number: Schema = { type: "number" };
const color: Schema = { title: "color", type: "string" };
const code: Schema = { title: "JavaScript", type: "string" };
const anything: Schema = { type: "object", additionalProperties: true };

const duration: Schema = {
  title: "duration",
  anyOf: [
    {
      type: "string",
      pattern: String.raw`^\s*[+-]?\s*(?:\d+(?:\.\d+)?\s*(?:${UNITS})\s*)+$`,
    },
    { type: "number" },
  ],
  errorMessage: "Use a duration such as 90s, 30min, 6h, 2d, 1w, 1month or 1y.",
};

const entity: Schema = {
  title: "entity id",
  type: "string",
  pattern: "^[a-z0-9_]+\\.[a-z0-9_]+$",
  patternErrorMessage: "Use an entity id such as sensor.power.",
};

const entityOrStatistic: Schema = {
  title: "entity or statistic id",
  type: "string",
  pattern: "^[a-z0-9_]+[.:][a-z0-9_]+$",
  patternErrorMessage:
    "Use an entity id such as sensor.power, or a statistic's such as opower:energy.",
};

const namePart = object(
  {
    type: { enum: ["entity", "device", "parent_device", "area", "floor", "text"] },
    text,
  } satisfies Props<NamePart>,
  ["type"],
);

const entityName: Schema = {
  anyOf: [text, namePart, list(namePart)],
  errorMessage:
    "Use a text, or a list of parts such as [{ type: area }, { type: entity }].",
};

const action: Schema = {
  title: "action",
  type: "object",
  required: ["action"],
  properties: {
    action: {
      type: "string",
      examples: [
        "more-info",
        "toggle",
        "navigate",
        "url",
        "perform-action",
        "assist",
        "fire-dom-event",
        "none",
        ...SERIES_ACTIONS,
      ],
    },
  },
  additionalProperties: true,
  errorMessage: "Use an action, such as { action: more-info }.",
};

const bound: Schema = {
  anyOf: [
    { type: "number" },
    {
      type: "string",
      pattern: String.raw`^\s*(?:auto|~\s*${NUMBER}|~?\s*[a-z_][a-z0-9_]*\.[a-z0-9_]+|\|\s*[+-]\s*\d+(?:\.\d+)?\s*\||${NUMBER})\s*$`,
    },
  ],
  errorMessage:
    'Use a number, "~10", "|+2|", an entity such as input_number.limit, or auto.',
};

const func: Schema = { enum: [...FUNCS] };

const end: Schema = {
  anyOf: [
    number,
    {
      type: "string",
      pattern: String.raw`^\s*(?:[a-z0-9_]+\.[a-z0-9_]+|${NUMBER})\s*$`,
    },
    object(
      {
        entity,
        attribute: { type: "string" },
        transform: code,
      } satisfies Props<EndConfig>,
      ["entity"],
    ),
  ],
  errorMessage:
    "Use a number, or an entity with it, such as input_number.limit or { entity: input_number.limit, transform: return x * 1.2; }.",
};

const threshold: Schema = {
  ...object(
    {
      value: number,
      entity,
      attribute: { type: "string" },
      transform: code,
      color,
      name: text,
    } satisfies Props<ThresholdConfig>,
    ["color"],
  ),
  anyOf: [{ required: ["value"] }, { required: ["entity"] }],
};

const groupBy = object({
  func: { enum: [...FUNCS, "raw"] },
  duration,
  fill: { enum: [...FILLS, null] },
} satisfies Props<NonNullable<SeriesConfig["group_by"]>>);

const statistics = object({
  type: { enum: [...STAT_TYPES] },
  period: { enum: [...STAT_PERIODS] },
  align: { enum: [...ALIGNS] },
} satisfies Props<Exclude<SeriesConfig["statistics"], boolean | undefined>>);

const earlier: Schema = {
  title: "duration or spans",
  anyOf: [
    duration,
    {
      type: "string",
      pattern: String.raw`^\s*[+-]?\s*\d+\s*[sS][pP][aA][nN][sS]?\s*$`,
    },
  ],
  errorMessage: "Use a duration such as 1d or 1w, or 1span for the period before.",
};

const compare = object({
  offset: earlier,
  name: text,
  color,
} satisfies Props<CompareConfig>);

const upper = object({
  entity: entityOrStatistic,
  attribute: { type: "string" },
} satisfies Props<Exclude<SeriesConfig["upper"], string | undefined>>);

const stats = (known: readonly string[]): Schema => {
  const stat: Schema = {
    anyOf: [
      { enum: [...known] },
      { type: "string", pattern: String.raw`^p(?:100|\d{1,2}(?:\.\d+)?)$` },
    ],
    errorMessage: `Use any of ${known.join(", ")}, or a percentile such as p95.`,
  };
  return { anyOf: [stat, list(stat)], errorMessage: stat.errorMessage };
};

const seriesShow = object({
  in_header: {
    type: "boolean",
    errorMessage:
      "Use true or false. For apexcharts-card's before_now, after_now or raw, set aggregate instead.",
  },
  in_chart: flag,
  in_legend: flag,
  in_tooltip: flag,
  hidden_by_default: flag,
  weather_icons: flag,
  legend_value: flag,
  extremas: { enum: [true, false, ...EXTREMAS] },
  datalabels: flag,
  pulse: flag,
  header_stats: stats(STATS),
  chart_stats: stats(LEVELS),
} satisfies Props<NonNullable<SeriesConfig["show"]>>);

const SERIES = {
  entity: entityOrStatistic,
  id: {
    type: "string",
    pattern: String.raw`^(?!(?:min|max|abs)$)[\p{L}_][\p{L}\p{N}_]*$`,
    errorMessage:
      "Use one word of letters, digits and _, such as price; not min, max or abs.",
  },
  formula: { type: "string" },
  name: entityName,
  attribute: { type: "string" },
  type: { enum: [...SERIES_TYPES] },
  curve: { enum: [...CURVES, "monotoneCubic"] },
  color,
  opacity: { type: "number", minimum: 0, maximum: 1 },
  stroke_width: { type: "number", minimum: 0 },
  stroke_dash: {
    anyOf: [
      { type: "number", minimum: 0 },
      { ...list({ type: "number", exclusiveMinimum: 0 }), minItems: 1 },
    ],
    errorMessage: "Use a length such as 5, or a list of them such as [8, 4].",
  },
  stack: text,
  stack_group: text,
  unit: { type: "string" },
  yaxis_id: text,
  offset: duration,
  compare: {
    anyOf: [earlier, compare, list({ anyOf: [earlier, compare] })],
    errorMessage: earlier.errorMessage,
  },
  group_by: groupBy,
  history_only: flag,
  statistics: { anyOf: [flag, statistics] },
  transform: code,
  upper: { anyOf: [entityOrStatistic, upper] },
  forecast: { enum: [...FORECASTS] },
  data_generator: code,
  data_attribute: { anyOf: [{ type: "string" }, list({ type: "string" })] },
  data_keys: object({ time: { type: "string" }, value: { type: "string" } }),
  invert: flag,
  float_precision: { type: "integer", minimum: 0 },
  color_threshold: list(threshold),
  aggregate: func,
  min: end,
  max: end,
  source: { anyOf: [text, list(text)] },
  state_colors: { type: "object", additionalProperties: color },
  extend_to: { enum: ["now", "end", false] },
  trendline: flag,
  moving_average: duration,
  percentiles: {
    anyOf: [
      { type: "number", minimum: 0, maximum: 100 },
      list({ type: "number", minimum: 0, maximum: 100 }),
    ],
  },
  show: seriesShow,
  echarts: anything,
  tap_action: action,
  hold_action: action,
  double_tap_action: action,
} satisfies Props<SeriesConfig>;

const yaxis = object({
  id: text,
  name: text,
  unit: { type: "string" },
  min: bound,
  max: bound,
  decimals: { type: "integer", minimum: 0 },
  opposite: flag,
  show: flag,
  log: flag,
} satisfies Props<YAxisConfig>);

const markArea = object(
  {
    entity,
    attribute: { type: "string" },
    name: entityName,
    color,
    state: {
      anyOf: [
        { type: ["string", "number", "boolean"] },
        list({ type: ["string", "number", "boolean"] }),
      ],
    },
    above: number,
    below: number,
  } satisfies Props<NonNullable<CardConfig["mark_areas"]>[number]>,
  ["entity"],
);

const markLine: Schema = {
  ...object({
    entity,
    attribute: { type: "string" },
    value: number,
    name: entityName,
    color,
    yaxis_id: text,
    extend_to: { enum: [...LINE_ENDS] },
  } satisfies Props<NonNullable<CardConfig["mark_lines"]>[number]>),
  anyOf: [{ required: ["entity"] }, { required: ["value"] }],
  errorMessage: "Give each mark line an entity or a value.",
};

const spanUnit: Schema = { enum: [...SPAN_UNITS, "isoWeek"] };

const preset = object(
  {
    name: text,
    label: text,
    icon: { type: "string" },
    range_label: { type: "string" },
    config: ref("preset_config"),
  } satisfies Props<PresetConfig>,
  ["name"],
);

const navigation = {
  step: duration,
  show_range: flag,
  max: { type: "integer", minimum: 0 },
} satisfies Props<NavigationConfig>;

const rangeSelector = object(
  {
    presets: list({
      anyOf: [
        {
          title: "built-in preset",
          type: "string",
          pattern: String.raw`^(?:${BUILT_IN_NAMES.join("|")}|${CALENDAR_PRESET}|last_(?:\d+(?:\.\d+)?\s*(?:${UNITS})\s*)+)$`,
        },
        ref("preset"),
      ],
      errorMessage: `Use one of ${BUILT_IN_NAMES.join(", ")}, ${CALENDAR_PRESET}, last_ and a duration such as last_24h, or a name with a config.`,
    }),
    type: { enum: [...RANGE_TYPES] },
    position: { enum: [...RANGE_POSITIONS] },
    align: { enum: [...RANGE_ALIGNS] },
    default: text,
    adapt_period: flag,
    shared: flag,
    navigation: { anyOf: [flag, object(navigation)] },
    ...navigation,
  } satisfies Props<RangeSelectorConfig>,
  ["presets"],
);

const CARD = {
  type: { const: CARD_TYPE },
  title: text,
  chart_type: {
    title: "chart type",
    enum: [...new Set([...CHART_TYPES, ...Object.keys(CHART_ALIASES), "radialBar"])],
  },
  graph_span: duration,
  span: object({
    start: spanUnit,
    end: spanUnit,
    offset: duration,
  } satisfies Props<NonNullable<CardConfig["span"]>>),
  range_selector: rangeSelector,
  update_interval: duration,
  height: { title: "CSS length", type: ["number", "string"] },
  renderer: { enum: ["canvas", "svg"] },
  stacked: flag,
  stack_type: { enum: [...STACK_TYPES, "100%"] },
  colors: list(color),
  series: list(ref("series")),
  all_series_config: { allOf: [ref("series_options")] },
  yaxis: list(ref("yaxis")),
  mark_areas: list(ref("mark_area")),
  mark_lines: list(ref("mark_line")),
  header: object({
    show: flag,
    title: text,
    standard_format: flag,
    size: { enum: [...HEADER_SIZES] },
    mode: { enum: [...HEADER_MODES] },
    show_states: flag,
    colorize_states: flag,
    show_trend: { enum: [true, false, "window"] },
  } satisfies Props<NonNullable<CardConfig["header"]>>),
  show: object({
    legend: flag,
    zoom: { enum: [true, false, "on", "off", "slider"] },
    now_marker: flag,
    toolbox: flag,
    grid_lines: flag,
    stack_total: flag,
    background: flag,
  } satisfies Props<NonNullable<CardConfig["show"]>>),
  effects: object({
    glow: flag,
    gradient: flag,
    pulse: flag,
    animation: flag,
    live_animation: flag,
  } satisfies Props<NonNullable<CardConfig["effects"]>>),
  hours_12: flag,
  group: text,
  energy_date_selection: flag,
  collection_key: text,
  bin_size: { type: "number", exclusiveMinimum: 0 },
  min_flow: { type: "number", minimum: 0 },
  energy_dashboard: flag,
  echarts_options: anything,
  tap_action: action,
  hold_action: action,
  double_tap_action: action,
} satisfies Props<CardConfig>;

export const HOST_OPTIONS: Readonly<Record<string, Schema>> = {
  grid_options: {
    type: "object",
    description: "The card's size in a sections view, as Home Assistant sets it.",
  },
  layout_options: {
    type: "object",
    description: "The card's size in a sections view, from Home Assistant 2024.",
  },
  view_layout: { type: "object", description: "Where layout-card places the card." },
  visibility: { type: "array", description: "When Home Assistant shows the card." },
  card_mod: { type: "object", description: "Styles for card-mod." },
};

const leftover = (deprecationMessage: string): Schema => ({ deprecationMessage });

export const LEFTOVERS: Readonly<Record<string, Schema>> = {
  apex_config: leftover(
    "From apexcharts-card: rename it to echarts_options, with ECharts' option names.",
  ),
  now: leftover("From apexcharts-card: use show.now_marker instead."),
  brush: leftover("From apexcharts-card: use show.zoom: slider instead."),
  experimental: leftover(
    "From apexcharts-card: leave it out; color_threshold works without it.",
  ),
  cache: leftover("Not needed: the card keeps what it has loaded."),
  locale: leftover("Not needed: the language comes from your profile."),
};

const except = (
  properties: Record<string, Schema>,
  ...names: string[]
): Record<string, Schema> =>
  Object.fromEntries(
    Object.entries(properties).filter(([name]) => !names.includes(name)),
  );

export const SCHEMA: Schema = {
  definitions: {
    card: {
      ...object({ ...CARD, ...HOST_OPTIONS, ...LEFTOVERS }, ["type"]),
      if: {
        anyOf: [
          {
            properties: { energy_dashboard: { const: true } },
            required: ["energy_dashboard"],
          },
          { required: ["range_selector", "group"] },
        ],
      },
      else: { required: ["series"] },
    },
    series_options: object(SERIES),
    series: {
      allOf: [ref("series_options")],
      anyOf: [{ required: ["entity"] }, { required: ["formula"] }],
      errorMessage: "Give each series an entity or a formula.",
    },
    preset,
    preset_config: object({
      ...except(CARD, "type", "series", "range_selector", "energy_date_selection"),
      series: list(ref("series_change")),
      ...LEFTOVERS,
    }),
    series_change: {
      ...object({
        ...SERIES,
        index: { type: "integer", minimum: 0 },
      } satisfies Props<SeriesChange>),
      anyOf: [{ required: ["entity"] }, { required: ["index"] }],
      errorMessage: "Give each change the entity or the index of a series.",
    },
    yaxis,
    mark_area: markArea,
    mark_line: markLine,
  },
};

export const CARD_REF = ref("card");

export const SERIES_OPTIONS: readonly string[] = Object.keys(SERIES);
export const CARD_OPTIONS: readonly string[] = Object.keys(CARD);
