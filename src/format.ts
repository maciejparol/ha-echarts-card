import { lengthOf, type Duration } from "./duration";
import { firstWeekday, type HomeAssistant } from "./ha";
import { addUnits, startOf, type Span } from "./span";

const NUMBER_LOCALES: Readonly<Record<string, string | undefined>> = {
  comma_decimal: "en-US",
  decimal_comma: "de",
  space_comma: "fr",
};

export const language = (hass: HomeAssistant | undefined): string =>
  hass?.locale?.language ?? hass?.language ?? navigator.language;

const numberLocale = (hass: HomeAssistant | undefined): string | undefined => {
  const format = hass?.locale?.number_format;
  if (format === "system") return undefined;
  return (format && NUMBER_LOCALES[format]) ?? language(hass);
};

const timeZone = (hass: HomeAssistant | undefined): string | undefined =>
  hass?.locale?.time_zone === "server" ? hass.config.time_zone : undefined;

const hour12 = (
  hass: HomeAssistant | undefined,
  forced?: boolean,
): boolean | undefined => {
  if (forced !== undefined) return forced;
  const format = hass?.locale?.time_format;
  if (format === "12") return true;
  if (format === "24") return false;
  return undefined;
};

const TIGHT_UNITS = new Set(["%", "°", "″", "′"]);

export const withUnit = (text: string, unit: string | undefined): string =>
  unit ? `${text}${TIGHT_UNITS.has(unit) ? "" : " "}${unit}` : text;

export interface Formatter {
  number(value: number, decimals?: number): string;
  compact(value: number, decimals?: number): string;
  value(value: number | null, unit?: string, decimals?: number): string;
  time(at: number): string;
  date(at: number): string;
  dateTime(at: number): string;
  weekday(at: number): string;
  month(at: number): string;
  duration(ms: number): string;
  percent(value: number): string;
  ago(duration: Duration): string;
  period(span: Span, now: number): string;
  length(duration: Duration): string | undefined;
}

const DAY = 86_400_000;
const WHOLE = ["day", "week", "month", "year"] as const;
const LENGTHS: [unit: "day" | "hour" | "minute", ms: number][] = [
  ["day", DAY],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

const AGO: [Intl.RelativeTimeFormatUnit, number][] = [
  ["week", 7 * 86_400_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

export const formatter = (
  hass: HomeAssistant | undefined,
  hours12?: boolean,
): Formatter => {
  const locale = numberLocale(hass);
  const grouping = hass?.locale?.number_format !== "none";
  const lang = language(hass);
  const zone = timeZone(hass);
  const h12 = hour12(hass, hours12);
  const numbers = new Map<string, Intl.NumberFormat>();
  const numberFormat = (key: string, options: Intl.NumberFormatOptions) => {
    let format = numbers.get(key);
    if (!format) {
      format = new Intl.NumberFormat(locale, { useGrouping: grouping, ...options });
      numbers.set(key, format);
    }
    return format;
  };
  const dates = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(lang, { timeZone: zone, hour12: h12, ...options });
  const time = dates({ hour: "2-digit", minute: "2-digit" });
  const date = dates({ day: "numeric", month: "short" });
  const dateTime = dates({
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const weekday = dates({ weekday: "short" });
  const month = dates({ month: "short", year: "numeric" });
  const relative = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  const local = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(lang, options);
  const long = (unit: "year" | "month" | "day" | "hour" | "minute", count: number) =>
    new Intl.NumberFormat(lang, { style: "unit", unit, unitDisplay: "long" }).format(
      count,
    );
  const units = (unit: "day" | "hour" | "minute") =>
    new Intl.NumberFormat(lang, { style: "unit", unit, unitDisplay: "narrow" });
  const days = units("day");
  const hours = units("hour");
  const minutes = units("minute");
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  });

  const number = (value: number, decimals?: number): string =>
    numberFormat(`n${decimals ?? ""}`, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals ?? 2,
    }).format(value);

  return {
    number,
    compact: (value, decimals) =>
      Math.abs(value) >= 10_000
        ? numberFormat("compact", {
            notation: "compact",
            maximumFractionDigits: 1,
          }).format(value)
        : number(value, decimals),
    value: (value, unit, decimals) =>
      value === null ? "—" : withUnit(number(value, decimals), unit),
    time: (at) => time.format(at),
    date: (at) => date.format(at),
    dateTime: (at) => dateTime.format(at),
    weekday: (at) => weekday.format(at),
    ago: (duration) => {
      const { months, ms } = duration;
      if (months !== 0 && ms === 0) {
        return months % 12 === 0
          ? relative.format(-Math.abs(months / 12), "year")
          : relative.format(-Math.abs(months), "month");
      }
      const size = Math.abs(lengthOf(duration));
      const [unit, length] = AGO.find(
        ([, length]) => size >= length && size % length === 0,
      ) ?? ["minute", 60_000];
      return relative.format(-Math.round(size / length), unit);
    },
    month: (at) => month.format(at),
    period: ({ start, end }, now) => {
      const unit = WHOLE.find(
        (one) =>
          start === startOf(start, one, firstWeekday(hass)) &&
          end === addUnits(start, one, 1),
      );
      if (unit === "year") return local({ year: "numeric" }).format(start);
      if (unit === "month")
        return local({ month: "long", year: "numeric" }).format(start);
      if (unit === "day") {
        const days = Math.round((start - startOf(now, "day")) / DAY);
        if (Math.abs(days) <= 1) return relative.format(days, "day");
        const sameYear = startOf(start, "year") === startOf(now, "year");
        return local({
          weekday: "short",
          day: "numeric",
          month: "short",
          ...(sameYear ? {} : { year: "numeric" }),
        }).format(start);
      }
      const days: Intl.DateTimeFormatOptions = {
        day: "numeric",
        month: "short",
        year: "numeric",
      };
      if (start === startOf(start, "day") && end === startOf(end, "day")) {
        return local(days).formatRange(start, end - 1);
      }
      if (end - start > 2 * DAY) return dates(days).formatRange(start, end);
      return dates({
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).formatRange(start, end);
    },
    length: ({ months, ms }) => {
      if (months !== 0) {
        if (ms !== 0 || months === 1) return undefined;
        const years = months / 12;
        return Number.isInteger(years) && years > 1
          ? long("year", years)
          : long("month", months);
      }
      const found = LENGTHS.find(([, size]) => ms % size === 0 && ms / size > 1);
      return found && long(found[0], ms / found[1]);
    },
    duration: (ms) => {
      const total = Math.round(Math.abs(ms) / 60_000);
      const day = Math.floor(total / 1440);
      const hour = Math.floor((total % 1440) / 60);
      const minute = total % 60;
      const parts = [
        day ? days.format(day) : "",
        hour ? hours.format(hour) : "",
        minute || (!day && !hour) ? minutes.format(minute) : "",
      ];
      return parts.filter(Boolean).join(" ");
    },
    percent: (value) => percent.format(value),
  };
};

const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
