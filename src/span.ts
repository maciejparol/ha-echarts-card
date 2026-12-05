// The time window a chart shows, in the browser's time zone.
import type { SpanUnit } from "./types";

export interface Span {
  start: number;
  end: number;
}

/** The start of the minute, hour, day, week (Monday), month or year of a time. */
export const startOf = (time: number, unit: SpanUnit): number => {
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
      date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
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

/** A time moved by whole units, keeping the calendar for months and years. */
export const addUnits = (time: number, unit: SpanUnit, amount: number): number => {
  const date = new Date(time);
  switch (unit) {
    case "year":
      date.setFullYear(date.getFullYear() + amount);
      break;
    case "month":
      date.setMonth(date.getMonth() + amount);
      break;
    case "week":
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

/**
 * The window of a chart: the last graph_span until now; or graph_span from the
 * start of the current unit (span.start); or until the end of the current unit
 * (span.end). An offset then moves the whole window.
 */
export const computeSpan = (
  now: number,
  graphSpanMs: number,
  span: { start?: SpanUnit; end?: SpanUnit; offsetMs: number },
): Span => {
  let start: number;
  let end: number;
  if (span.start) {
    start = startOf(now, span.start);
    end = start + graphSpanMs;
  } else if (span.end) {
    end = addUnits(startOf(now, span.end), span.end, 1);
    start = end - graphSpanMs;
  } else {
    end = now;
    start = now - graphSpanMs;
  }
  return { start: start + span.offsetMs, end: end + span.offsetMs };
};
