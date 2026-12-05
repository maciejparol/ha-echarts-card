// Numbers, units, times and durations in the user's language and settings.
import type { HomeAssistant } from "./ha";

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

/** The time zone to show times in: the server's when the user chose it. */
export const timeZone = (hass: HomeAssistant | undefined): string | undefined =>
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

/** Units written right after the number, without a space. */
const TIGHT_UNITS = new Set(["%", "°", "″", "′"]);

export const withUnit = (text: string, unit: string | undefined): string =>
  unit ? `${text}${TIGHT_UNITS.has(unit) ? "" : " "}${unit}` : text;

export interface Formatter {
  /** A number with the given decimals, or with up to two. */
  number(value: number, decimals?: number): string;
  /** A number in short form for axes: 1.2k, 3.4M. */
  compact(value: number, decimals?: number): string;
  value(value: number | null, unit?: string, decimals?: number): string;
  time(at: number): string;
  date(at: number): string;
  dateTime(at: number): string;
  weekday(at: number): string;
  month(at: number): string;
  duration(ms: number): string;
  percent(value: number): string;
}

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
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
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
    month: (at) => month.format(at),
    duration: (ms) => {
      const minutes = Math.round(Math.abs(ms) / 60_000);
      const days = Math.floor(minutes / 1440);
      const hours = Math.floor((minutes % 1440) / 60);
      const rest = minutes % 60;
      const parts = [
        days ? `${days} d` : "",
        hours ? `${hours} h` : "",
        rest || (!days && !hours) ? `${rest} min` : "",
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

/** Text safe to put in the tooltips' HTML. */
export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
