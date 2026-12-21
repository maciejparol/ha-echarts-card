import type { HassEntity, HomeAssistant } from "../src/ha";
import { addUnits, startOf } from "../src/span";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const random = (seed: number): number => {
  let value = (seed + 0x6d2b79f5) | 0;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
};

const hash = (text: string): number => {
  let value = 7;
  for (const char of text) value = (Math.imul(value, 31) + char.charCodeAt(0)) | 0;
  return value;
};

const noise = (id: string, at: number, every: number): number => {
  const step = Math.floor(at / every);
  const blend = (at % every) / every;
  const eased = blend * blend * (3 - 2 * blend);
  const a = random(hash(id) + step);
  const b = random(hash(id) + step + 1);
  return a + (b - a) * eased - 0.5;
};

const hourOf = (at: number): number => {
  const date = new Date(at);
  return date.getHours() + date.getMinutes() / 60;
};

const wave = (at: number, peakHour: number): number =>
  Math.cos(((hourOf(at) - peakHour) / 24) * 2 * Math.PI);

const daylight = (at: number): number => {
  const hour = hourOf(at);
  return hour < 7.5 || hour > 16 ? 0 : Math.sin(((hour - 7.5) / 8.5) * Math.PI);
};

interface Numeric {
  unit?: string;
  name: string;
  stateClass?: string;
  icon?: string;
  value: (at: number) => number;
  attributes?: (at: number) => Record<string, unknown>;
}

const ROOMS: Record<string, number> = {
  kitchen: 420,
  living_room: 310,
  office: 260,
  bedroom: 90,
  laundry: 680,
};

const power = (at: number) =>
  Math.max(
    120,
    420 +
      260 * wave(at, 19) +
      180 * Math.max(0, wave(at, 8)) +
      220 * noise("power", at, 25 * MINUTE) +
      (random(Math.floor(at / (40 * MINUTE))) > 0.86
        ? 1400 * Math.max(0, noise("kettle", at, 6 * MINUTE))
        : 0),
  );

const outdoor = (at: number) =>
  3 +
  4.5 * wave(at, 14) +
  3 * noise("outdoor", at, 9 * HOUR) +
  7 * noise("outdoor-weather", at, 4 * DAY);

const hourPrice = (at: number) => {
  const hour = Math.floor(at / HOUR) * HOUR;
  return Number(
    (
      0.58 +
      0.24 * wave(hour, 19) +
      0.12 * Math.max(0, wave(hour, 8)) -
      0.3 * daylight(hour) +
      0.1 * noise("price", hour, 5 * HOUR)
    ).toFixed(3),
  );
};

const prices = (from: number) =>
  Array.from({ length: 24 }, (_, hour) => {
    const start = new Date(from).setHours(hour);
    return {
      start: new Date(start).toISOString(),
      end: new Date(start + HOUR).toISOString(),
      value: hourPrice(start),
    };
  });

const FLOWS: Record<string, string> = {
  "sensor.flow_from_grid": "Grid import",
  "sensor.flow_to_grid": "Grid export",
  "sensor.flow_solar": "Solar",
  "sensor.flow_from_battery": "Battery out",
  "sensor.flow_to_battery": "Battery in",
  "sensor.flow_heat_pump": "Heat pump",
  "sensor.flow_car": "Car charger",
  "sensor.flow_kitchen": "Kitchen",
  "sensor.flow_oven": "Oven",
  "sensor.flow_office": "Office",
};

