import { lengthOf, type Duration } from "../duration";
import { addUnits, MONDAY, move, startOf } from "../span";
import type { Fill, Func, Point } from "../types";
import { durations, extent } from "./stats";

const MAX_BUCKETS = 50_000;
const DAY = 86_400_000;
const WEEK = 7 * DAY;
export const ADDITIVE: ReadonlySet<Func> = new Set([
  "sum",
  "count",
  "delta",
  "diff",
  "increase",
]);
const RESET = 0.9;

const increaseOf = (values: readonly number[], before: number): number => {
  let last = before;
  let total = 0;
  for (const value of values) {
    const reset = Math.abs(value) < Math.abs(last) * RESET;
    total += reset ? value : value - last;
    last = value;
  }
  return total;
};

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
    case "time_avg":
      return values.reduce((sum, value) => sum + value, 0) / values.length;
    case "sum":
      return values.reduce((sum, value) => sum + value, 0);
    case "min":
      return extent(values)?.[0] ?? null;
    case "max":
      return extent(values)?.[1] ?? null;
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
    case "increase":
      return increaseOf(values, previous ?? first);
    case "median": {
      const sorted = [...values].sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      const upper = sorted[middle] ?? 0;
      return sorted.length % 2 ? upper : ((sorted[middle - 1] ?? upper) + upper) / 2;
    }
  }
};

const timeAverage = (points: readonly Point[], end: number): number | null => {
  let total = 0;
  let weight = 0;
  for (const [value, ms] of durations(points, end)) {
    total += value * ms;
    weight += ms;
  }
  return weight > 0 ? total / weight : reduce(valuesOf(points), "last");
};

export const summarize = (
  points: readonly Point[],
  func: Func,
  end: number,
): number | null =>
  func === "time_avg" ? timeAverage(points, end) : reduce(valuesOf(points), func);

interface GroupOptions {
  func: Func;
  duration: Duration;
  fill: Fill;
  start: number;
  end: number;
  now?: number;
}

const edgesOf = (start: number, end: number, duration: Duration): number[] => {
  const edges = [start];
  for (let index = 1, at = start; at < end; index++) {
    at = move(start, duration, index);
    edges.push(at);
  }
  return edges;
};

const bucketOf = (edges: readonly number[], time: number, hint: number): number => {
  if ((edges[hint] ?? Infinity) <= time && time < (edges[hint + 1] ?? -Infinity)) {
    return hint;
  }
  let low = 0;
  let high = edges.length - 2;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((edges[middle] ?? Infinity) <= time) low = middle;
    else high = middle - 1;
  }
  return low;
};

const timeAverages = (
  points: readonly Point[],
  edges: readonly number[],
  fill: Fill,
  now: number,
): Point[] => {
  const latest = points[points.length - 1]?.[0] ?? -Infinity;
  const reach = latest > now ? latest : now;
  const result: Point[] = [];
  let held: number | null = null;
  let known: number | null = null;
  let next = 0;
  for (const [index, from] of edges.slice(0, -1).entries()) {
    if (from > reach) break;
    const to = edges[index + 1] ?? from;
    while ((points[next]?.[0] ?? Infinity) <= from) {
      held = points[next]?.[1] ?? null;
      next += 1;
    }
    const inside: Point[] = [[from, held]];
    while ((points[next]?.[0] ?? Infinity) < to) {
      const point = points[next];
      if (point) inside.push(point);
      next += 1;
    }
    held = inside[inside.length - 1]?.[1] ?? null;
    const average = timeAverage(inside, latest > now ? to : Math.min(to, now));
    known = average ?? known;
    result.push([
      from,
      average ?? (fill === "zero" ? 0 : fill === "null" ? null : known),
    ]);
  }
  return result;
};

export const groupBy = (points: readonly Point[], options: GroupOptions): Point[] => {
  const { func, duration, fill, start, end, now = Infinity } = options;
  const count = Math.ceil((end - start) / lengthOf(duration));
  if (count > MAX_BUCKETS) {
    throw new Error(
      `group_by would make ${count} buckets; use a longer duration or a shorter graph_span`,
    );
  }
  const edges = edgesOf(start, end, duration);
  if (func === "time_avg") return timeAverages(points, edges, fill, now);
  const stop = edges[edges.length - 1] ?? start;
  const buckets = edges.slice(0, -1).map((time) => ({ time, values: [] as number[] }));
  let before: number | null = null;
  let bucket = 0;
  for (const [time, value] of points) {
    if (value === null) continue;
    if (time < start) {
      before = value;
      continue;
    }
    if (time >= stop) continue;
    bucket = bucketOf(edges, time, bucket);
    buckets[bucket]?.values.push(value);
  }
  const known = buckets.findLastIndex(
    ({ time, values }) => time <= now || values.length > 0,
  );
  let last = before;
  return buckets.slice(0, known + 1).map(({ time, values }): Point => {
    if (values.length === 0) {
      if (fill === "zero") return [time, 0];
      if (fill === "null") return [time, null];
      return [time, ADDITIVE.has(func) ? 0 : last];
    }
    const value = reduce(values, func, last);
    last = values[values.length - 1] ?? last;
    return [time, value];
  });
};

export const valuesOf = (points: readonly Point[]): number[] => {
  const values: number[] = [];
  for (const point of points) if (point[1] !== null) values.push(point[1]);
  return values;
};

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
  duration: Duration,
  anchor: number,
  firstDay = MONDAY,
): { start: number; end: number } => {
  if (duration.months > 0 && duration.ms === 0) {
    const date = new Date(at);
    const months = date.getFullYear() * 12 + date.getMonth();
    const past = months % duration.months;
    const start = addUnits(startOf(at, "month"), "month", -past);
    return { start, end: addUnits(start, "month", duration.months) };
  }
  const durationMs = lengthOf(duration);
  if (durationMs === DAY || durationMs === WEEK) {
    const unit = durationMs === DAY ? "day" : "week";
    const start = startOf(at, unit, firstDay);
    return { start, end: addUnits(start, unit, 1) };
  }
  const start = anchor + Math.floor((at - anchor) / durationMs) * durationMs;
  return { start, end: start + durationMs };
};

export const boxesOf = (
  points: readonly Point[],
  duration: Duration,
  anchor: number,
  firstDay = MONDAY,
): Box[] => {
  const groups = new Map<number, { end: number; values: number[] }>();
  for (const [at, value] of points) {
    if (value === null) continue;
    const period = periodOf(at, duration, anchor, firstDay);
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
