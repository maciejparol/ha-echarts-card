import { calendarDuration, isZero, lengthOf } from "./duration";
import { language, type Formatter } from "./format";
import { firstWeekday, isStatistic, type HomeAssistant } from "./ha";
import { localizer, type Localize } from "./localize";
import { mergeSeries, overlay } from "./merge";
import { formatPattern } from "./pattern";
import { addUnits, computeSpan, MONDAY, move, startOf, type Span } from "./span";
import {
  CHART_ALIASES,
  type CardConfig,
  type Config,
  type Preset,
  type RangeSelector,
  type SeriesChange,
  type SeriesConfig,
  type StatPeriod,
} from "./types";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type Unit = "day" | "week" | "month" | "year";

const CALENDAR: Readonly<Record<string, { unit: Unit; ago: 0 | 1 }>> = {
  today: { unit: "day", ago: 0 },
  yesterday: { unit: "day", ago: 1 },
  this_week: { unit: "week", ago: 0 },
  last_week: { unit: "week", ago: 1 },
  this_month: { unit: "month", ago: 0 },
  last_month: { unit: "month", ago: 1 },
  this_year: { unit: "year", ago: 0 },
  last_year: { unit: "year", ago: 1 },
};

export const BUILT_IN_NAMES = Object.keys(CALENDAR);

export const CALENDAR_PRESET = "calendar";

const ROLLING = /^last_(\d.*)$/;

export const builtIn = (
  name: string,
): Pick<CardConfig, "graph_span" | "span"> | undefined => {
  const whole = CALENDAR[name];
  if (whole) {
    const { unit, ago } = whole;
    return {
      graph_span: `1${unit}`,
      span: { start: unit, ...(ago ? { offset: `-1${unit}` } : {}) },
    };
  }
  const length = ROLLING.exec(name)?.[1];
  if (length === undefined) return undefined;
  try {
    return lengthOf(calendarDuration(length)) > 0
      ? { graph_span: length, span: undefined }
      : undefined;
  } catch {
    return undefined;
  }
};

interface Buckets {
  period: StatPeriod;
  duration: string;
}

const bucketsFor = (length: number): Buckets => {
  if (length <= 6 * HOUR) return { period: "5minute", duration: "5min" };
  if (length <= 2 * DAY) return { period: "hour", duration: "1h" };
  if (length <= 62 * DAY) return { period: "day", duration: "1d" };
  return { period: "month", duration: "1month" };
};

export const bucketLength = ({ start, end }: Span): number =>
  lengthOf(calendarDuration(bucketsFor(end - start).duration));

const adapt = (series: SeriesConfig, { period, duration }: Buckets): SeriesConfig => {
  const {
    statistics,
    group_by: group,
    type,
    entity,
    upper,
    data_generator: code,
  } = series;
  const fromStatistics =
    Boolean(statistics) ||
    (type === "band" && !upper) ||
    (isStatistic(entity) && !code);
  return {
    ...series,
    ...(fromStatistics
      ? {
          statistics: { ...(typeof statistics === "object" ? statistics : {}), period },
        }
      : {}),
    ...(group && (group.func as string | undefined) !== "raw"
      ? { group_by: { ...group, duration } }
      : {}),
  };
};

const picked = (series: readonly SeriesConfig[], change: SeriesChange): number => {
  const { index, entity, attribute } = change;
  if (index !== undefined) {
    if (series[index]) return index;
    throw new Error(`there is no series with index ${index}; the first one is 0`);
  }
  if (entity === undefined) {
    throw new Error(
      "each change under series needs the entity or the index of a series",
    );
  }
  const matches = series.flatMap((item, at) =>
    item.entity === entity && (attribute === undefined || item.attribute === attribute)
      ? [at]
      : [],
  );
  const [at] = matches;
  if (at === undefined) throw new Error(`no series has the entity ${entity}`);
  if (matches.length > 1) {
    throw new Error(`more than one series has the entity ${entity}; use index instead`);
  }
  return at;
};

const PICKS = new Set(["index", "entity", "attribute"]);

const changed = (series: SeriesConfig[], change: SeriesChange): SeriesConfig[] => {
  const at = picked(series, change);
  const own = Object.fromEntries(
    Object.entries(change).filter(([key]) => !PICKS.has(key)),
  );
  return series.map((item, index) => (index === at ? overlay(item, own) : item));
};

const drawsTime = ({ chart_type: type = "line" }: CardConfig): boolean =>
  (CHART_ALIASES[type.toLowerCase()] ?? type) === "line";

