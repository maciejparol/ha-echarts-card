import type { Config, Point, Series } from "../types";
import type { Computed } from "./series";

const MOST = 1500;

const reader = (points: readonly Point[], steps: boolean) => {
  let index = 0;
  return (at: number): number | null => {
    while (index < points.length && (points[index]?.[0] ?? 0) <= at) index += 1;
    const before = points[index - 1];
    const after = points[index];
    const [from = 0, low = null] = before ?? [];
    if (low === null || from === at) return low;
    const [to = 0, high = null] = after ?? [];
    if (!after || steps) return after ? low : null;
    return high === null ? null : low + ((high - low) * (at - from)) / (to - from);
  };
};

type Range = [at: number, low: number | null, high: number | null];

const between = (
  one: readonly Point[],
  other: readonly Point[],
  steps: boolean,
): Range[] => {
  const times = [...new Set([...one, ...other].map(([at]) => at))].sort(
    (a, b) => a - b,
  );
  const first = reader(one, steps);
  const second = reader(other, steps);
  return times.map((at): Range => {
    const a = first(at);
    const b = second(at);
    return a === null || b === null
      ? [at, null, null]
      : [at, Math.min(a, b), Math.max(a, b)];
  });
};

const thinned = (ranges: Range[]): Range[] => {
  const size = Math.ceil(ranges.length / MOST);
  if (size <= 1) return ranges;
  const kept: Range[] = [];
  let open: Range | undefined;
  let count = 0;
  for (const range of ranges) {
    const [, low, high] = range;
    if (!open || count >= size || (open[1] === null) !== (low === null)) {
      open = [...range];
      kept.push(open);
      count = 1;
      continue;
    }
    count += 1;
    if (open[1] === null || open[2] === null || low === null || high === null) continue;
    open[1] = Math.min(open[1], low);
    open[2] = Math.max(open[2], high);
  }
  const last = ranges.at(-1);
  if (last && open && open[0] !== last[0]) kept.push(last);
  return kept;
};

export const joinBands = (config: Config, computed: Computed[]): Computed[] => {
  const uppers = config.series.filter(({ upperOf }) => upperOf !== undefined);
  if (uppers.length === 0) return computed;
  const joined = [...computed];
  for (const { upperOf = -1, index } of uppers) {
    const band: Series | undefined = config.series[upperOf];
    const lower = computed[upperOf];
    const upper = computed[index];
    if (!band || !lower || !upper) continue;
    const ranges = thinned(
      between(lower.points, upper.points, band.curve === "stepline"),
    );
    joined[upperOf] = {
      points: ranges.map(([at, low]): Point => [at, low]),
      upper: ranges.map(([at, , high]): Point => [at, high]),
      conditions: lower.conditions,
      value: upper.value,
      first: upper.first,
    };
  }
  return joined;
};
