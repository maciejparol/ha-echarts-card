export interface Track {
  color: (value: number) => string;
  border: string;
  size: number;
  beat?: string;
}

export interface Tracked {
  id: string;
  name?: string;
  stack?: string;
  data: unknown[];
  track: Track;
}

export interface Spot {
  id: string;
  at: number;
  height: number;
  color: string;
  border: string;
  size: number;
}

type Hidden = (name: string | undefined) => boolean;

export const tracksOf = (option: Record<string, unknown>): Tracked[] =>
  (Array.isArray(option.series) ? (option.series as unknown[]) : []).filter(
    (item): item is Tracked => {
      const series = item as (Partial<Tracked> & { symbol?: unknown }) | null;
      return (
        series?.track !== undefined &&
        typeof series.id === "string" &&
        series.symbol !== "none" &&
        Array.isArray(series.data)
      );
    },
  );

const timeOf = (item: unknown): number =>
  Array.isArray(item) ? Number((item as unknown[])[0]) : Number.NaN;

const numberOf = (item: unknown): number | null => {
  const value: unknown = Array.isArray(item) ? (item as unknown[])[1] : null;
  return typeof value === "number" ? value : null;
};

const valueAt = (data: readonly unknown[], at: number): number | null => {
  let low = 0;
  let high = data.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (timeOf(data[middle]) <= at) low = middle + 1;
    else high = middle;
  }
  for (let index = low - 1; index >= 0 && timeOf(data[index]) === at; index -= 1) {
    const value = numberOf(data[index]);
    if (value !== null) return value;
  }
  return null;
};

const heightAt = (
  tracks: readonly Tracked[],
  track: Tracked,
  at: number,
  hidden: Hidden,
): number | null => {
  const own = valueAt(track.data, at);
  if (own === null || track.stack === undefined) return own;
  const below: number[] = [];
  for (const other of tracks) {
    if (other.stack !== track.stack || hidden(other.name)) continue;
    let height = valueAt(other.data, at);
    if (height === null) continue;
    const sum = height;
    height +=
      below.findLast((value) => (sum >= 0 && value > 0) || (sum <= 0 && value < 0)) ??
      0;
    if (other === track) return height;
    below.push(height);
  }
  return own;
};

export const spotsAt = (
  tracks: readonly Tracked[],
  at: number,
  hidden: Hidden,
): Spot[] =>
  tracks.flatMap((item): Spot[] => {
    if (hidden(item.name)) return [];
    const value = valueAt(item.data, at);
    const height = heightAt(tracks, item, at, hidden);
    if (value === null || height === null) return [];
    const { border, size, color } = item.track;
    return [{ id: item.id, at, height, color: color(value), border, size }];
  });

export const beatsOf = (tracks: readonly Tracked[], hidden: Hidden): Spot[] =>
  tracks.flatMap((item): Spot[] => {
    const { beat, border, size } = item.track;
    if (beat === undefined || hidden(item.name)) return [];
    const at = timeOf(item.data.findLast((point) => numberOf(point) !== null));
    const height = heightAt(tracks, item, at, hidden);
    return height === null
      ? []
      : [{ id: item.id, at, height, color: beat, border, size }];
  });
