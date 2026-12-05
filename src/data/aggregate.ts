// Reducing values: group_by buckets and the single values of gauges and donuts.
import { addUnits, startOf } from "../span";
import type { Fill, Func, Point } from "../types";

const MAX_BUCKETS = 50_000;
const ADDITIVE: ReadonlySet<Func> = new Set(["sum", "count", "delta", "diff"]);

/** Reduces values, oldest first; `previous` is the last value before them (for diff). */
export const reduce = (
  values: readonly number[],
  func: Func,
  previous: number | null = null,
): number | null => {
  const first = values[0];
  const last = values[values.length - 1];
  if (first === undefined || last === undefined) return func === "count" ? 0 : null;
  switch (func) {
    case "avg":
      return values.reduce((sum, value) => sum + value, 0) / values.length;
    case "sum":
      return values.reduce((sum, value) => sum + value, 0);
    case "min":
      return Math.min(...values);
    case "max":
      return Math.max(...values);
    case "first":
      return first;
    case "last":
      return last;
    case "count":
      return values.length;
    case "delta":
      return last - first;
    case "diff":
      return last - (previous ?? first);
    case "median": {
      const sorted = [...values].sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      const upper = sorted[middle] ?? 0;
      return sorted.length % 2 ? upper : ((sorted[middle - 1] ?? upper) + upper) / 2;
    }
  }
};

export interface GroupOptions {
  func: Func;
  durationMs: number;
  fill: Fill;
  start: number;
  end: number;
}

/**
 * Puts points into buckets of a fixed duration from the start of the window
 * and reduces each to one point at the bucket's start. Empty buckets keep the
 * last value, become zero, or stay empty, as `fill` says.
 */
export const groupBy = (points: readonly Point[], options: GroupOptions): Point[] => {
  const { func, durationMs, fill, start, end } = options;
  const count = Math.ceil((end - start) / durationMs);
  if (count > MAX_BUCKETS) {
    throw new Error(
      `group_by would make ${count} buckets; use a longer duration or a shorter graph_span`,
    );
  }
  const buckets: number[][] = Array.from({ length: Math.max(count, 0) }, () => []);
  let before: number | null = null;
  for (const [time, value] of points) {
    if (value === null) continue;
    if (time < start) {
      before = value;
      continue;
    }
    buckets[Math.floor((time - start) / durationMs)]?.push(value);
  }
  let last = before;
  return buckets.map((values, index): Point => {
    const time = start + index * durationMs;
    if (values.length === 0) {
      if (fill === "zero") return [time, 0];
      if (fill === "null") return [time, null];
      // A sensor keeps its last value; a sum or a change over no values is zero.
      return [time, ADDITIVE.has(func) ? 0 : last];
    }
    const value = reduce(values, func, last);
    last = values[values.length - 1] ?? last;
    return [time, value];
  });
};

/** The values of points, without gaps. */
export const valuesOf = (points: readonly Point[]): number[] =>
  points.flatMap(([, value]) => (value === null ? [] : [value]));

const DAY = 86_400_000;
const WEEK = 7 * DAY;

export interface Box {
  start: number;
  end: number;
  min: number;
  q1: number | null;
  median: number;
  q3: number | null;
  max: number;
}

export const quantile = (sorted: readonly number[], share: number): number => {
  const position = (sorted.length - 1) * share;
  const below = sorted[Math.floor(position)] ?? 0;
  const above = sorted[Math.ceil(position)] ?? below;
  return below + (above - below) * (position - Math.floor(position));
};

export const periodOf = (
  at: number,
  durationMs: number,
  anchor: number,
): { start: number; end: number } => {
  if (durationMs === DAY || durationMs === WEEK) {
    const unit = durationMs === DAY ? "day" : "week";
    const start = startOf(at, unit);
    return { start, end: addUnits(start, unit, 1) };
  }
  const start = anchor + Math.floor((at - anchor) / durationMs) * durationMs;
  return { start, end: start + durationMs };
};

export const boxesOf = (
  points: readonly Point[],
  durationMs: number,
  anchor: number,
): Box[] => {
  const groups = new Map<number, { end: number; values: number[] }>();
  for (const [at, value] of points) {
    if (value === null) continue;
    const period = periodOf(at, durationMs, anchor);
    const group = groups.get(period.start);
    if (group) group.values.push(value);
    else groups.set(period.start, { end: period.end, values: [value] });
  }
  return [...groups]
    .sort(([a], [b]) => a - b)
    .map(([start, { end, values }]): Box => {
      const sorted = values.sort((a, b) => a - b);
      return {
        start,
        end,
        min: sorted[0] ?? 0,
        q1: quantile(sorted, 0.25),
        median: quantile(sorted, 0.5),
        q3: quantile(sorted, 0.75),
        max: sorted[sorted.length - 1] ?? 0,
      };
    });
};
