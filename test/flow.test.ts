import { describe, expect, it, vi } from "vitest";
import {
  energyFlow,
  flowPeriod,
  loadEnergyFlow,
  type EnergyFlow,
  type EnergyPreferences,
} from "../src/data/flow";
import type { StatisticRow } from "../src/data/history";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import { normalizeConfig } from "../src/config";
import { DAY, HOUR, NOW, buildContext, entity, fakeHass } from "./fixtures";

const START = NOW - DAY;

const rows = (...changes: (number | null)[]): StatisticRow[] =>
  changes.map((change, hour) => ({
    start: START + hour * HOUR,
    end: START + (hour + 1) * HOUR,
    change,
  }));

const HOUSE: EnergyPreferences["energy_sources"] = [
  { type: "grid", stat_energy_from: "s.grid", stat_energy_to: "s.export" },
  { type: "solar", stat_energy_from: "s.solar" },
  { type: "battery", stat_energy_from: "s.out", stat_energy_to: "s.in" },
];

const drawn = ({ links }: EnergyFlow) =>
  Object.fromEntries(
    links.map(({ source, target, value }) => [
      `${source}>${target}`,
      Number(value.toFixed(3)),
    ]),
  );

const flowOf = (
  preferences: EnergyPreferences,
  statistics: Record<string, StatisticRow[]>,
) => energyFlow(preferences, new Map(Object.entries(statistics)));

describe("energyFlow", () => {
  it("reads a grid with several tariffs, as older Home Assistant keeps them", () => {
    const flow = flowOf(
      {
        energy_sources: [
          {
            type: "grid",
            flow_from: [{ stat_energy_from: "s.day" }, { stat_energy_from: "s.night" }],
            flow_to: [{ stat_energy_to: "s.export" }],
          },
          { type: "solar", stat_energy_from: "s.solar" },
        ],
      },
      { "s.day": rows(2), "s.night": rows(3), "s.export": rows(1), "s.solar": rows(4) },
    );
    expect(drawn(flow)).toEqual({
      "solar>grid_return": 1,
      "solar>home": 3,
      "grid>home": 5,
    });
  });

  it("fills the battery and the grid from the sun first, hour by hour", () => {
    const flow = flowOf(
      { energy_sources: HOUSE },
      {
        "s.grid": rows(0, 1),
        "s.export": rows(2, 0),
        "s.solar": rows(6, 0),
        "s.in": rows(3, 0),
        "s.out": rows(0, 2),
      },
    );
    expect(drawn(flow)).toEqual({
      "solar>battery_charge": 3,
      "solar>grid_return": 2,
      "solar>home": 1,
      "battery>home": 2,
      "grid>home": 1,
    });
  });

  it("charges from the grid with what the house did not use", () => {
    const flow = flowOf(
      { energy_sources: HOUSE },
      { "s.grid": rows(5), "s.solar": rows(1), "s.in": rows(4) },
    );
    expect(drawn(flow)).toEqual({
      "grid>battery_charge": 3,
      "solar>battery_charge": 1,
      "grid>home": 2,
    });
  });

  it("keeps the flows a battery measures by itself", () => {
    const flow = flowOf(
      {
        energy_sources: [
          { type: "grid", stat_energy_from: "s.grid", stat_energy_to: "s.export" },
          { type: "solar", stat_energy_from: "s.solar" },
          {
            type: "battery",
            stat_energy_from_grid: "s.gb",
            stat_energy_to_home: "s.bh",
            stat_energy_to_grid: "s.bg",
          },
        ],
      },
      {
        "s.grid": rows(3),
        "s.export": rows(2),
        "s.solar": rows(2),
        "s.gb": rows(1),
        "s.bh": rows(1.5),
        "s.bg": rows(0.5),
      },
    );
    expect(drawn(flow)).toEqual({
      "grid>battery_charge": 1,
      "battery>home": 1.5,
      "battery>grid_return": 0.5,
      "solar>grid_return": 1.5,
      "solar>home": 0.5,
      "grid>home": 2,
    });
  });

  it("puts devices under the one that includes them, and the rest as untracked", () => {
    const flow = flowOf(
      {
        energy_sources: [{ type: "grid", stat_energy_from: "s.grid" }],
        device_consumption: [
          { stat_consumption: "s.kitchen", name: "Kitchen" },
          { stat_consumption: "s.oven", included_in_stat: "s.kitchen" },
          { stat_consumption: "s.idle" },
          { stat_consumption: "s.lost", included_in_stat: "s.gone" },
        ],
      },
      {
        "s.grid": rows(6, 4),
        "s.kitchen": rows(3, null, 1),
        "s.oven": rows(2),
        "s.idle": rows(0),
        "s.lost": rows(1),
      },
    );
    expect(drawn(flow)).toEqual({
      "grid>home": 10,
      "home>s.kitchen": 4,
      "s.kitchen>s.oven": 2,
      "home>s.lost": 1,
      "home>untracked": 5,
    });
    expect(flow.nodes.find(({ id }) => id === "s.kitchen")?.name).toBe("Kitchen");
    expect(flow.nodes.map(({ id }) => id)).not.toContain("s.idle");
  });

  it("does not follow devices that include each other", () => {
    const flow = flowOf(
      {
        energy_sources: [{ type: "grid", stat_energy_from: "s.grid" }],
        device_consumption: [
          { stat_consumption: "s.a", included_in_stat: "s.b" },
          { stat_consumption: "s.b", included_in_stat: "s.a" },
        ],
      },
      { "s.grid": rows(5), "s.a": rows(2), "s.b": rows(3) },
    );
    expect(drawn(flow)).toEqual({ "grid>home": 5, "home>s.b": 3, "home>s.a": 2 });
  });

  it("joins the smallest devices past the twentieth", () => {
    const ids = Array.from({ length: 25 }, (_, index) => `s.d${index + 1}`);
    const flow = flowOf(
      {
        energy_sources: [{ type: "grid", stat_energy_from: "s.grid" }],
        device_consumption: ids.map((id) => ({ stat_consumption: id })),
      },
      {
        "s.grid": rows(400),
        ...Object.fromEntries(ids.map((id, index) => [id, rows(index + 1)])),
      },
    );
    const links = drawn(flow);
    expect(links["home>other"]).toBe(1 + 2 + 3 + 4 + 5);
    expect(links["home>untracked"]).toBe(400 - 325);
    expect(flow.nodes.filter(({ kind }) => kind === "device")).toHaveLength(20);
  });

  it("takes the use of the house from its own meter", () => {
    const flow = flowOf(
      {
        energy_sources: [
          { type: "grid", stat_energy_from: "s.grid" },
          { type: "home", stat_energy_to: "s.home", name: "Cottage" },
        ],
        device_consumption: [{ stat_consumption: "s.a" }],
      },
      { "s.grid": rows(5), "s.home": rows(4), "s.a": rows(1) },
    );
    expect(drawn(flow)["home>untracked"]).toBe(3);
    expect(flow.nodes.find(({ id }) => id === "home")?.name).toBe("Cottage");
  });
});

