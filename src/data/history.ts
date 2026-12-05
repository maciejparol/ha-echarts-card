// Recorded states, from Home Assistant's history and long-term statistics.
import type { HomeAssistant } from "../ha";
import type { Align, Point, StatPeriod, StatType } from "../types";

/** A recorded state: when, the state, and its attributes when asked for. */
export interface RawState {
  t: number;
  s: string;
  a?: Record<string, unknown>;
}

interface CompressedState {
  s?: string;
  a?: Record<string, unknown>;
  lu?: number;
  lc?: number;
  state?: string;
  attributes?: Record<string, unknown>;
  last_updated?: string;
  last_changed?: string;
}

const NUMERIC_WORDS: Readonly<Record<string, number>> = {
  on: 1,
  off: 0,
  true: 1,
  false: 0,
  open: 1,
  closed: 0,
  home: 1,
  not_home: 0,
};

/** A number from a state or an attribute; null for unavailable, unknown and text. */
export const toNumber = (value: unknown): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text === "") return null;
  const word = NUMERIC_WORDS[text.toLowerCase()];
  if (word !== undefined) return word;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
};

const timeOf = (item: CompressedState): number => {
  const seconds = item.lu ?? item.lc;
  if (seconds !== undefined) return Math.round(seconds * 1000);
  return Date.parse(item.last_updated ?? item.last_changed ?? "");
};

/** Reads the compressed or the full history format; attributes carry forward. */
export const parseHistory = (items: readonly unknown[]): RawState[] => {
  const states: RawState[] = [];
  let attributes: Record<string, unknown> | undefined;
  for (const entry of items) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as CompressedState;
    const state = item.s ?? item.state;
    const time = timeOf(item);
    if (state === undefined || Number.isNaN(time)) continue;
    attributes = item.a ?? item.attributes ?? attributes;
    states.push(
      attributes ? { t: time, s: state, a: attributes } : { t: time, s: state },
    );
  }
  return states.sort((x, y) => x.t - y.t);
};

export const fetchHistory = async (
  hass: HomeAssistant,
  entityId: string,
  start: number,
  end: number,
  attributes: boolean,
): Promise<RawState[]> => {
  const result = (await hass.callWS({
    type: "history/history_during_period",
    start_time: new Date(start).toISOString(),
    end_time: new Date(end).toISOString(),
    entity_ids: [entityId],
    minimal_response: !attributes,
    no_attributes: !attributes,
    significant_changes_only: false,
  })) as Record<string, unknown[] | undefined> | null;
  return parseHistory(result?.[entityId] ?? []);
};

export interface StatisticRow {
  start: number | string;
  end: number | string;
  mean?: number | null;
  min?: number | null;
  max?: number | null;
  sum?: number | null;
  state?: number | null;
  change?: number | null;
}

const millis = (value: number | string): number =>
  typeof value === "number" ? value : Date.parse(value);

/** The time a statistic is drawn at: the start, the middle or the end of its period. */
export const statisticTime = (row: StatisticRow, align: Align): number => {
  const start = millis(row.start);
  const end = millis(row.end);
  if (align === "end") return end;
  if (align === "middle") return (start + end) / 2;
  return start;
};

export const fetchStatistics = async (
  hass: HomeAssistant,
  statisticId: string,
  start: number,
  end: number,
  period: StatPeriod,
  types: readonly StatType[],
): Promise<StatisticRow[]> => {
  const result = (await hass.callWS({
    type: "recorder/statistics_during_period",
    start_time: new Date(start).toISOString(),
    end_time: new Date(end).toISOString(),
    statistic_ids: [statisticId],
    period,
    types,
  })) as Record<string, StatisticRow[] | undefined> | null;
  return result?.[statisticId] ?? [];
};

/** One kind of value of statistics as points. */
export const statisticPoints = (
  rows: readonly StatisticRow[],
  type: StatType,
  align: Align,
): Point[] =>
  rows.map((row): Point => {
    const value = row[type];
    return [statisticTime(row, align), typeof value === "number" ? value : null];
  });
