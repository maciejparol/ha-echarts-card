import { isStatistic, type HomeAssistant } from "../ha";
import type { Align, Point, StatPeriod, StatType } from "../types";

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

const NUMERIC_WORDS: ReadonlyMap<string, number> = new Map([
  ["on", 1],
  ["off", 0],
  ["true", 1],
  ["false", 0],
  ["open", 1],
  ["closed", 0],
  ["home", 1],
  ["not_home", 0],
]);

export const toNumber = (value: unknown): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value !== "string") return null;
  const number = Number(value);
  if (Number.isFinite(number))
    return number !== 0 || value.trim() !== "" ? number : null;
  return NUMERIC_WORDS.get(value.trim().toLowerCase()) ?? null;
};

const timeOf = (item: CompressedState): number => {
  const seconds = item.lu ?? item.lc;
  if (seconds !== undefined) return Math.round(seconds * 1000);
  return Date.parse(item.last_updated ?? item.last_changed ?? "");
};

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

type IdList = "entity_ids" | "statistic_ids";

interface Batch {
  message: Record<string, unknown>;
  list: IdList;
  ids: Set<string>;
  types: Set<string>;
  waiters: {
    id: string;
    resolve: (value: unknown) => void;
    reject: (error: unknown) => void;
  }[];
}

const GATHER_MS = 10;

const pending = new WeakMap<HomeAssistant, Map<string, Batch>>();

const ask = async (
  hass: HomeAssistant,
  batch: Batch,
  ids: readonly string[],
): Promise<Record<string, unknown> | null> =>
  (await hass.callWS({
    ...batch.message,
    [batch.list]: ids,
    ...(batch.types.size ? { types: [...batch.types] } : {}),
  })) as Record<string, unknown> | null;

const answer = async (
  hass: HomeAssistant,
  batch: Batch,
  ids: readonly string[],
): Promise<void> => {
  const waiters = batch.waiters.filter((waiter) => ids.includes(waiter.id));
  try {
    const result = await ask(hass, batch, ids);
    for (const waiter of waiters) waiter.resolve(result?.[waiter.id]);
  } catch (error) {
    if (ids.length > 1) {
      await Promise.all(ids.map((id) => answer(hass, batch, [id])));
      return;
    }
    for (const waiter of waiters) waiter.reject(error);
  }
};

const together = (
  hass: HomeAssistant,
  message: Record<string, unknown>,
  list: IdList,
  id: string,
  types: readonly string[] = [],
): Promise<unknown> =>
  new Promise((resolve, reject) => {
    const batches = pending.get(hass) ?? new Map<string, Batch>();
    pending.set(hass, batches);
    const key = JSON.stringify(message);
    let batch = batches.get(key);
    if (!batch) {
      const fresh: Batch = {
        message,
        list,
        ids: new Set(),
        types: new Set(),
        waiters: [],
      };
      batches.set(key, fresh);
      batch = fresh;
      setTimeout(() => {
        batches.delete(key);
        void answer(hass, fresh, [...fresh.ids]);
      }, GATHER_MS);
    }
    batch.ids.add(id);
    for (const type of types) batch.types.add(type);
    batch.waiters.push({ id, resolve, reject });
  });

const SHARED_MS = 10_000;

export const fetchHistory = async (
  hass: HomeAssistant,
  entityId: string,
  start: number,
  end: number,
  attributes: boolean,
  startState = true,
): Promise<RawState[]> => {
  const states = await together(
    hass,
    {
      type: "history/history_during_period",
      start_time: new Date(Math.floor(start / SHARED_MS) * SHARED_MS).toISOString(),
      end_time: new Date(Math.ceil(end / SHARED_MS) * SHARED_MS).toISOString(),
      minimal_response: !attributes,
      no_attributes: !attributes,
      significant_changes_only: false,
      ...(startState ? {} : { include_start_time_state: false }),
    },
    "entity_ids",
    entityId,
  );
  return parseHistory(Array.isArray(states) ? states : []).filter(({ t }) => t <= end);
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
  units?: Record<string, string>,
): Promise<StatisticRow[]> => {
  const rows = await together(
    hass,
    {
      type: "recorder/statistics_during_period",
      start_time: new Date(start).toISOString(),
      end_time: new Date(end - 1).toISOString(),
      period,
      ...(units ? { units } : {}),
    },
    "statistic_ids",
    statisticId,
    types,
  );
  if (!Array.isArray(rows)) return [];
  return (rows as StatisticRow[]).filter((row) => millis(row.start) < end);
};

export interface StatisticInfo {
  name?: string;
  unit?: string;
  total: boolean;
}

interface StatisticMetadata {
  statistic_id: string;
  name?: string | null;
  has_sum?: boolean;
  display_unit_of_measurement?: string | null;
  statistics_unit_of_measurement?: string | null;
}

export const fetchStatisticInfo = async (
  hass: HomeAssistant,
  ids: readonly string[],
): Promise<Map<string, StatisticInfo>> => {
  const found = (await hass.callWS({
    type: "recorder/get_statistics_metadata",
    statistic_ids: ids,
  })) as StatisticMetadata[] | null;
  return new Map(
    (Array.isArray(found) ? found : []).map((item) => [
      item.statistic_id,
      {
        name: item.name ?? undefined,
        unit:
          item.display_unit_of_measurement ??
          item.statistics_unit_of_measurement ??
          undefined,
        total: item.has_sum ?? false,
      },
    ]),
  );
};

export interface ExternalStatistic {
  id: string;
  name: string;
}

export const fetchExternalStatistics = async (
  hass: HomeAssistant,
): Promise<ExternalStatistic[]> => {
  const found = (await hass.callWS({ type: "recorder/list_statistic_ids" })) as
    StatisticMetadata[] | null;
  return (Array.isArray(found) ? found : [])
    .filter((item) => isStatistic(item.statistic_id))
    .map(({ statistic_id: id, name }) => ({ id, name: name ?? id }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

const HOUR = 3_600_000;

export const loadStatistics = async (
  hass: HomeAssistant,
  statisticId: string,
  start: number,
  end: number,
  period: StatPeriod,
  types: readonly StatType[],
): Promise<StatisticRow[]> => {
  const rows = await fetchStatistics(hass, statisticId, start, end, period, types);
  const first = rows[0] ? millis(rows[0].start) : end;
  if (period !== "5minute" || first - start <= HOUR) return rows;
  const adds = types.includes("change");
  const until = adds ? end : first;
  const hours = await fetchStatistics(hass, statisticId, start, until, "hour", types);
  if (rows.length === 0) return hours;
  const before = hours.filter((row) => millis(row.end) <= first);
  if (before.length === 0) return rows;
  return adds ? hours : [...before, ...rows];
};

export const statisticPoints = (
  rows: readonly StatisticRow[],
  type: StatType,
  align: Align,
): Point[] =>
  rows.map((row): Point => {
    const value = row[type];
    return [statisticTime(row, align), typeof value === "number" ? value : null];
  });
