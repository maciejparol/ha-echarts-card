import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeConfig } from "../src/config";
import { EChartsCardEditor } from "../src/editor-element";
import { EDITOR_TYPE } from "../src/editor-file";
import type { HassEntity, HomeAssistant } from "../src/ha";
import { stubConfig } from "../src/stub";
import {
  TEMPLATES,
  choicesFor,
  firstPicks,
  fromTemplate,
  type Template,
} from "../src/templates";
import { checkCard } from "../src/tools/check";
import { HOUR, NOW, entity, fakeHass } from "./fixtures";

type Json = Record<string, unknown>;

const NAMES = {
  cost: "Cost",
  balance: "Balance",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
  heating: "Heating",
  target: "Target",
};
const TYPE = "custom:echarts-card";
const prices = Array.from({ length: 24 }, (_, hour) => ({
  start: new Date(NOW + hour * HOUR).toISOString(),
  value: hour / 10,
}));

const measured = (id: string, kind: string, unit: string, state = "20"): HassEntity =>
  entity(id, state, {
    device_class: kind,
    state_class: "measurement",
    unit_of_measurement: unit,
  });
const energy = (id: string, state = "5"): HassEntity =>
  entity(id, state, { state_class: "total_increasing", unit_of_measurement: "kWh" });

const HOME: HassEntity[] = [
  measured("sensor.power", "power", "W"),
  energy("sensor.gone", "unavailable"),
  energy("sensor.energy"),
  entity("sensor.price", "0.5", {
    unit_of_measurement: "PLN/kWh",
    raw_today: prices,
    raw_tomorrow: [],
  }),
  measured("sensor.outdoor", "temperature", "°C"),
  measured("sensor.bedroom", "temperature", "°C"),
  measured("sensor.bedroom_humidity", "humidity", "%"),
  entity("weather.home", "sunny", { supported_features: 1 }),
  measured("sensor.solar", "power", "kW"),
  measured("sensor.co2", "carbon_dioxide", "ppm", "700"),
  measured("sensor.remote_battery", "battery", "%", "80"),
  measured("sensor.door_battery", "battery", "%", "9"),
  entity("climate.home", "heat", {
    hvac_action: "idle",
    current_temperature: 21,
    temperature: 22,
  }),
  entity("person.anna", "home"),
  entity("person.tom", "not_home"),
];

const homeOf = (states = HOME, callWS?: HomeAssistant["callWS"]): HomeAssistant => ({
  ...fakeHass(states, callWS),
  entities: {
    "sensor.bedroom": { entity_id: "sensor.bedroom", device_id: "thermometer" },
    "sensor.bedroom_humidity": {
      entity_id: "sensor.bedroom_humidity",
      device_id: "thermometer",
    },
  },
});

describe("templates", () => {
  const hass = homeOf();
  const choices = choicesFor(hass, true);
  const make = (template: Template) =>
    fromTemplate(hass, template, firstPicks(hass, choices[template] ?? {}), NAMES);

  it.each(TEMPLATES)("%s makes a valid card", (template) => {
    const card = { type: TYPE, ...make(template) };
    expect(Object.keys(card).length).toBeGreaterThan(1);
    expect(checkCard(card)).toEqual([]);
    expect(() => normalizeConfig(card)).not.toThrow();
  });

  it("suit the entities", () => {
    expect(choices.energy_days).toEqual({ entity: ["sensor.energy", "sensor.gone"] });
    expect(make("prices")).toMatchObject({
      graph_span: "48h",
      series: [{ data_attribute: ["raw_today", "raw_tomorrow"] }],
    });
    expect(make("comfort")?.series).toEqual([
      { entity: "sensor.bedroom" },
      { entity: "sensor.bedroom_humidity" },
    ]);
    expect(make("weather")).toMatchObject({ series: [{ forecast: "daily" }] });
    expect(make("people")?.series).toHaveLength(2);
  });

  it("calculate in the same units", () => {
    const formulaOf = (card: Json | undefined) => (card?.series as Json[]).at(-1);
    expect(make("solar")?.series).toMatchObject([
      { entity: "sensor.power" },
      {
        entity: "sensor.solar",
        transform: "return x * 1000;",
        unit: "W",
        float_precision: 0,
      },
      { formula: "house - solar", unit: "W" },
    ]);
    const watts = homeOf([
      measured("sensor.power", "power", "W"),
      measured("sensor.solar", "power", "W"),
    ]);
    const picked = { entity: "sensor.power", solar: "sensor.solar" };
    const [, panels] = fromTemplate(watts, "solar", picked, NAMES)?.series as Json[];
    expect(panels).not.toHaveProperty("transform");
    expect(formulaOf(make("cost"))).toMatchObject({
      formula: "energy * price",
      unit: "PLN",
    });
    const cost = (energyUnit: string, priceUnit: string) => {
      const attributes = { state_class: "total", unit_of_measurement: energyUnit };
      const states = [
        entity("sensor.e", "1", attributes),
        entity("sensor.p", "1", { unit_of_measurement: priceUnit }),
      ];
      const picked = { entity: "sensor.e", price: "sensor.p" };
      return formulaOf(fromTemplate(fakeHass(states), "cost", picked, NAMES));
    };
    expect(cost("Wh", "€/kWh")).toMatchObject({
      formula: "energy * price / 1000",
      unit: "€",
    });
    expect(cost("MWh", "ct / kWh")).toMatchObject({
      formula: "energy * price * 1000",
      unit: "ct",
    });
  });

  it("guess what is solar, and show the emptiest batteries first", () => {
    expect(firstPicks(hass, choices.solar ?? {})).toEqual({
      entity: "sensor.power",
      solar: "sensor.solar",
    });
    expect(make("batteries")?.series).toEqual([
      { entity: "sensor.door_battery" },
      { entity: "sensor.remote_battery" },
    ]);
    const plugs = [
      measured("sensor.washer", "power", "W"),
      measured("sensor.fridge", "power", "W"),
    ];
    expect(choicesFor(fakeHass(plugs), false)).toEqual({});
  });

  it("are left out without entities for them", () => {
    expect(choicesFor(fakeHass(), false)).toEqual({});
    const hidden = homeOf([energy("sensor.energy")]);
    hidden.entities = { "sensor.energy": { entity_id: "sensor.energy", hidden: true } };
    expect(choicesFor(hidden, false)).toEqual({});
    const plain = [entity("sensor.price", "1", { unit_of_measurement: "PLN/kWh" })];
    expect(choicesFor(fakeHass(plain), false)).toEqual({});
  });

  it("wait for what is not picked yet", () => {
    for (const template of TEMPLATES.filter((name) => name !== "energy_flow")) {
      expect(fromTemplate(hass, template, {}, NAMES)).toBeUndefined();
    }
    expect(
      fromTemplate(hass, "comfort", { entity: "sensor.bedroom" }, NAMES),
    ).toBeUndefined();
  });
});

