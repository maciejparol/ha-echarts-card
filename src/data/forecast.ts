import type { HomeAssistant } from "../ha";
import type { ForecastType, Point, Series } from "../types";
import { toNumber } from "./history";

type Item = Record<string, unknown>;

interface Answer {
  response?: Record<string, { forecast?: Item[] | null } | undefined>;
}

const UNIT_ATTRIBUTES: Readonly<Record<string, string>> = {
  temperature: "temperature_unit",
  templow: "temperature_unit",
  apparent_temperature: "temperature_unit",
  dew_point: "temperature_unit",
  pressure: "pressure_unit",
  wind_speed: "wind_speed_unit",
  wind_gust_speed: "wind_speed_unit",
  precipitation: "precipitation_unit",
};

const UNITS: Readonly<Record<string, string>> = {
  humidity: "%",
  cloud_coverage: "%",
  precipitation_probability: "%",
  wind_bearing: "°",
};

const TEMPERATURE = "temperature";
const LOWEST = "templow";

export const forecastUnit = (
  { attribute = TEMPERATURE }: Series,
  attributes: Record<string, unknown> | undefined,
): string | undefined => {
  const unit = attributes?.[UNIT_ATTRIBUTES[attribute] ?? ""];
  return typeof unit === "string" ? unit : UNITS[attribute];
};

const pending = new WeakMap<HomeAssistant, Map<string, Promise<Item[]>>>();

const ask = async (
  hass: HomeAssistant,
  entity: string,
  type: ForecastType,
): Promise<Item[]> => {
  const answer = (await hass.callWS({
    type: "call_service",
    domain: "weather",
    service: "get_forecasts",
    service_data: { type },
    target: { entity_id: entity },
    return_response: true,
  })) as Answer | null;
  return answer?.response?.[entity]?.forecast ?? [];
};

const fetchForecast = (
  hass: HomeAssistant,
  entity: string,
  type: ForecastType,
): Promise<Item[]> => {
  const asked = pending.get(hass) ?? new Map<string, Promise<Item[]>>();
  pending.set(hass, asked);
  const key = `${type} ${entity}`;
  const known = asked.get(key);
  if (known) return known;
  const fresh = ask(hass, entity, type).finally(() => asked.delete(key));
  asked.set(key, fresh);
  return fresh;
};

const pointsOf = (items: readonly Item[], key: string): Point[] =>
  items
    .map((item): Point => [Date.parse(String(item.datetime)), toNumber(item[key])])
    .filter(([at]) => !Number.isNaN(at))
    .sort((a, b) => a[0] - b[0]);

export type Condition = [at: number, condition: string];

export interface Forecast {
  conditions: Condition[];
  points: Point[];
  lowest: Point[];
}

export const loadForecast = async (
  hass: HomeAssistant,
  { entity, attribute = TEMPERATURE }: Series,
  type: ForecastType,
): Promise<Forecast> => {
  const items = await fetchForecast(hass, entity, type);
  const conditions = items
    .flatMap(({ datetime, condition }): Condition[] => {
      const at = Date.parse(String(datetime));
      return Number.isNaN(at) || typeof condition !== "string" ? [] : [[at, condition]];
    })
    .sort((a, b) => a[0] - b[0]);
  return {
    points: pointsOf(items, attribute),
    lowest: pointsOf(items, LOWEST),
    conditions,
  };
};
