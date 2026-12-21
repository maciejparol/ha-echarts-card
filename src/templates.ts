import { attributePoints } from "./data/series";
import type { HassEntity, HomeAssistant } from "./ha";

type Json = Record<string, unknown>;

export const TEMPLATES = [
  "energy_compare",
  "energy_days",
  "prices",
  "comfort",
  "temperature_month",
  "weather",
  "energy_flow",
  "people",
] as const;
export type Template = (typeof TEMPLATES)[number];

export const PICKS = ["entity", "humidity", "people"] as const;
type Pick = (typeof PICKS)[number];

export interface Picked {
  entity?: string;
  humidity?: string;
  people?: string[];
}

export type Choices = Partial<Record<Pick, string[]>>;

const ENERGY = /^[kMGT]?Wh$/;
const PER_ENERGY = /\/\s*[kMG]?Wh$/;
const GONE = new Set(["unavailable", "unknown"]);
const MOST_PEOPLE = 6;
const LEAST_PRICES = 6;

const DAILY = 1;
const HOURLY = 2;
const TWICE_DAILY = 4;

const unitOf = ({ attributes }: HassEntity): string => {
  const unit = attributes.unit_of_measurement;
  return typeof unit === "string" ? unit : "";
};

const isTotal = ({ attributes }: HassEntity): boolean =>
  attributes.state_class === "total" || attributes.state_class === "total_increasing";

const isEnergy = (entity: HassEntity): boolean =>
  isTotal(entity) && ENERGY.test(unitOf(entity));

const priceLists = ({ attributes }: HassEntity): string[] => {
  const found = Object.keys(attributes).filter(
    (name) =>
      Array.isArray(attributes[name]) &&
      attributePoints(attributes[name]).length >= LEAST_PRICES,
  );
  const [first] = found;
  if (first === undefined) return [];
  const today = found.find((name) => name.endsWith("today"));
  if (today === undefined) return [first];
  const tomorrow = today.replace(/today$/, "tomorrow");
  return tomorrow in attributes ? [today, tomorrow] : [today];
};

const isPrice = (entity: HassEntity): boolean =>
  PER_ENERGY.test(unitOf(entity)) && priceLists(entity).length > 0;

const measures =
  (kind: string) =>
  ({ attributes }: HassEntity): boolean =>
    attributes.device_class === kind && attributes.state_class === "measurement";

const forecastOf = ({ attributes }: HassEntity): string | undefined => {
  const features = Number(attributes.supported_features ?? 0);
  if (features & HOURLY) return "hourly";
  if (features & DAILY) return "daily";
  return features & TWICE_DAILY ? "twice_daily" : undefined;
};

const idsOf = (
  hass: HomeAssistant,
  domain: string,
  suits: (entity: HassEntity) => boolean = () => true,
): string[] => {
  const found = Object.values(hass.states).filter(
    (entity): entity is HassEntity =>
      entity !== undefined &&
      entity.entity_id.startsWith(`${domain}.`) &&
      !hass.entities?.[entity.entity_id]?.hidden &&
      suits(entity),
  );
  const works = ({ state }: HassEntity) => (GONE.has(state) ? 1 : 0);
  return found.sort((a, b) => works(a) - works(b)).map((entity) => entity.entity_id);
};

export const choicesFor = (
  hass: HomeAssistant,
  hasEnergyDashboard: boolean,
): Partial<Record<Template, Choices>> => {
  const energy = idsOf(hass, "sensor", isEnergy);
  const prices = idsOf(hass, "sensor", isPrice);
  const temperature = idsOf(hass, "sensor", measures("temperature"));
  const humidity = idsOf(hass, "sensor", measures("humidity"));
  const weather = idsOf(hass, "weather", (entity) => forecastOf(entity) !== undefined);
  const people = idsOf(hass, "person");
  return {
    ...(energy.length
      ? { energy_compare: { entity: energy }, energy_days: { entity: energy } }
      : {}),
    ...(prices.length ? { prices: { entity: prices } } : {}),
    ...(temperature.length && humidity.length
      ? { comfort: { entity: temperature, humidity } }
      : {}),
    ...(temperature.length ? { temperature_month: { entity: temperature } } : {}),
    ...(weather.length ? { weather: { entity: weather } } : {}),
    ...(hasEnergyDashboard ? { energy_flow: {} } : {}),
    ...(people.length ? { people: { people } } : {}),
  };
};

export const firstPicks = (hass: HomeAssistant, choices: Choices): Picked => {
  const deviceOf = (id: string | undefined) =>
    id === undefined ? undefined : hass.entities?.[id]?.device_id;
  const { entity: entities, humidity, people } = choices;
  const together = entities?.find(
    (id) =>
      deviceOf(id) !== undefined &&
      humidity?.some((other) => deviceOf(other) === deviceOf(id)),
  );
  const entity = together ?? entities?.[0];
  return {
    ...(entity === undefined ? {} : { entity }),
    ...(humidity
      ? {
          humidity:
            humidity.find((id) => together && deviceOf(id) === deviceOf(together)) ??
            humidity[0],
        }
      : {}),
    ...(people ? { people: people.slice(0, MOST_PEOPLE) } : {}),
  };
};

const changes = (entity: string, period?: string): Json => ({
  entity,
  type: "column",
  statistics: { type: "change", ...(period ? { period } : {}) },
  aggregate: "sum",
});

export const fromTemplate = (
  hass: HomeAssistant,
  template: Template,
  { entity, humidity, people = [] }: Picked,
): Json | undefined => {
  if (template === "energy_flow") {
    return {
      energy_dashboard: true,
      range_selector: { presets: ["today", "this_week", "this_month"] },
    };
  }
  if (template === "people") {
    if (people.length === 0) return undefined;
    return {
      chart_type: "timeline",
      graph_span: "24h",
      series: people.map((id) => ({ entity: id })),
    };
  }
  if (!entity) return undefined;
  const found = hass.states[entity];
  switch (template) {
    case "energy_compare":
      return {
        graph_span: "24h",
        span: { start: "day" },
        series: [{ ...changes(entity, "hour"), compare: "1d" }],
      };
    case "energy_days":
      return {
        range_selector: {
          presets: ["this_week", "this_month", "this_year"],
          default: "this_month",
          navigation: true,
        },
        header: { show_trend: false },
        series: [changes(entity)],
      };
    case "prices": {
      const lists = found ? priceLists(found) : [];
      if (lists.length === 0) return undefined;
      return {
        graph_span: lists.length > 1 ? "48h" : "24h",
        span: { start: "day" },
        show: { now_marker: true },
        series: [{ entity, type: "column", data_attribute: lists }],
      };
    }
    case "comfort":
      return humidity
        ? { graph_span: "24h", series: [{ entity }, { entity: humidity }] }
        : undefined;
    case "temperature_month":
      return {
        graph_span: "30d",
        show: { legend: false },
        series: [
          {
            entity,
            type: "band",
            statistics: { period: "day" },
            show: { in_header: false },
          },
          { entity, statistics: { type: "mean", period: "day" } },
        ],
      };
    case "weather":
      return {
        series: [
          {
            entity,
            forecast: (found && forecastOf(found)) ?? "daily",
            show: { weather_icons: true },
          },
        ],
      };
  }
};