const NUMERIC: Record<string, Numeric> = {
  "sensor.electricity_price": {
    name: "Electricity price",
    unit: "PLN/kWh",
    value: hourPrice,
    attributes: (at) => {
      const today = new Date(at).setHours(0, 0, 0, 0);
      return {
        raw_today: prices(today),
        raw_tomorrow: prices(new Date(today).setDate(new Date(today).getDate() + 1)),
      };
    },
  },
  "sensor.power": { name: "Power", unit: "W", stateClass: "measurement", value: power },
  "sensor.solar_power": {
    name: "Solar",
    unit: "W",
    stateClass: "measurement",
    value: (at) =>
      Math.max(0, 3200 * daylight(at) * (0.75 + 0.5 * noise("cloud", at, 50 * MINUTE))),
  },
  "sensor.energy": {
    name: "Energy",
    unit: "kWh",
    stateClass: "total_increasing",
    value: (at) => 18_000 + at / HOUR / 2.2,
  },
  "sensor.home_energy": {
    name: "Energy",
    unit: "kWh",
    stateClass: "total_increasing",
    value: (at) => 18_000 + at / HOUR / 2.2,
  },
  "sensor.living_room_temperature": {
    name: "Living room",
    unit: "°C",
    stateClass: "measurement",
    value: (at) => 21.2 + 1.1 * wave(at, 18) + 0.6 * noise("living", at, 2 * HOUR),
  },
  "input_number.target_temperature": {
    name: "Target",
    unit: "°C",
    value: () => 21.5,
  },
  "sensor.outdoor_temperature": {
    name: "Outdoor",
    unit: "°C",
    stateClass: "measurement",
    value: outdoor,
  },
  "weather.home": {
    name: "Home",
    value: outdoor,
    attributes: () => ({ temperature_unit: "°C", precipitation_unit: "mm" }),
  },
  "sensor.heat_pump_power": {
    name: "Heat pump",
    unit: "W",
    stateClass: "measurement",
    value: (at) =>
      Math.max(150, 2300 - 105 * outdoor(at) + 900 * noise("heat-pump", at, 2 * HOUR)),
  },
  "sensor.humidity": {
    name: "Humidity",
    unit: "%",
    stateClass: "measurement",
    value: (at) => 46 - 7 * wave(at, 15) + 5 * noise("humidity", at, 3 * HOUR),
  },
  "sensor.co2": {
    name: "CO₂",
    unit: "ppm",
    stateClass: "measurement",
    value: (at) =>
      Math.max(
        420,
        640 +
          520 * Math.max(0, wave(at, 21)) +
          260 * Math.max(0, wave(at, 8)) +
          180 * noise("co2", at, HOUR),
      ),
  },
  "sensor.wind_direction": {
    name: "Wind direction",
    unit: "°",
    value: (at) =>
      (((250 +
        220 * noise("wind-from", at, 7 * HOUR) +
        70 * noise("wind-veer", at, 50 * MINUTE)) %
        360) +
        360) %
      360,
  },
  "sensor.wind_speed": {
    name: "Wind speed",
    unit: "km/h",
    value: (at) =>
      Math.max(
        0,
        15 +
          26 * noise("wind-speed", at, 4 * HOUR) +
          9 * noise("gust", at, 12 * MINUTE),
      ),
  },
  "sensor.cpu": {
    name: "CPU",
    unit: "%",
    stateClass: "measurement",
    value: (at) => Math.min(100, Math.max(3, 38 + 30 * noise("cpu", at, 4 * MINUTE))),
  },
  "sensor.phone_battery": {
    name: "Phone",
    unit: "%",
    value: (at) => 78 + 6 * noise("phone", at, HOUR),
  },
  "sensor.watch_battery": {
    name: "Watch",
    unit: "%",
    value: (at) => 41 + 4 * noise("watch", at, HOUR),
  },
  "sensor.car_battery": {
    name: "Car",
    unit: "%",
    value: (at) => 63 + 3 * noise("car", at, HOUR),
  },
  "sensor.house_power": {
    name: "House",
    unit: "W",
    stateClass: "measurement",
    value: (at) =>
      380 +
      Object.entries(ROOMS).reduce(
        (sum, [room, watts]) => sum + watts * (1 + 0.25 * noise(room, at, 20 * MINUTE)),
        0,
      ),
  },
  ...Object.fromEntries(
    Object.entries(FLOWS).map(([id, name]) => [
      id,
      { name, unit: "kWh", stateClass: "total_increasing", value: () => 0 },
    ]),
  ),
  "sensor.grid_energy_today": { name: "Grid", unit: "kWh", value: () => 6.4 },
  "sensor.solar_energy_today": { name: "Solar", unit: "kWh", value: () => 9.8 },
  "sensor.heat_pump_energy_today": { name: "Heat pump", unit: "kWh", value: () => 7.1 },
  "sensor.ev_energy_today": { name: "Car charger", unit: "kWh", value: () => 4.3 },
  "sensor.other_energy_today": {
    name: "Everything else",
    unit: "kWh",
    value: () => 4.8,
  },
  ...Object.fromEntries(
    Object.entries(ROOMS).map(([room, watts]) => [
      `sensor.${room}_power`,
      {
        name: room.replace("_", " ").replace(/^./, (char) => char.toUpperCase()),
        unit: "W",
        stateClass: "measurement",
        value: (at: number) => watts * (1 + 0.25 * noise(room, at, 20 * MINUTE)),
      },
    ]),
  ),
};

interface Textual {
  name: string;
  states: string[];
  minutes: number;
}

const TEXTUAL: Record<string, Textual> = {
  "binary_sensor.anna_home": { name: "Anna", states: ["on", "off"], minutes: 300 },
  "binary_sensor.tom_home": { name: "Tom", states: ["on", "off"], minutes: 220 },
  "light.living_room": {
    name: "Living room light",
    states: ["on", "off"],
    minutes: 90,
  },
  "climate.heat_pump": {
    name: "Heat pump",
    states: ["heating", "idle", "heating", "defrosting", "idle"],
    minutes: 70,
  },
};

