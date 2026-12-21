import { attributePoints } from "./data/series";
import type { HassEntity, HomeAssistant } from "./ha";

type Json = Record<string, unknown>;

export const TEMPLATES = [
  "energy_compare",
  "energy_days",
  "energy_hours",
  "cost",
  "prices",
  "solar",
  "energy_flow",
  "comfort",
  "temperature_month",
  "heating",
  "air",
  "weather",
  "people",
  "batteries",
] as const;
export type Template = (typeof TEMPLATES)[number];

export const PICKS = [
  "entity",
  "price",
  "solar",
  "humidity",
  "people",
  "batteries",
] as const;
type Pick = (typeof PICKS)[number];

export interface Picked {
  entity?: string;
  price?: string;
  solar?: string;
  humidity?: string;
  people?: string[];
  batteries?: string[];
}

export const MULTIPLE = ["people", "batteries"] as const;

export type Names = Record<
  "cost" | "balance" | "good" | "fair" | "poor" | "heating" | "target",
  string
>;

export type Choices = Partial<Record<Pick, string[]>>;

const ENERGY = /^[kMGT]?Wh$/;
const POWER = /^[kMGT]?W$/;
const PER_ENERGY = /^(.+?)\s*\/\s*([kMG]?Wh)$/;
const SOLAR = /solar|photovolt|fotowolt|fotovolt|(?:^|[^a-z])pv(?:[^a-z]|$)/i;
const HOUSE =
  /home|house|consum|load|(?:^|[^a-z])dom(?:[^a-z]|$)|domu|zu[zż]y|verbrauch|haus|maison|casa|huis/i;
const SCALE: Readonly<Record<string, number>> = { k: 1e3, M: 1e6, G: 1e9, T: 1e12 };
const GONE = new Set(["unavailable", "unknown"]);
const MOST_AT_ONCE = 6;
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

const isPriced = (entity: HassEntity): boolean =>
  PER_ENERGY.test(unitOf(entity)) && Number.isFinite(Number(entity.state));

const isPower = (entity: HassEntity): boolean =>
  entity.attributes.state_class === "measurement" && POWER.test(unitOf(entity));

const isBattery = (entity: HassEntity): boolean =>
  entity.attributes.device_class === "battery" &&
  unitOf(entity) === "%" &&
  Number.isFinite(Number(entity.state));

const heats = ({ attributes }: HassEntity): boolean =>
  "hvac_action" in attributes && typeof attributes.current_temperature === "number";

const scaleOf = (unit: string): number =>
  /^[kMGT]W/.test(unit) ? (SCALE[unit.charAt(0)] ?? 1) : 1;

const scaled = (name: string, from: string, to: string): string => {
  const [given, wanted] = [scaleOf(from), scaleOf(to)];
  if (given === wanted) return name;
  return given > wanted ? `${name} * ${given / wanted}` : `${name} / ${wanted / given}`;
};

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

const titleOf = (hass: HomeAssistant, id: string): string => {
  const name = hass.states[id]?.attributes.friendly_name;
  return typeof name === "string" ? `${id} ${name}` : id;
};

const byName = (
  hass: HomeAssistant,
  ids: readonly string[],
  rankOf: (title: string) => number,
): string[] =>
  [...ids].sort((a, b) => rankOf(titleOf(hass, a)) - rankOf(titleOf(hass, b)));

