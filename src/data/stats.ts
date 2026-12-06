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

export const thin = (points: readonly Point[], bucketMs: number): Point[] => {
  const kept: Point[] = [];
  let open = false;
  let bucket = 0;
  let first = 0;
  let low = 0;
  let high = 0;
  let last = 0;
  let lowest = 0;
  let highest = 0;
  const flush = () => {
    if (!open) return;
    open = false;
    let previous = -1;
    for (const pick of [first, low, high, last].sort((a, b) => a - b)) {
      const point = points[pick];
      if (pick !== previous && point) kept.push(point);
      previous = pick;
    }
  };
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    if (!point) continue;
    const value = point[1];
    if (value === null) {
      flush();
      kept.push(point);
      continue;
    }
    const current = Math.floor(point[0] / bucketMs);
    if (!open || current !== bucket) {
      flush();
      open = true;
      bucket = current;
      first = low = high = last = index;
      lowest = highest = value;
      continue;
    }
    last = index;
    if (value < lowest) {
      lowest = value;
      low = index;
    }
    if (value > highest) {
      highest = value;
      high = index;
    }
  }
  flush();
  return kept;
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
  for (let index = 0; index < points.length; index += 1) {
    const [at, value] = points[index] ?? [end, null];
    if (value === null) continue;
    const until = Math.min(points[index + 1]?.[0] ?? end, end);
    if (until > at) result.push([value, until - at]);
  }
  return result;
};

export const weightedQuantiles = (
  pairs: Iterable<readonly [value: number, weight: number]>,
  shares: readonly number[],
): (number | null)[] => {
  const weights = new Map<number, number>();
  let total = 0;
  for (const [value, weight] of pairs) {
    if (!(weight > 0)) continue;
    weights.set(value, (weights.get(value) ?? 0) + weight);
    total += weight;
  }
  if (total === 0) return shares.map(() => null);
  const values = Float64Array.from(weights.keys()).sort();
  const order = shares
    .map((share, position) => ({ target: share * total, position }))
    .sort((a, b) => a.target - b.target);
  const result: (number | null)[] = shares.map(() => values[values.length - 1] ?? null);
  let cumulative = 0;
  let next = 0;
  for (const value of values) {
    cumulative += weights.get(value) ?? 0;
    while (next < order.length && cumulative >= (order[next]?.target ?? Infinity)) {
      result[order[next]?.position ?? 0] = value;
      next += 1;
    }
    if (next === order.length) break;
  }
  return result;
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
  let cursor = 0;
  const areaAt = (time: number): number => {
    while ((known[cursor + 1]?.[0] ?? Infinity) <= time) cursor += 1;
    const [at, value] = known[cursor] ?? [time, 0];
    return (area[cursor] ?? 0) + value * (time - at);
  };
  const first = known[0]?.[0] ?? 0;
  return known.map(([at, value], index): Point => {
    const from = Math.max(first, at - windowMs);
    if (at <= from) return [at, value];
    return [at, ((area[index] ?? 0) - areaAt(from)) / (at - from)];
  });
};
