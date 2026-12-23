import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EChartsCard } from "../src/card";
import { normalizeConfig } from "../src/config";
import { limitEntities, withLimits } from "../src/data/thresholds";
import "../src/index";
import type { Json } from "../src/options/common";
import { HOUR, NOW, entity, fakeHass } from "./fixtures";

const chart = vi.hoisted(() => ({
  setOption: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
  on: vi.fn(),
  onSelect: vi.fn(),
  select: vi.fn(),
  onMove: vi.fn(),
  setGroup: vi.fn(),
}));

vi.mock("../src/echarts", () => ({ createChart: () => chart }));

const cardOf = (...color_threshold: Record<string, unknown>[]) => ({
  type: "custom:echarts-card",
  series: [{ entity: "sensor.a", color_threshold }],
});

const read = (states: Parameters<typeof fakeHass>[0], ...list: Json[]) =>
  withLimits(normalizeConfig(cardOf(...list)), fakeHass(states)).series[0]?.thresholds;

const LIMIT = "input_number.limit";
const blue = { value: 0, color: "blue" };

describe("thresholds from entities", () => {
  it("take the state, in order with the fixed ones", () => {
    const list = [{ entity: LIMIT, color: "red", name: "High" }, blue];
    expect(read([entity(LIMIT, "25")], ...list)).toEqual([
      blue,
      { value: 25, color: "red", name: "High" },
    ]);
    expect(read([entity(LIMIT, "-5")], ...list)?.map(({ value }) => value)).toEqual([
      -5, 0,
    ]);
  });

  it("take an attribute, transformed", () => {
    const climate = entity("climate.a", "heat", { temperature: 20 });
    const limit = { entity: "climate.a", attribute: "temperature", color: "red" };
    expect(read([climate], limit)).toEqual([{ value: 20, color: "red" }]);
    expect(read([climate], { ...limit, transform: "return x * 0.8;" })).toEqual([
      { value: 16, color: "red" },
    ]);
  });

  it("are left out while the entity has no number", () => {
    const limit = { entity: LIMIT, color: "red", transform: "return x + 1;" };
    expect(read([entity(LIMIT, "unavailable")], blue, limit)).toEqual([blue]);
    expect(read([], blue, limit)).toEqual([blue]);
  });

  it("prefer a value, and leave fixed ones alone", () => {
    const both = { value: 3, entity: LIMIT, color: "red" };
    expect(read([entity(LIMIT, "9")], both)).toEqual([{ value: 3, color: "red" }]);
    const config = normalizeConfig(cardOf(blue));
    expect(withLimits(config, fakeHass())).toBe(config);
    expect(limitEntities(config)).toEqual([]);
  });

  it("need a color, and an entity that has a state", () => {
    expect(() => normalizeConfig(cardOf({ entity: LIMIT }))).toThrow(/needs a color/);
    expect(() => normalizeConfig(cardOf({ color: "red" }))).toThrow(/or an entity/);
    expect(() =>
      normalizeConfig(cardOf({ entity: "opower:energy", color: "red" })),
    ).toThrow(/color_threshold/);
    expect(() =>
      normalizeConfig(cardOf({ entity: LIMIT, color: "red", transform: "return (" })),
    ).toThrow(/color_threshold of sensor.a/);
  });
});

