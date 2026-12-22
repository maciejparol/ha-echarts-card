import { isStatistic, type HomeAssistant } from "../ha";
import { startOf, type Span } from "../span";
import type { StatPeriod } from "../types";
import {
  fetchStatisticInfo,
  fetchStatistics,
  statisticTime,
  type StatisticRow,
} from "./history";

type Id = string | null | undefined;

interface EnergySource {
  type: string;
  name?: string;
  stat_energy_from?: Id;
  stat_energy_to?: Id;
  stat_energy_from_grid?: Id;
  stat_energy_from_solar?: Id;
  stat_energy_to_home?: Id;
  stat_energy_to_grid?: Id;
  flow_from?: { stat_energy_from?: Id }[];
  flow_to?: { stat_energy_to?: Id }[];
}

interface EnergyDevice {
  stat_consumption: string;
  name?: string;
  included_in_stat?: Id;
}

export interface EnergyPreferences {
  energy_sources?: EnergySource[];
  device_consumption?: EnergyDevice[];
}

export type FlowKind =
  | "grid"
  | "solar"
  | "battery"
  | "home"
  | "grid_return"
  | "battery_charge"
  | "device"
  | "other"
  | "untracked";

export interface FlowNode {
  id: string;
  kind: FlowKind;
  name?: string;
  entity?: string;
}

export interface FlowLink {
  source: string;
  target: string;
  value: number;
}

export interface EnergyFlow {
  nodes: FlowNode[];
  links: FlowLink[];
}

const DAY = 86_400_000;
const MOST_DEVICES = 20;
const SMALLEST = 0.01;

const METERS = [
  "grid",
  "solar",
  "discharge",
  "toGrid",
  "charge",
  "gridToBattery",
  "solarToBattery",
  "batteryToHome",
  "batteryToGrid",
  "home",
] as const;
type Meter = (typeof METERS)[number];
type Meters = Record<Meter, string[]>;

const metersOf = (sources: readonly EnergySource[]): Meters => {
  const meters = Object.fromEntries(
    METERS.map((meter) => [meter, [] as string[]]),
  ) as Meters;
  const add = (meter: Meter, id: Id) => {
    if (id) meters[meter].push(id);
  };
  for (const source of sources) {
    if (source.type === "grid") {
      add("grid", source.stat_energy_from);
      add("toGrid", source.stat_energy_to);
      for (const flow of source.flow_from ?? []) add("grid", flow.stat_energy_from);
      for (const flow of source.flow_to ?? []) add("toGrid", flow.stat_energy_to);
    } else if (source.type === "solar") {
      add("solar", source.stat_energy_from);
    } else if (source.type === "home") {
      add("home", source.stat_energy_to);
    } else if (source.type === "battery") {
      add("discharge", source.stat_energy_from);
      add("charge", source.stat_energy_to);
      add("gridToBattery", source.stat_energy_from_grid);
      add("solarToBattery", source.stat_energy_from_solar);
      add("batteryToHome", source.stat_energy_to_home);
      add("batteryToGrid", source.stat_energy_to_grid);
    }
  }
  return meters;
};

const linkId = (source: string, target: string) => `${source}>${target}`;

const share = (
  read: (meter: Meter) => number,
  has: (meter: Meter) => boolean,
  add: (source: FlowKind, target: FlowKind, value: number) => void,
): void => {
  const known = (meter: Meter, flow: number) => (has(meter) ? flow : 0);
  const gridToBattery = read("gridToBattery");
  const solarToBattery = read("solarToBattery");
  const batteryToHome = read("batteryToHome");
  const batteryToGrid = read("batteryToGrid");
  const used =
    read("grid") +
    read("solar") +
    read("discharge") +
    batteryToHome +
    known("toGrid", batteryToGrid) -
    read("toGrid") -
    read("charge") -
    known("grid", gridToBattery) -
    known("solar", solarToBattery);

  const left = {
    grid: Math.max(read("grid") - gridToBattery, 0),
    solar: Math.max(read("solar") - solarToBattery, 0),
    battery: read("discharge"),
    grid_return: Math.max(read("toGrid") - batteryToGrid, 0),
    battery_charge: read("charge"),
    home: Math.max(used - batteryToHome, 0),
  };
  const pass = (
    source: "grid" | "solar" | "battery",
    target: "grid_return" | "battery_charge" | "home",
    most = Infinity,
  ) => {
    const value = Math.max(Math.min(left[source], left[target], most), 0);
    left[source] -= value;
    left[target] -= value;
    add(source, target, value);
  };

  add("grid", "battery_charge", gridToBattery);
  add("solar", "battery_charge", solarToBattery);
  add("battery", "home", batteryToHome);
  add("battery", "grid_return", batteryToGrid);
  pass("grid", "battery_charge", left.grid - left.home);
  pass("solar", "battery_charge");
  pass("solar", "grid_return");
  pass("battery", "grid_return");
  pass("grid", "battery_charge");
  pass("solar", "home");
  pass("battery", "home");
  pass("grid", "home");
};

const parentsOf = (
  device: EnergyDevice,
  devices: ReadonlyMap<string, EnergyDevice>,
): string[] => {
  const parents: string[] = [];
  let next = device.included_in_stat;
  while (next && devices.has(next) && !parents.includes(next)) {
    if (next === device.stat_consumption) return [];
    parents.push(next);
    next = devices.get(next)?.included_in_stat;
  }
  return parents;
};

type Rows = ReadonlyMap<string, readonly StatisticRow[]>;

