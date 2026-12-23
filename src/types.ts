import type { Actions, ActionsConfig } from "./actions";
import type { Duration } from "./duration";
import type { Expression } from "./expression";
import type { EntityName, NamePart } from "./ha";

export const CHART_TYPES = [
  "line",
  "pie",
  "donut",
  "rose",
  "gauge",
  "radar",
  "heatmap",
  "calendar",
  "timeline",
  "sankey",
  "xy",
  "histogram",
  "time_in_range",
  "wind_rose",
  "treemap",
  "sunburst",
] as const;
export type ChartType = (typeof CHART_TYPES)[number];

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

export const SERIES_TYPES = [
  "line",
  "area",
  "column",
  "scatter",
  "band",
  "boxplot",
] as const;
export type SeriesType = (typeof SERIES_TYPES)[number];

export const CURVES = ["smooth", "straight", "stepline"] as const;
type Curve = (typeof CURVES)[number];

export const FUNCS = [
  "avg",
  "min",
  "max",
  "first",
  "last",
  "sum",
  "median",
  "delta",
  "diff",
  "count",
  "time_avg",
  "increase",
] as const;
export type Func = (typeof FUNCS)[number];

export const FILLS = ["last", "zero", "null"] as const;
export type Fill = (typeof FILLS)[number];

export const STAT_TYPES = ["mean", "min", "max", "sum", "state", "change"] as const;
export type StatType = (typeof STAT_TYPES)[number];

export const STAT_PERIODS = ["5minute", "hour", "day", "week", "month"] as const;
export type StatPeriod = (typeof STAT_PERIODS)[number];

export const FORECASTS = ["hourly", "daily", "twice_daily"] as const;
export type ForecastType = (typeof FORECASTS)[number];

export const ALIGNS = ["start", "middle", "end"] as const;
export type Align = (typeof ALIGNS)[number];

export const SPAN_UNITS = ["minute", "hour", "day", "week", "month", "year"] as const;
export const STACK_TYPES = ["normal", "percent"] as const;
export type StackType = (typeof STACK_TYPES)[number];
export type SpanUnit = (typeof SPAN_UNITS)[number] | "isoWeek";

type ExtendTo = "now" | "end" | false;

export const EXTREMAS = [
  "on",
  "off",
  "min",
  "max",
  "time",
  "min+time",
  "max+time",
] as const;
export type Extremas = boolean | Exclude<(typeof EXTREMAS)[number], "on" | "off">;

export const STATS = [
  "min",
  "max",
  "avg",
  "time_avg",
  "median",
  "sum",
  "diff",
  "range",
] as const;
export const LEVELS = ["min", "max", "avg", "time_avg", "median"] as const;
export type Stat = (typeof STATS)[number] | `p${number}`;

export const LINE_ENDS = ["end", "now"] as const;
type LineEnd = (typeof LINE_ENDS)[number];

export const RANGE_TYPES = ["buttons", "dropdown"] as const;
export const RANGE_POSITIONS = ["top", "header", "bottom"] as const;
export const RANGE_ALIGNS = ["start", "center", "end"] as const;

export const HEADER_SIZES = ["small", "medium", "large"] as const;
export const HEADER_MODES = ["stacked", "compact", "table"] as const;

export interface Threshold {
  value: number;
  color: string;
  name?: string;
}

export interface ThresholdConfig {
  value?: number;
  entity?: string;
  attribute?: string;
  transform?: string;
  color: string;
  name?: string;
}

export interface Limit extends Omit<ThresholdConfig, "transform"> {
  transform?: Transform;
}

export interface EndConfig {
  entity: string;
  attribute?: string;
  transform?: string;
}

export interface End extends Omit<EndConfig, "transform"> {
  transform?: Transform;
}

type NameConfig = string | NamePart | NamePart[];

interface SeriesShowConfig {
  in_header?: boolean;
  in_chart?: boolean;
  in_legend?: boolean;
  in_tooltip?: boolean;
  hidden_by_default?: boolean;
  weather_icons?: boolean;
  legend_value?: boolean;
  extremas?: boolean | (typeof EXTREMAS)[number];
  datalabels?: boolean;
  pulse?: boolean;
  header_stats?: string | string[];
  chart_stats?: string | string[];
}

export interface CompareConfig {
  offset?: string;
  name?: string;
  color?: string;
}

