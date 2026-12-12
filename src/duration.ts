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

const MONTHS_IN: Readonly<Record<string, number>> = {
  mo: 1,
  month: 1,
  months: 1,
  y: 12,
  year: 12,
  years: 12,
};

export interface Duration {
  months: number;
  ms: number;
}

export const NO_TIME: Duration = { months: 0, ms: 0 };

export const isZero = ({ months, ms }: Duration): boolean => months === 0 && ms === 0;

export const minus = (a: Duration, b: Duration): Duration => ({
  months: a.months - b.months,
  ms: a.ms - b.ms,
});

export const lengthOf = ({ months, ms }: Duration): number =>
  Math.trunc(months / 12) * 365 * DAY + (months % 12) * 30 * DAY + ms;

const WHOLE = /^([+-]?)\s*((?:\d+(?:\.\d+)?\s*[a-z]+\s*)+)$/i;
const PART = /(\d+(?:\.\d+)?)\s*([a-z]+)/gi;

export const calendarDuration = (value: unknown): Duration => {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`Invalid duration: ${value}`);
    return { months: 0, ms: value };
  }
  if (typeof value !== "string") {
    throw new Error(
      `Invalid duration: ${value === undefined ? "nothing" : JSON.stringify(value)}`,
    );
  }
  const match = WHOLE.exec(value.trim());
  if (!match) throw new Error(`Invalid duration: "${value}"`);
  const [, sign = "", body = ""] = match;
  const total = { months: 0, ms: 0 };
  for (const [, amount = "0", unit = ""] of body.matchAll(PART)) {
    const ms = UNIT_MS[unit.toLowerCase()];
    if (ms === undefined) throw new Error(`Unknown unit "${unit}" in "${value}"`);
    const months = Number(amount) * (MONTHS_IN[unit.toLowerCase()] ?? 0);
    if (months === 0) {
      total.ms += Number(amount) * ms;
    } else {
      const whole = Math.trunc(months);
      total.months += whole;
      total.ms += Math.round((months - whole) * 30 * DAY);
    }
  }
  return sign === "-" ? minus(NO_TIME, total) : total;
};

export const parseDuration = (value: unknown): number =>
  lengthOf(calendarDuration(value));

export const optionalDuration = (value: string | number | undefined): Duration =>
  value === undefined ? NO_TIME : calendarDuration(value);