const runs = (id: string, start: number, end: number): { s: string; lu: number }[] => {
  const spec = TEXTUAL[id];
  if (!spec) return [];
  const result: { s: string; lu: number }[] = [];
  let at = Math.floor((start - 2 * DAY) / HOUR) * HOUR;
  let index = 0;
  while (at < end) {
    const length =
      (0.3 + 1.4 * random(hash(id) + Math.floor(at / MINUTE))) * spec.minutes * MINUTE;
    if (at + length > start) {
      result.push({
        s: spec.states[index % spec.states.length] ?? "off",
        lu: Math.max(at, start) / 1000,
      });
    }
    at += length;
    index += 1;
  }
  return result;
};

const stateOf = (id: string, at: number): string => {
  const numeric = NUMERIC[id];
  if (numeric) return numeric.value(at).toFixed(2);
  const last = runs(id, at - DAY, at).at(-1);
  return last?.s ?? "unknown";
};

const PERIODS: Record<string, number> = { "5minute": 5 * MINUTE, hour: HOUR };
const CALENDAR = ["day", "week", "month"] as const;
const METERS = new Set(["sensor.energy", "sensor.home_energy"]);
const UP_TO_NOW = new Set(["sensor.home_energy"]);

const historyOf = (id: string, message: Record<string, unknown>) => {
  const start = Date.parse(message.start_time as string);
  const end = Math.min(Date.parse(message.end_time as string), Date.now());
  if (TEXTUAL[id]) return runs(id, start, end);
  const numeric = NUMERIC[id];
  if (!numeric) return undefined;
  const step = end - start > 3 * DAY ? 30 * MINUTE : 5 * MINUTE;
  const states = [];
  for (let at = Math.ceil(start / step) * step; at <= end; at += step) {
    states.push({ s: numeric.value(at).toFixed(2), lu: at / 1000 });
  }
  return states;
};

const energyIn = (id: string, at: number): number => {
  const sun = Math.max(0, wave(at, 13));
  const evening = Math.max(0, wave(at, 20));
  const solar = 3.2 * sun;
  const charge = Math.max(0, solar - 1.6);
  const devices: Record<string, number> = {
    "sensor.flow_heat_pump": 0.55,
    "sensor.flow_car": evening > 0.6 ? 1.4 : 0,
    "sensor.flow_kitchen": 0.1 + 0.35 * evening,
    "sensor.flow_oven": 0.25 * evening,
    "sensor.flow_office": 0.12 + 0.1 * sun,
  };
  const used =
    0.2 +
    Object.entries(devices).reduce(
      (sum, [name, value]) => sum + (name === "sensor.flow_oven" ? 0 : value),
      0,
    );
  const toBattery = Math.min(charge, 0.8);
  const fromBattery = Math.min(0.9 * evening, Math.max(0, used - solar));
  const net = used + toBattery - solar - fromBattery;
  return (
    {
      ...devices,
      "sensor.flow_solar": solar,
      "sensor.flow_to_battery": toBattery,
      "sensor.flow_from_battery": fromBattery,
      "sensor.flow_from_grid": Math.max(0, net),
      "sensor.flow_to_grid": Math.max(0, -net),
    }[id] ?? 0
  );
};

const rain = (at: number): number => Math.max(0, 3 * noise("rain", at, 7 * HOUR) - 0.9);

const conditionAt = (at: number): string => {
  if (rain(at) > 0.25) return "pouring";
  if (rain(at) > 0) return "rainy";
  const clouds = noise("cloud", at, 5 * HOUR);
  if (clouds > 0.6) return "cloudy";
  const hour = new Date(at).getHours();
  if (hour < 6 || hour > 20) return "clear-night";
  return clouds > 0.4 ? "partlycloudy" : "sunny";
};

const hourlyForecast = () => {
  const first = Math.floor(Date.now() / HOUR) * HOUR;
  return Array.from({ length: 60 }, (_, hour) => {
    const at = first + hour * HOUR;
    return {
      datetime: new Date(at).toISOString(),
      temperature: Number(outdoor(at).toFixed(1)),
      precipitation: Number(rain(at).toFixed(1)),
      condition: conditionAt(at),
    };
  });
};

const PREFERENCES = {
  energy_sources: [
    {
      type: "grid",
      stat_energy_from: "sensor.flow_from_grid",
      stat_energy_to: "sensor.flow_to_grid",
    },
    { type: "solar", stat_energy_from: "sensor.flow_solar" },
    {
      type: "battery",
      stat_energy_from: "sensor.flow_from_battery",
      stat_energy_to: "sensor.flow_to_battery",
    },
  ],
  device_consumption: [
    { stat_consumption: "sensor.flow_heat_pump" },
    { stat_consumption: "sensor.flow_car" },
    { stat_consumption: "sensor.flow_kitchen" },
    { stat_consumption: "sensor.flow_oven", included_in_stat: "sensor.flow_kitchen" },
    { stat_consumption: "sensor.flow_office" },
  ],
};