const isSolar = (hass: HomeAssistant, id: string | undefined): boolean =>
  id !== undefined && SOLAR.test(titleOf(hass, id));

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
  const priced = idsOf(hass, "sensor", isPriced);
  const air = idsOf(hass, "sensor", measures("carbon_dioxide"));
  const heating = idsOf(hass, "climate", heats);
  const batteries = idsOf(hass, "sensor", isBattery).sort(
    (a, b) => Number(hass.states[a]?.state) - Number(hass.states[b]?.state),
  );
  const power = idsOf(hass, "sensor", isPower);
  const solar = byName(hass, power, (name) => (SOLAR.test(name) ? 0 : 1));
  const house = byName(hass, power, (name) =>
    SOLAR.test(name) ? 2 : HOUSE.test(name) ? 0 : 1,
  );
  return {
    ...(energy.length
      ? {
          energy_compare: { entity: energy },
          energy_days: { entity: energy },
          energy_hours: { entity: energy },
        }
      : {}),
    ...(energy.length && priced.length
      ? { cost: { entity: energy, price: priced } }
      : {}),
    ...(isSolar(hass, solar[0]) && !isSolar(hass, house[0])
      ? { solar: { entity: house, solar } }
      : {}),
    ...(heating.length ? { heating: { entity: heating } } : {}),
    ...(air.length ? { air: { entity: air } } : {}),
    ...(batteries.length ? { batteries: { batteries } } : {}),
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
  const { entity: entities, humidity, price, solar } = choices;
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
    ...(price ? { price: price[0] } : {}),
    ...(solar ? { solar: solar[0] } : {}),
    ...Object.fromEntries(
      MULTIPLE.flatMap((name) => {
        const ids = choices[name];
        return ids ? [[name, ids.slice(0, MOST_AT_ONCE)]] : [];
      }),
    ),
  };
};

const UNSEEN = { in_chart: false, in_header: false };

const changes = (entity: string, period?: string): Json => ({
  entity,
  type: "column",
  statistics: { type: "change", ...(period ? { period } : {}) },
  aggregate: "sum",
});

export const fromTemplate = (
  hass: HomeAssistant,
  template: Template,
  { entity, humidity, price, solar, people = [], batteries = [] }: Picked,
  names: Names,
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
  if (template === "batteries") {
    if (batteries.length === 0) return undefined;
    return {
      chart_type: "gauge",
      all_series_config: {
        color_threshold: [
          { value: 0, color: "#EF4444" },
          { value: 20, color: "#F59E0B" },
          { value: 50, color: "#10B981" },
        ],
      },
      series: batteries.map((id) => ({ entity: id })),
    };
  }
  if (!entity) return undefined;
  const found = hass.states[entity];
  const unit = found ? unitOf(found) : "";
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
    case "energy_hours":
      return {
        chart_type: "heatmap",
        graph_span: "7d",
        span: { end: "day" },
        series: [{ entity }],
      };
    case "cost": {
      const priced = price === undefined ? undefined : hass.states[price];
      const [, currency, per = ""] =
        PER_ENERGY.exec(priced ? unitOf(priced) : "") ?? [];
      if (currency === undefined) return undefined;
      return {
        graph_span: "24h",
        span: { start: "day" },
        series: [
          {
            entity,
            id: "energy",
            statistics: { type: "change", period: "hour" },
            show: UNSEEN,
          },
          { entity: price, id: "price", show: UNSEEN },
          {
            formula: scaled("energy * price", unit, per),
            name: names.cost,
            unit: currency,
            type: "column",
            aggregate: "sum",
            float_precision: 2,
            compare: "1d",
          },
        ],
      };
    }
    case "solar": {
      const panels = solar === undefined ? undefined : hass.states[solar];
      if (!panels || solar === entity) return undefined;
      const float_precision = scaleOf(unit) === 1 ? 0 : 2;
      const inHouseUnit = scaled("x", unitOf(panels), unit);
      return {
        graph_span: "24h",
        series: [
          { entity, id: "house" },
          {
            entity: solar,
            id: "solar",
            color: "#F59E0B",
            ...(inHouseUnit === "x"
              ? {}
              : { transform: `return ${inHouseUnit};`, unit, float_precision }),
          },
          {
            formula: "house - solar",
            name: names.balance,
            unit,
            type: "area",
            float_precision,
          },
        ],
      };
    }
    case "heating":
      return {
        graph_span: "24h",
        mark_areas: [
          {
            entity,
            attribute: "hvac_action",
            state: "heating",
            name: names.heating,
            color: "#EF4444",
          },
        ],
        mark_lines: [{ entity, attribute: "temperature", name: names.target }],
        series: [
          {
            entity,
            attribute: "current_temperature",
            unit: hass.config.unit_system?.temperature ?? "°C",
          },
        ],
      };
    case "air":
      return {
        chart_type: "time_in_range",
        graph_span: "24h",
        series: [
          {
            entity,
            color_threshold: [
              { value: 0, color: "#10B981", name: names.good },
              { value: 800, color: "#F59E0B", name: names.fair },
              { value: 1200, color: "#EF4444", name: names.poor },
            ],
          },
        ],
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
