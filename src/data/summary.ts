import type { Point, Stat } from "../types";
import { summarize, valuesOf } from "./aggregate";
import type { Computed } from "./series";
import { durations, extent, weightedQuantiles } from "./stats";

const lastOf = (points: readonly Point[]): number | undefined =>
  valuesOf(points).at(-1);

const shareOf = (stat: Stat): number | undefined => {
  if (stat === "median") return 0.5;
  return stat.startsWith("p") ? Number(stat.slice(1)) / 100 : undefined;
};

const BAND: ReadonlySet<Stat> = new Set(["min", "max", "range"]);

export const statOf = (
  { points, upper }: Pick<Computed, "points" | "upper">,
  stat: Stat,
  end: number,
  weighted: boolean,
): number | null => {
  if (upper && !BAND.has(stat)) return null;
  const share = shareOf(stat);
  if (share !== undefined) {
    const pairs = weighted
      ? durations(points, end)
      : valuesOf(points).map((value): [number, number] => [value, 1]);
    return weightedQuantiles(pairs, [share])[0] ?? null;
  }
  switch (stat) {
    case "min":
    case "max":
    case "range": {
      const [low, high] = extent(valuesOf([...points, ...(upper ?? [])])) ?? [];
      if (low === undefined || high === undefined) return null;
      return stat === "range" ? high - low : stat === "min" ? low : high;
    }
    case "diff": {
      const [first] = valuesOf(points);
      const last = lastOf(points);
      return first === undefined || last === undefined ? null : last - first;
    }
    case "avg":
    case "time_avg":
    case "sum":
      return summarize(points, stat, end);
    default:
      return null;
  }
};
