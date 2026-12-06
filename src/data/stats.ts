import type { Point } from "../types";

export const indexAt = (points: readonly Point[], at: number): number => {
  let low = 0;
  let high = points.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if ((points[middle]?.[0] ?? Infinity) <= at) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
};

export const extent = (values: Iterable<number>): [number, number] | undefined => {
  let low = Infinity;
  let high = -Infinity;
  for (const value of values) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  return low <= high ? [low, high] : undefined;
};

export const valueAt = (points: readonly Point[], at: number): number | null =>
  points[indexAt(points, at)]?.[1] ?? null;

export type Pair = [x: number, y: number, at: number];

export const pairUp = (x: readonly Point[], y: readonly Point[]): Pair[] => {
  const pairs: Pair[] = [];
  for (const [at, value] of y) {
    if (value === null) continue;
    const other = valueAt(x, at);
    if (other !== null) pairs.push([other, value, at]);
  }
  return pairs;
};

export interface Fit {
  slope: number;
  intercept: number;
  r2: number;
}

export const linearFit = (
  pairs: readonly (readonly [number, number, ...unknown[]])[],
): Fit | undefined => {
  const count = pairs.length;
  if (count < 2) return undefined;
  let sumX = 0;
  let sumY = 0;
  for (const [x, y] of pairs) {
    sumX += x;
    sumY += y;
  }
  const meanX = sumX / count;
  const meanY = sumY / count;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const [x, y] of pairs) {
    const dx = x - meanX;
    const dy = y - meanY;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
  }
  if (xx === 0) return undefined;
  const slope = xy / xx;
  return {
    slope,
    intercept: meanY - slope * meanX,
    r2: yy === 0 ? 1 : (xy * xy) / (xx * yy),
  };
};

export const durations = (
  points: readonly Point[],
  end: number,
): [value: number, ms: number][] => {
  const result: [number, number][] = [];
  points.forEach(([at, value], index) => {
    if (value === null) return;
    const until = Math.min(points[index + 1]?.[0] ?? end, end);
    if (until > at) result.push([value, until - at]);
  });
  return result;
};

export const weightedQuantile = (
  pairs: readonly (readonly [value: number, weight: number])[],
  share: number,
): number | null => {
  const sorted = pairs.filter(([, weight]) => weight > 0).sort((a, b) => a[0] - b[0]);
  const total = sorted.reduce((sum, [, weight]) => sum + weight, 0);
  if (total === 0) return null;
  const target = share * total;
  let cumulative = 0;
  for (const [value, weight] of sorted) {
    cumulative += weight;
    if (cumulative >= target) return value;
  }
  return sorted[sorted.length - 1]?.[0] ?? null;
};

export const movingAverage = (
  points: readonly Point[],
  windowMs: number,
  weighted: boolean,
): Point[] => {
  const known = points.filter((point): point is [number, number] => point[1] !== null);
  if (!weighted) {
    const result: Point[] = [];
    let from = 0;
    let sum = 0;
    known.forEach(([at, value], index) => {
      sum += value;
      while ((known[from]?.[0] ?? at) <= at - windowMs) {
        sum -= known[from]?.[1] ?? 0;
        from += 1;
      }
      result.push([at, sum / (index - from + 1)]);
    });
    return result;
  }
  const area: number[] = [0];
  for (let index = 1; index < known.length; index += 1) {
    const [at, value] = known[index - 1] ?? [0, 0];
    area.push((area[index - 1] ?? 0) + value * ((known[index]?.[0] ?? at) - at));
  }
  const areaAt = (time: number): number => {
    const index = Math.max(0, indexAt(known, time));
    const [at, value] = known[index] ?? [time, 0];
    return (area[index] ?? 0) + value * (time - at);
  };
  const first = known[0]?.[0] ?? 0;
  return known.map(([at, value], index): Point => {
    const from = Math.max(first, at - windowMs);
    if (at <= from) return [at, value];
    return [at, ((area[index] ?? 0) - areaAt(from)) / (at - from)];
  });
};