describe("loadEnergyFlow", () => {
  const day = { start: START, end: START + DAY };

  it("asks once for every meter, in kWh", async () => {
    const callWS = vi.fn((message: Record<string, unknown>) =>
      Promise.resolve(
        message.type === "energy/get_prefs"
          ? {
              energy_sources: HOUSE,
              device_consumption: [{ stat_consumption: "opower:car" }],
            }
          : message.type === "recorder/get_statistics_metadata"
            ? [{ statistic_id: "opower:car", name: "Car" }]
            : { "s.grid": rows(3), "opower:car": rows(1) },
      ),
    );
    const flow = await loadEnergyFlow(fakeHass([], callWS), day);
    expect(callWS).toHaveBeenCalledTimes(3);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "recorder/statistics_during_period",
        period: "hour",
        types: ["change"],
        units: { energy: "kWh" },
        statistic_ids: ["s.grid", "s.solar", "s.out", "s.export", "s.in", "opower:car"],
      }),
    );
    expect(flow.nodes.find(({ id }) => id === "opower:car")).toEqual({
      id: "opower:car",
      kind: "device",
      name: "Car",
      entity: undefined,
    });
  });

  it("says what is missing when the Energy dashboard is not set up", async () => {
    const none = fakeHass([], () =>
      Promise.reject(Object.assign(new Error("No prefs"), { code: "not_found" })),
    );
    await expect(loadEnergyFlow(none, day)).rejects.toThrow(/Energy dashboard/);
    const offline = fakeHass([], () => Promise.reject(new Error("Offline")));
    await expect(loadEnergyFlow(offline, day)).rejects.toThrow("Offline");
  });

  it("reads longer periods only where they begin and end with the window", () => {
    const at = (...date: [number, number, number, number?]) =>
      new Date(...date).getTime();
    const period = (start: number, end: number) => flowPeriod({ start, end });
    expect(period(at(2026, 5, 1), at(2026, 5, 2))).toBe("hour");
    expect(period(at(2026, 5, 1), at(2026, 5, 8))).toBe("day");
    expect(period(at(2026, 5, 1, 9), at(2026, 5, 8, 9))).toBe("hour");
    expect(period(at(2026, 0, 1), at(2027, 0, 1))).toBe("month");
    expect(period(at(2026, 0, 5), at(2026, 5, 5))).toBe("day");
  });
});

describe("a sankey of the Energy dashboard", () => {
  it("needs no series, and shows today", () => {
    const config = normalizeConfig({
      type: "custom:echarts-card",
      energy_dashboard: true,
    });
    expect(config).toMatchObject({
      chartType: "sankey",
      series: [],
      span: { start: "day" },
      graphSpan: { ms: DAY },
    });
    expect(() =>
      normalizeConfig({
        type: "custom:echarts-card",
        chart_type: "line",
        energy_dashboard: true,
        series: [],
      }),
    ).toThrow(/sankey/);
  });

  it("names its nodes, and leaves out what is under min_flow", () => {
    const energyFlow: EnergyFlow = {
      nodes: [
        { id: "grid", kind: "grid" },
        { id: "home", kind: "home" },
        { id: "sensor.car", kind: "device", entity: "sensor.car" },
        { id: "sensor.tv", kind: "device", name: "TV", entity: "sensor.tv" },
      ],
      links: [
        { source: "grid", target: "home", value: 5 },
        { source: "home", target: "sensor.car", value: 4 },
        { source: "home", target: "sensor.tv", value: 0.05 },
      ],
    };
    const hass = fakeHass([entity("sensor.car", "1", { friendly_name: "Grid" })]);
    const option = buildOption({
      ...buildContext({ energy_dashboard: true, min_flow: 0.1 }, [], hass),
      energyFlow,
      now: NOW,
    });
    const [sankey] = option.series as Json[];
    expect(sankey?.data).toMatchObject([
      { id: "grid", name: "Grid" },
      { id: "home", name: "Home" },
      { id: "sensor.car", name: "Grid", entity: "sensor.car" },
    ]);
    expect(sankey?.links).toHaveLength(2);
    const { formatter } = option.tooltip as { formatter: (params: Json) => string };
    const tip = formatter({
      dataType: "edge",
      value: 4,
      data: { source: "home", target: "sensor.car" },
    });
    expect(tip).toContain("Home → Grid");
    expect(tip).toContain("4 kWh");
  });
});
