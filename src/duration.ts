// Durations as written in the configuration: "24h", "7d", "1h30min", "-1d".

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const UNIT_MS: Readonly<Record<string, number>> = {
  ms: 1,
  s: SECOND,
  sec: SECOND,
  second: SECOND,
  seconds: SECOND,
  m: MINUTE,
  min: MINUTE,
  mins: MINUTE,
  minute: MINUTE,
  minutes: MINUTE,
  h: HOUR,
  hr: HOUR,
  hour: HOUR,
  hours: HOUR,
  d: DAY,
  day: DAY,
  days: DAY,
  w: 7 * DAY,
  week: 7 * DAY,
  weeks: 7 * DAY,
  mo: 30 * DAY,
  month: 30 * DAY,
  months: 30 * DAY,
  y: 365 * DAY,
  year: 365 * DAY,
  years: 365 * DAY,
};

const WHOLE = /^([+-]?)\s*((?:\d+(?:\.\d+)?\s*[a-z]+\s*)+)$/i;
const PART = /(\d+(?:\.\d+)?)\s*([a-z]+)/gi;

/** Milliseconds in a duration; a bare number is taken as milliseconds. */
export const parseDuration = (value: string | number): number => {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`Invalid duration: ${value}`);
    return value;
  }
  const match = WHOLE.exec(value.trim());
  if (!match) throw new Error(`Invalid duration: "${value}"`);
  const [, sign = "", body = ""] = match;
  let total = 0;
  for (const [, amount = "0", unit = ""] of body.matchAll(PART)) {
    const ms = UNIT_MS[unit.toLowerCase()];
    if (ms === undefined) throw new Error(`Unknown unit "${unit}" in "${value}"`);
    total += Number(amount) * ms;
  }
  return sign === "-" ? -total : total;
};

/** Like parseDuration, for optional values. */
export const optionalDuration = (
  value: string | number | undefined,
): number | undefined => (value === undefined ? undefined : parseDuration(value));