describe("a range from entities", () => {
  const gauge = (range: Json) => ({
    type: "custom:echarts-card",
    chart_type: "gauge",
    series: [{ entity: "sensor.a", ...range }],
  });
  const ends = (states: Parameters<typeof fakeHass>[0], range: Json) => {
    const series = withLimits(normalizeConfig(gauge(range)), fakeHass(states))
      .series[0];
    return [series?.min, series?.max];
  };

  it("takes a state, or an attribute, transformed", () => {
    const states = [entity(LIMIT, "10"), entity("climate.a", "heat", { low: 5 })];
    expect(ends(states, { max: LIMIT })).toEqual([undefined, 10]);
    expect(
      ends(states, {
        min: { entity: "climate.a", attribute: "low" },
        max: { entity: LIMIT, transform: "return x * 1.2;" },
      }),
    ).toEqual([5, 12]);
  });

  it("keeps a fixed end beside one from an entity", () => {
    expect(ends([entity(LIMIT, "10")], { min: 2, max: LIMIT })).toEqual([2, 10]);
    expect(ends([], { min: "-1.5", max: "" })).toEqual([-1.5, undefined]);
  });

  it("falls back to the default while the entity has no number", () => {
    expect(ends([entity(LIMIT, "unavailable")], { max: LIMIT })).toEqual([
      undefined,
      undefined,
    ]);
    expect(ends([], { min: LIMIT })).toEqual([undefined, undefined]);
  });

  it("lists the entities, so that the card follows them", () => {
    const config = normalizeConfig(
      gauge({ min: "sensor.low", max: { entity: LIMIT } }),
    );
    expect(limitEntities(config)).toEqual(["sensor.low", LIMIT]);
  });

  it.each([true, "big", "~5", "opower:energy", {}, { entity: "" }, [LIMIT]])(
    "turns down %j",
    (max) => {
      expect(() => normalizeConfig(gauge({ max }))).toThrow(
        /max of sensor.a must be a number or an entity/,
      );
    },
  );

  it("names the end whose transform is wrong", () => {
    const max = { entity: LIMIT, transform: "return (" };
    expect(() => normalizeConfig(gauge({ max }))).toThrow(/max of sensor.a/);
  });
});

describe("a card with a threshold from an entity", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.stubGlobal("IntersectionObserver", undefined);
    chart.setOption.mockClear();
  });
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const settle = async (card: EChartsCard) => {
    await vi.advanceTimersByTimeAsync(3000);
    await card.updateComplete;
  };
  const hassWith = (limit: string, at = NOW) =>
    fakeHass([entity("sensor.a", "21", {}, NOW), entity(LIMIT, limit, {}, at)], () =>
      Promise.resolve({ "sensor.a": [{ s: "21", lu: (NOW - HOUR) / 1000 }] }),
    );
  const mount = async (threshold: Json) => {
    const card = document.createElement("echarts-card");
    card.setConfig(cardOf(blue, threshold));
    card.hass = hassWith("20");
    document.body.append(card);
    await settle(card);
    return card;
  };
  const edges = () => JSON.stringify(chart.setOption.mock.lastCall?.[0]);

  it("draws again when only that entity changes", async () => {
    const card = await mount({ entity: LIMIT, color: "red" });
    expect(edges()).toContain('"gte":20');
    const color = () => card.shadowRoot?.querySelector(".state")?.outerHTML;
    const before = color();
    const { hass } = card;
    if (!hass) throw new Error("no hass");
    const limit = entity(LIMIT, "30", {}, NOW + 1000);
    card.hass = { ...hass, states: { ...hass.states, [LIMIT]: limit } };
    await settle(card);
    expect(edges()).toContain('"gte":30');
    expect(color()).not.toBe(before);
  });

  it("moves the end of a gauge with its entity", async () => {
    const card = document.createElement("echarts-card");
    const max = { entity: LIMIT, transform: "return x * 1.2;" };
    card.setConfig({
      type: "custom:echarts-card",
      chart_type: "gauge",
      series: [{ entity: "sensor.a", max }],
    });
    card.hass = hassWith("20");
    document.body.append(card);
    await settle(card);
    expect(edges()).toContain('"max":24');
    card.hass = hassWith("30", NOW + 1000);
    await settle(card);
    expect(edges()).toContain('"max":36');
  });

  it("shows what its transform throws", async () => {
    const transform = "throw new Error('no such limit');";
    const card = await mount({ entity: LIMIT, color: "red", transform });
    expect(card.shadowRoot?.querySelector(".error")?.textContent).toContain(
      "no such limit",
    );
  });
});