export const presetConfig = (
  raw: CardConfig,
  range: RangeSelector,
  preset: Preset,
): CardConfig => {
  const {
    series: changes = [],
    all_series_config: over,
    span,
    ...options
  } = preset.options ?? {};
  const window = preset.window ?? builtIn(preset.name);
  const config: CardConfig = {
    ...overlay({ ...raw, ...window }, options),
    range_selector: undefined,
    all_series_config: undefined,
  };
  if (span) config.span = span;
  const buckets =
    range.adapt && window && drawsTime(config)
      ? bucketsFor(lengthOf(calendarDuration(window.graph_span ?? config.graph_span)))
      : undefined;
  const series = (raw.series ?? []).map((item) => {
    const own = mergeSeries(raw.all_series_config ?? {}, item);
    return overlay(buckets ? adapt(own, buckets) : own, over);
  });
  if (series.length === 0) return { ...config, series };
  return { ...config, series: changes.reduce(changed, series) };
};

export const stepped = (
  config: Config,
  now: number,
  steps: number,
  firstDay = MONDAY,
): Span => {
  const by = config.range?.navigation?.step ?? config.graphSpan;
  return computeSpan(move(now, by, steps), config.graphSpan, config.span, firstDay);
};

const dayOf = (text: string): number | undefined => {
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text) ?? [];
  if (year === undefined || Number(year) < 1970) return undefined;
  return new Date(Number(year), Number(month) - 1, Number(day)).getTime();
};

export const dayText = (at: number): string => {
  const date = new Date(at);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
};

export const pickedSpan = (from: string, to: string): Span | undefined => {
  const days = [dayOf(from), dayOf(to)];
  const [one, other] = days;
  if (one === undefined || other === undefined) return undefined;
  return {
    start: Math.min(one, other),
    end: addUnits(Math.max(one, other), "day", 1),
  };
};

export const pickedWindow = ({ start, end }: Span): Preset["window"] => {
  const from = new Date(start);
  const to = new Date(end);
  const months =
    (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
  const whole = start === startOf(start, "month") && end === startOf(end, "month");
  return {
    graph_span: whole ? `${months}month` : `${Math.round((end - start) / DAY)}d`,
    span: { start: "day" },
  };
};

export const steppedPick = (config: Config, picked: Span, steps: number): Span => {
  const by = config.range?.navigation?.step ?? config.graphSpan;
  const start = move(picked.start, by, steps);
  return { start, end: steps === 0 ? picked.end : move(start, config.graphSpan) };
};

const JUST_ENDED = 2 * 60_000;

export const isPast = (config: Config, span: Span, now: number): boolean =>
  (config.range !== undefined || config.led === true) && span.end < now - JUST_ENDED;

const capital = (text: string, lang: string): string =>
  text.charAt(0).toLocaleUpperCase(lang) + text.slice(1);

const FIELDS = { week: "weekOfYear", month: "month", year: "year" } as const;

export const presetLabel = (
  { name, label }: Preset,
  hass: HomeAssistant | undefined,
): string => {
  if (label !== undefined) return label;
  const whole = CALENDAR[name];
  if (name === CALENDAR_PRESET) return localizer(language(hass))("range.custom");
  if (!whole) return ROLLING.exec(name)?.[1] ?? name;
  const { unit, ago } = whole;
  const lang = language(hass);
  const text =
    ago === 0 && unit !== "day"
      ? new Intl.DisplayNames(lang, { type: "dateTimeField" }).of(FIELDS[unit])
      : new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(
          ago ? -1 : 0,
          unit,
        );
  return capital(text ?? name, lang);
};

const rolls = ({ span }: Config): boolean =>
  span.start === undefined && span.end === undefined && isZero(span.offset);

interface Shown {
  config: Config;
  preset: Preset;
  span: Span;
  now: number;
  steps: number;
  hass: HomeAssistant;
  fmt: Formatter;
  t: Localize;
}

export const periodLabel = ({
  config,
  preset,
  span,
  now,
  steps,
  hass,
  fmt,
  t,
}: Shown): string => {
  const { period } = preset;
  if (typeof period === "function") {
    return String(period(new Date(span.start), new Date(span.end - 1), hass));
  }
  if (period !== undefined) {
    return formatPattern(period, span.start, language(hass), firstWeekday(hass));
  }
  const length =
    rolls(config) && steps === 0 ? fmt.length(config.graphSpan) : undefined;
  return length === undefined
    ? capital(fmt.period(span, now), language(hass))
    : t("range.last").replace("{length}", length);
};