export interface SeriesConfig extends ActionsConfig {
  entity?: string;
  id?: string;
  formula?: string;
  name?: NameConfig;
  attribute?: string;
  type?: SeriesType;
  curve?: Curve;
  color?: string;
  opacity?: number;
  stroke_width?: number;
  stroke_dash?: number | number[];
  stack?: string;
  stack_group?: string;
  unit?: string;
  yaxis_id?: string;
  offset?: string;
  compare?: string | CompareConfig | (string | CompareConfig)[];
  group_by?: { func?: Func; duration?: string; fill?: Fill | null };
  history_only?: boolean;
  statistics?: boolean | { type?: StatType; period?: StatPeriod; align?: Align };
  transform?: string;
  upper?: string | { entity?: string; attribute?: string };
  forecast?: ForecastType;
  data_generator?: string;
  data_attribute?: string | string[];
  data_keys?: { time?: string; value?: string };
  invert?: boolean;
  float_precision?: number;
  color_threshold?: ThresholdConfig[];
  aggregate?: Func;
  min?: number | string | EndConfig;
  max?: number | string | EndConfig;
  source?: string | string[];
  state_colors?: Record<string, string>;
  extend_to?: ExtendTo;
  trendline?: boolean;
  moving_average?: string;
  percentiles?: number[];
  show?: SeriesShowConfig;
  echarts?: Record<string, unknown>;
}

interface MarkAreaConfig {
  entity: string;
  attribute?: string;
  name?: NameConfig;
  color?: string;
  state?: string | string[];
  above?: number;
  below?: number;
}

interface MarkLineConfig {
  entity?: string;
  attribute?: string;
  value?: number;
  name?: NameConfig;
  color?: string;
  yaxis_id?: string;
  extend_to?: LineEnd;
}

export interface YAxisConfig {
  id?: string;
  name?: string;
  unit?: string;
  min?: number | string;
  max?: number | string;
  decimals?: number;
  opposite?: boolean;
  show?: boolean;
  log?: boolean;
}

export interface SeriesChange extends Partial<SeriesConfig> {
  index?: number;
}

export interface PresetOptions extends Partial<
  Omit<CardConfig, "type" | "series" | "range_selector" | "energy_date_selection">
> {
  series?: SeriesChange[];
}

export interface PresetConfig {
  name: string;
  label?: string;
  icon?: string;
  range_label?: string;
  config?: PresetOptions;
}

export interface NavigationConfig {
  step?: string;
  show_range?: boolean;
  max?: number;
}

export interface RangeSelectorConfig extends NavigationConfig {
  presets?: (string | PresetConfig)[];
  type?: (typeof RANGE_TYPES)[number];
  position?: (typeof RANGE_POSITIONS)[number];
  align?: (typeof RANGE_ALIGNS)[number];
  default?: string;
  adapt_period?: boolean;
  shared?: boolean;
  navigation?: boolean | NavigationConfig;
}

export interface CardConfig extends ActionsConfig {
  type: string;
  title?: string;
  chart_type?: string;
  graph_span?: string;
  span?: { start?: SpanUnit; end?: SpanUnit; offset?: string };
  range_selector?: RangeSelectorConfig;
  update_interval?: string;
  height?: number | string;
  renderer?: "canvas" | "svg";
  stacked?: boolean;
  stack_type?: StackType | "100%";
  colors?: string[];
  series?: SeriesConfig[];
  all_series_config?: Partial<SeriesConfig>;
  yaxis?: YAxisConfig[];
  mark_areas?: MarkAreaConfig[];
  mark_lines?: MarkLineConfig[];
  header?: {
    show?: boolean;
    title?: string;
    standard_format?: boolean;
    size?: (typeof HEADER_SIZES)[number];
    mode?: (typeof HEADER_MODES)[number];
    show_states?: boolean;
    colorize_states?: boolean;
    show_trend?: boolean | "window";
  };
  show?: {
    legend?: boolean;
    zoom?: boolean | "slider" | "on" | "off";
    now_marker?: boolean;
    toolbox?: boolean;
    grid_lines?: boolean;
    stack_total?: boolean;
    background?: boolean;
  };
  effects?: {
    glow?: boolean;
    gradient?: boolean;
    pulse?: boolean;
    animation?: boolean;
    live_animation?: boolean;
  };
  hours_12?: boolean;
  group?: string;
  energy_date_selection?: boolean;
  collection_key?: string;
  bin_size?: number;
  min_flow?: number;
  energy_dashboard?: boolean;
  echarts_options?: Record<string, unknown>;
}

interface GroupBy {
  func: Func;
  duration: Duration;
  fill: Fill;
}