export const energyFlow = (preferences: EnergyPreferences, rows: Rows): EnergyFlow => {
  const sources = preferences.energy_sources ?? [];
  const meters = metersOf(sources);
  const changes = new Map<number, Partial<Record<Meter, number>>>();
  for (const meter of METERS) {
    for (const row of meters[meter].flatMap((id) => rows.get(id) ?? [])) {
      if (typeof row.change !== "number") continue;
      const at = statisticTime(row, "start");
      const period = changes.get(at) ?? {};
      period[meter] = (period[meter] ?? 0) + row.change;
      changes.set(at, period);
    }
  }

  const links = new Map<string, FlowLink>();
  const add = (source: string, target: string, value: number) => {
    if (!(value > 0)) return;
    const link = links.get(linkId(source, target));
    if (link) link.value += value;
    else links.set(linkId(source, target), { source, target, value });
  };
  for (const period of changes.values()) {
    share(
      (meter) => Math.max(period[meter] ?? 0, 0),
      (meter) => meters[meter].length > 0,
      add,
    );
  }

  const totalOf = (id: string) =>
    (rows.get(id) ?? []).reduce((sum, { change }) => sum + (change ?? 0), 0);
  const devices = new Map(
    (preferences.device_consumption ?? []).map((item) => [item.stat_consumption, item]),
  );
  const totals = new Map([...devices.keys()].map((id) => [id, totalOf(id)]));
  const kept = new Set<string>();
  const ranked = [...devices.values()]
    .filter(({ stat_consumption: id }) => (totals.get(id) ?? 0) > 0)
    .sort(
      (a, b) =>
        (totals.get(b.stat_consumption) ?? 0) - (totals.get(a.stat_consumption) ?? 0),
    );
  for (const device of ranked) {
    if (kept.size >= MOST_DEVICES) break;
    kept.add(device.stat_consumption);
    for (const parent of parentsOf(device, devices)) {
      if ((totals.get(parent) ?? 0) > 0) kept.add(parent);
    }
  }
  const measured = meters.home.reduce((sum, id) => sum + totalOf(id), 0);
  const arrived = [...links.values()]
    .filter(({ target }) => target === "home")
    .reduce((sum, { value }) => sum + value, 0);
  let untracked = meters.home.length ? measured : arrived;
  for (const device of ranked) {
    const id = device.stat_consumption;
    const value = totals.get(id) ?? 0;
    const parent = parentsOf(device, devices).find((item) => kept.has(item));
    if (parent === undefined) untracked -= value;
    if (kept.has(id)) add(parent ?? "home", id, value);
    else if (parent === undefined) add("home", "other", value);
  }
  if (devices.size > 0 && untracked >= SMALLEST) add("home", "untracked", untracked);

  const used = new Set(
    [...links.values()].flatMap(({ source, target }) => [source, target]),
  );
  const home = sources.find(({ type }) => type === "home")?.name;
  const fixed: FlowNode[] = [
    { id: "grid", kind: "grid" },
    { id: "solar", kind: "solar" },
    { id: "battery", kind: "battery" },
    { id: "home", kind: "home", name: home },
    { id: "grid_return", kind: "grid_return" },
    { id: "battery_charge", kind: "battery_charge" },
  ];
  const nodes: FlowNode[] = [
    ...fixed,
    ...ranked.map(({ stat_consumption: id, name }): FlowNode => ({
      id,
      kind: "device",
      name,
      entity: isStatistic(id) ? undefined : id,
    })),
    { id: "other", kind: "other" },
    { id: "untracked", kind: "untracked" },
  ];
  return {
    nodes: nodes.filter(({ id }) => used.has(id)),
    links: [...links.values()],
  };
};

export const flowPeriod = ({ start, end }: Span): StatPeriod => {
  const days = (end - start) / DAY;
  const whole = (unit: "month" | "day") =>
    startOf(start, unit) === start && startOf(end, unit) === end;
  if (days > 35) return whole("month") ? "month" : "day";
  return days > 2 && whole("day") ? "day" : "hour";
};

export const readPreferences = async (
  hass: HomeAssistant,
): Promise<EnergyPreferences> => {
  try {
    const found = await hass.callWS({ type: "energy/get_prefs" });
    return found ?? {};
  } catch (error) {
    if ((error as { code?: unknown } | undefined)?.code === "not_found") return {};
    throw error;
  }
};

export const loadEnergyFlow = async (
  hass: HomeAssistant,
  span: Span,
): Promise<EnergyFlow> => {
  const preferences = await readPreferences(hass);
  const meters = Object.values(metersOf(preferences.energy_sources ?? [])).flat();
  if (meters.length === 0) {
    throw new Error(
      "energy_dashboard needs the Energy dashboard: add a grid, solar panels or a battery in Settings, Dashboards, Energy",
    );
  }
  const devices = preferences.device_consumption ?? [];
  const ids = [
    ...new Set([...meters, ...devices.map((device) => device.stat_consumption)]),
  ];
  const nameless = devices
    .filter(({ name, stat_consumption: id }) => !name && isStatistic(id))
    .map((device) => device.stat_consumption);
  const [lists, about] = await Promise.all([
    Promise.all(
      ids.map((id) =>
        fetchStatistics(hass, id, span.start, span.end, flowPeriod(span), ["change"], {
          energy: "kWh",
        }),
      ),
    ),
    nameless.length ? fetchStatisticInfo(hass, nameless) : undefined,
  ]);
  const flow = energyFlow(
    preferences,
    new Map(ids.map((id, index) => [id, lists[index] ?? []])),
  );
  return {
    ...flow,
    nodes: flow.nodes.map((node) => ({
      ...node,
      name: node.name ?? about?.get(node.id)?.name,
    })),
  };
};
