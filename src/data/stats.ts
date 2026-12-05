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