export interface Statistics {
  type: StatType;
  period: StatPeriod;
  align: Align;
}

export type Transform = (x: unknown, hass: unknown, entity: unknown) => unknown;
export type Generator = (
  entity: unknown,
  start: Date,
  end: Date,
  hass: unknown,
  series: unknown,
) => Promise<unknown>;

interface Compare {
  duration: Duration;
  name?: string;
  color?: string;
}

export interface Series {
  index: number;
  id: string;
  entity: string;
  name?: EntityName;
  attribute?: string;
  formula?: { expression: Expression; operands: ReadonlyMap<string, number> };
  everyPoint?: boolean;
  type: SeriesType;
  curve: Curve;
  color?: string;
  opacity?: number;
  strokeWidth: number;
  strokeDash?: number | number[];
  stack?: string;
  unit?: string;
  yaxisId?: string;
  offset: Duration;
  compares: (Omit<Compare, "duration"> & { duration?: Duration; spans?: number })[];
  compare?: Compare;
  compareOf?: number;
  compareRank?: number;
  upper?: { entity: string; attribute?: string };
  upperOf?: number;
  groupBy?: GroupBy;
  statistics?: Partial<Statistics>;
  historyOnly: boolean;
  transform?: Transform;
  forecast?: ForecastType;
  generator?: Generator;
  dataAttribute?: string[];
  dataKeys: { time?: string; value?: string };
  invert: boolean;
  precision?: number;
  thresholds: Threshold[];
  limits?: Limit[];
  aggregate?: Func;
  min?: number;
  max?: number;
  ends?: { min?: End; max?: End };
  source?: string;
  ancestors: string[];
  stateColors: Record<string, string>;
  extendTo: ExtendTo;
  trendline: boolean;
  movingAverageMs?: number;
  percentiles: number[];
  show: Required<
    Omit<SeriesShowConfig, "extremas" | "header_stats" | "chart_stats">
  > & { extremas: Extremas; header_stats: Stat[]; chart_stats: Stat[] };
  actions: Actions;
  echarts?: Record<string, unknown>;
  role?: "mark_area" | "compare" | "upper" | "operand";
  marks?: { states?: string[]; above?: number; below?: number };
}

export interface MarkLine {
  entity?: string;
  attribute?: string;
  value?: number;
  name?: EntityName;
  color?: string;
  yaxisId?: string;
  extendTo: LineEnd;
}

export type PeriodLabel = (start: Date, end: Date, hass: unknown) => unknown;

export interface Preset {
  name: string;
  label?: string;
  icon?: string;
  period?: string | PeriodLabel;
  options?: PresetOptions;
  window?: Pick<CardConfig, "graph_span" | "span">;
}

export interface RangeSelector {
  type: (typeof RANGE_TYPES)[number];
  position: (typeof RANGE_POSITIONS)[number];
  align: (typeof RANGE_ALIGNS)[number];
  first: string;
  adapt: boolean;
  shared: boolean;
  navigation?: { step?: Duration; showRange: boolean; max: number };
  presets: Preset[];
}

export interface Config {
  raw: CardConfig;
  title?: string;
  chartType: ChartType;
  graphSpan: Duration;
  span: { start?: SpanUnit; end?: SpanUnit; offset: Duration };
  range?: RangeSelector;
  led?: boolean;
  bar: boolean;
  updateIntervalMs: number;
  height: string;
  renderer: "canvas" | "svg";
  stacked: boolean;
  stackType: StackType;
  colors?: string[];
  series: Series[];
  yaxis: YAxisConfig[];
  actions: Actions;
  markLines: MarkLine[];
  header: {
    show: boolean;
    title?: string;
    standard: boolean;
    size: (typeof HEADER_SIZES)[number];
    mode: (typeof HEADER_MODES)[number];
    showStates: boolean;
    colorize: boolean;
    showTrend: boolean;
    trendOver: "compare" | "window";
  };
  show: {
    legend?: boolean;
    zoom: boolean | "slider";
    nowMarker?: boolean;
    toolbox: boolean;
    gridLines: boolean;
    stackTotal: boolean;
    background: boolean;
  };
  effects: {
    glow: boolean;
    gradient: boolean;
    pulse: boolean;
    animation: boolean;
    liveAnimation: boolean;
  };
  hours12?: boolean;
  group?: string;
  energy?: { key: string };
  binSize?: number;
  minFlow: number;
  energyDashboard: boolean;
  echartsOptions?: Record<string, unknown>;
}

export type Point = [number, number | null];
