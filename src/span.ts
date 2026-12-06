import type { SpanUnit } from "./types";

export interface Span {
  start: number;
  end: number;
}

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

const DAY = 86_400_000;

const move = (time: number, ms: number): number =>
  ms % DAY === 0 ? addUnits(time, "day", ms / DAY) : time + ms;

export const computeSpan = (
  now: number,
  graphSpanMs: number,
  span: { start?: SpanUnit; end?: SpanUnit; offsetMs: number },
): Span => {
  if (span.start) {
    const start = move(startOf(now, span.start), span.offsetMs);
    return { start, end: move(start, graphSpanMs) };
  }
  if (span.end) {
    const end = move(addUnits(startOf(now, span.end), span.end, 1), span.offsetMs);
    return { start: move(end, -graphSpanMs), end };
  }
  return { start: now - graphSpanMs + span.offsetMs, end: now + span.offsetMs };
};