const statisticsOf = (id: string, message: Record<string, unknown>) => {
  const numeric = NUMERIC[id];
  if (!numeric?.stateClass) return undefined;
  const unit = CALENDAR.find((name) => name === message.period);
  const length = PERIODS[message.period as string] ?? HOUR;
  const start = Date.parse(message.start_time as string);
  const end = Date.parse(message.end_time as string);
  const now = Date.now();
  const rows = [];
  let at = unit ? startOf(start, unit) : Math.floor(start / length) * length;
  while (at < end) {
    const next = unit ? addUnits(at, unit, 1) : at + length;
    const until =
      unit && UP_TO_NOW.has(id) ? Math.min(next, Math.floor(now / HOUR) * HOUR) : next;
    if (until > now || until <= at) break;
    const from = at;
    const time = until - from;
    const count = 12 * Math.max(1, Math.round(time / DAY));
    const samples = Array.from({ length: count }, (_, index) =>
      (METERS.has(id) ? power : numeric.value)(from + (index * time) / count),
    );
    if (id in FLOWS) {
      const hours = Math.max(1, Math.round(time / HOUR));
      const change = Array.from({ length: hours }, (_, hour) =>
        energyIn(id, from + (hour + 0.5) * HOUR),
      ).reduce((sum, value) => sum + value, 0);
      rows.push({ start: from, end: next, change });
      at = next;
      continue;
    }
    const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
    rows.push({
      start: from,
      end: next,
      mean,
      min: Math.min(...samples),
      max: Math.max(...samples),
      change: METERS.has(id) ? (mean * time) / HOUR / 1000 : undefined,
      state: numeric.value(until),
    });
    at = next;
  }
  return rows;
};

const each = (
  ids: unknown,
  message: Record<string, unknown>,
  answer: (id: string, message: Record<string, unknown>) => unknown,
) =>
  Object.fromEntries(
    (ids as string[]).flatMap((id) => {
      const found = answer(id, message);
      return found === undefined ? [] : [[id, found]];
    }),
  );

const entity = (id: string, at: number): HassEntity => {
  const numeric = NUMERIC[id];
  const textual = TEXTUAL[id];
  const attributes: Record<string, unknown> = {
    friendly_name: numeric?.name ?? textual?.name ?? id,
  };
  if (numeric?.unit) attributes.unit_of_measurement = numeric.unit;
  if (numeric?.stateClass) attributes.state_class = numeric.stateClass;
  Object.assign(attributes, numeric?.attributes?.(at));
  const time = new Date(at).toISOString();
  return {
    entity_id: id,
    state: stateOf(id, at),
    attributes,
    last_changed: time,
    last_updated: time,
  };
};

const ENTITY_IDS = [...Object.keys(NUMERIC), ...Object.keys(TEXTUAL)];

export const mockHass = (
  dark: boolean,
  language = "en",
  at = Date.now(),
): HomeAssistant => ({
  states: Object.fromEntries(ENTITY_IDS.map((id) => [id, entity(id, at)])),
  entities: Object.fromEntries(
    ENTITY_IDS.map((id) => [
      id,
      {
        entity_id: id,
        display_precision:
          NUMERIC[id]?.unit === "kWh" ? 1 : NUMERIC[id]?.unit === "W" ? 0 : 1,
      },
    ]),
  ),
  language,
  locale: {
    language,
    number_format: "language",
    time_format: "language",
    time_zone: "local",
    first_weekday: "monday",
  },
  config: { time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  themes: { darkMode: dark, theme: "default" },
  callWS: (message) => {
    const answer =
      message.type === "history/history_during_period"
        ? each(message.entity_ids, message, historyOf)
        : message.type === "recorder/statistics_during_period"
          ? each(message.statistic_ids, message, statisticsOf)
          : message.type === "energy/get_prefs"
            ? PREFERENCES
            : message.type === "call_service"
              ? { response: { "weather.home": { forecast: hourlyForecast() } } }
              : {};
    return new Promise((resolve) =>
      setTimeout(
        () => {
          resolve(answer);
        },
        150 + 200 * Math.random(),
      ),
    );
  },
  formatEntityState: (state, value) => {
    const text = value ?? state.state;
    return text.replace("_", " ").replace(/^./, (char) => char.toUpperCase());
  },
});

export const tick = (hass: HomeAssistant, at = Date.now()): HomeAssistant => {
  const states = { ...hass.states };
  for (const id of [
    "sensor.power",
    "sensor.cpu",
    "sensor.living_room_temperature",
    "sensor.co2",
    "sensor.solar_power",
  ]) {
    states[id] = entity(id, at);
  }
  return { ...hass, states };
};