describe("templates in the editor", () => {
  type Form = HTMLElement & { data: Json; schema: Json[] };

  afterEach(() => {
    document.body.replaceChildren();
  });

  const open = async (config: Json, hass: HomeAssistant) => {
    if (!customElements.get(EDITOR_TYPE)) {
      customElements.define(EDITOR_TYPE, EChartsCardEditor);
    }
    const editor = new EChartsCardEditor();
    const saved: Json[] = [];
    editor.addEventListener("config-changed", (event) => {
      const { config: next } = (event as CustomEvent<{ config: Json }>).detail;
      saved.push(next);
      editor.setConfig(next);
    });
    editor.hass = hass;
    editor.setConfig(config);
    document.body.append(editor);
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      await editor.updateComplete;
    };
    await settle();
    const forms = () => [
      ...(editor.shadowRoot?.querySelectorAll<Form>("ha-form") ?? []),
    ];
    const change = async (form: Form | undefined, value: Json) => {
      form?.dispatchEvent(new CustomEvent("value-changed", { detail: { value } }));
      await settle();
    };
    const offered = () => {
      const selector = forms()[0]?.schema[0]?.selector as {
        select?: { options: { value: string }[] };
      };
      return selector.select?.options.map(({ value }) => value);
    };
    return { saved, forms, change, offered };
  };
  const fresh = (hass: HomeAssistant) => ({ type: TYPE, ...stubConfig(hass) });

  it("fill in a new card, until something else is changed", async () => {
    const hass = homeOf();
    const { saved, forms, change, offered } = await open(fresh(hass), hass);
    expect(forms()).toHaveLength(2);
    expect(offered()).not.toContain("energy_flow");
    await change(forms()[0], { template: "energy_compare" });
    expect(saved.at(-1)).toMatchObject({
      type: TYPE,
      series: [{ entity: "sensor.energy", compare: "1d" }],
    });
    await change(forms()[0], { ...forms()[0]?.data, entity: "sensor.gone" });
    expect(saved.at(-1)).toMatchObject({ series: [{ entity: "sensor.gone" }] });
    await change(forms()[0], { ...forms()[0]?.data, entity: undefined });
    expect(saved).toHaveLength(2);
    await change(forms()[0], { template: "people" });
    expect(saved.at(-1)).toMatchObject({ chart_type: "timeline" });
    expect(saved.at(-1)).not.toHaveProperty("span");
    await change(forms().at(-1), { ...forms().at(-1)?.data, title: "At home" });
    expect(saved.at(-1)).toMatchObject({ title: "At home", chart_type: "timeline" });
    expect(forms()).toHaveLength(1);
  });

  it("are not offered for a card that is set up", async () => {
    const hass = homeOf();
    for (const change of [
      { title: "Mine" },
      { graph_span: "7d" },
      { series: [{ entity: "sensor.energy", type: "area" }] },
    ]) {
      const { forms } = await open({ ...fresh(hass), ...change }, hass);
      expect(forms()).toHaveLength(1);
    }
  });

  it("offer the flow of energy when the Energy dashboard is set up", async () => {
    const callWS = vi.fn((message: Json) =>
      Promise.resolve(
        message.type === "energy/get_prefs"
          ? { energy_sources: [{ type: "grid" }] }
          : [],
      ),
    );
    const hass = homeOf(HOME, callWS);
    const { offered, forms, change, saved } = await open(fresh(hass), hass);
    expect(offered()).toContain("energy_flow");
    await change(forms()[0], { template: "energy_flow" });
    expect(saved.at(-1)).toMatchObject({ energy_dashboard: true });
    expect(saved.at(-1)).not.toHaveProperty("series");
  });

  it("are left out when none suits, or the Energy dashboard cannot be read", async () => {
    const states = [measured("sensor.power", "power", "W")];
    const hass = homeOf(states, () => Promise.reject(new Error("no")));
    const { forms } = await open(fresh(hass), hass);
    expect(forms()).toHaveLength(1);
  });
});
