import type { Duration } from "./duration";
import type { SpanUnit } from "./types";

export interface Span {
  start: number;
  end: number;
}

export const MONDAY = 1;

export const startOf = (time: number, unit: SpanUnit, firstDay = MONDAY): number => {
  const date = new Date(time);
  switch (unit) {
    case "year":
      date.setMonth(0, 1);
      date.setHours(0, 0, 0, 0);
      break;
    case "month":
      date.setDate(1);
      date.setHours(0, 0, 0, 0);
      break;
    case "week":
    case "isoWeek":
      date.setDate(
        date.getDate() -
          ((date.getDay() + 7 - (unit === "week" ? firstDay : MONDAY)) % 7),
      );
      date.setHours(0, 0, 0, 0);
      break;
    case "day":
      date.setHours(0, 0, 0, 0);
      break;
    case "hour":
      date.setMinutes(0, 0, 0);
      break;
    case "minute":
      date.setSeconds(0, 0);
      break;
  }
  return date.getTime();
};

const addMonths = (date: Date, amount: number): void => {
  const day = date.getDate();
  date.setMonth(date.getMonth() + amount);
  if (date.getDate() !== day) date.setDate(0);
};

export const addUnits = (time: number, unit: SpanUnit, amount: number): number => {
  const date = new Date(time);
  switch (unit) {
    case "year":
      addMonths(date, 12 * amount);
      break;
    case "month":
      addMonths(date, amount);
      break;
    case "week":
    case "isoWeek":
      date.setDate(date.getDate() + 7 * amount);
      break;
    case "day":
      date.setDate(date.getDate() + amount);
      break;
    case "hour":
      date.setHours(date.getHours() + amount);
      break;
    case "minute":
      date.setMinutes(date.getMinutes() + amount);
      break;
  }
  return date.getTime();
};

const DAY = 86_400_000;

export const shift = (time: number, { months, ms }: Duration, times = 1): number =>
  (months ? addUnits(time, "month", months * times) : time) + ms * times;

export const move = (time: number, duration: Duration, times = 1): number => {
  if (duration.ms % DAY !== 0) return shift(time, duration, times);
  const at = shift(time, { months: duration.months, ms: 0 }, times);
  return addUnits(at, "day", (duration.ms / DAY) * times);
};

export const computeSpan = (
  now: number,
  graphSpan: Duration,
  span: { start?: SpanUnit; end?: SpanUnit; offset: Duration },
  firstDay = MONDAY,
): Span => {
  if (span.start) {
    const start = move(startOf(now, span.start, firstDay), span.offset);
    return { start, end: move(start, graphSpan) };
  }
  if (span.end) {
    const start = startOf(now, span.end, firstDay);
    const end = move(addUnits(start, span.end, 1), span.offset);
    return { start: move(end, graphSpan, -1), end };
  }
  const end = shift(now, span.offset);
  return { start: shift(end, graphSpan, -1), end };
};

export const offsetSpan = (span: Span, offset: Duration): Span => {
  const start = shift(span.start, offset);
  const end = span.end + start - span.start;
  const whole =
    offset.months !== 0 &&
    [span.start, span.end].every((at) => at === startOf(at, "month"));
  return { start, end: whole ? Math.min(end, shift(span.end, offset)) : end };
};
