import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EChartsCard } from "../src/card";
import "../src/index";
import type { Json } from "../src/options/common";
import { HOUR, NOW, entity, fakeHass } from "./fixtures";

const chart = vi.hoisted(() => ({
  setOption: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
  on: vi.fn(),
  setGroup: vi.fn(),
}));

vi.mock("../src/echarts", () => ({ createChart: () => chart }));

const temperature = (state: string, at: number) =>
  entity(
    "sensor.temperature",
    state,
    {
      unit_of_measurement: "°C",
      friendly_name: "Living room",
      state_class: "measurement",
    },
    at,
  );

const history = {
  "sensor.temperature": [
    { s: "20", lu: (NOW - 2 * HOUR) / 1000 },
    { s: "21.5", lu: (NOW - HOUR) / 1000 },
  ],
};

const settle = async (card: EChartsCard) => {
  await vi.advanceTimersByTimeAsync(500);
  await card.updateComplete;
};

const mount = async (config: Record<string, unknown>, hass = fakeHass()) => {
  const card = document.createElement("echarts-card");
  card.setConfig({ type: "custom:echarts-card", ...config });
  card.hass = hass;
  document.body.append(card);
  await settle(card);
  return card;
};

const header = (card: EChartsCard) =>
  (card.shadowRoot?.querySelector(".header")?.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();

const lastOption = () => chart.setOption.mock.lastCall?.[0] as Json | undefined;
const firstSeriesData = () =>
  ((lastOption()?.series as Json[] | undefined)?.[0]?.data ?? []) as unknown[];

describe("echarts-card", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
    });
    vi.setSystemTime(NOW);
    chart.setOption.mockClear();
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it("loads the history and draws it, with the latest value in the header", async () => {
    const callWS = vi.fn(() => Promise.resolve(history));
    const card = await mount(
      { title: "Climate", series: [{ entity: "sensor.temperature" }] },
      fakeHass([temperature("21.5", NOW - HOUR)], callWS),
    );
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "history/history_during_period",
        entity_ids: ["sensor.temperature"],
      }),
    );
    expect(firstSeriesData()).toEqual([
      [NOW - 2 * HOUR, 20],
      [NOW - HOUR, 21.5],
      [NOW, 21.5],
    ]);
    const text = header(card);
    expect(text).toContain("Climate");
    expect(text).toContain("21.5 °C");
    expect(text).toContain("▲ 1.5 °C");
    expect(text).toContain("Living room");
  });

  it("adds new states as they come, without loading the history again", async () => {
    const callWS = vi.fn(() => Promise.resolve(history));
    const card = await mount(
      { series: [{ entity: "sensor.temperature" }] },
      fakeHass([temperature("21.5", NOW - HOUR)], callWS),
    );
    vi.setSystemTime(NOW + 60_000);
    card.hass = fakeHass([temperature("23", NOW + 60_000)], callWS);
    await settle(card);
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(firstSeriesData().at(-1)).toEqual([NOW + 60_000, 23]);
    expect(header(card)).toContain("23 °C");
  });

  it("keeps the whole window of a sensor that reports every few seconds", async () => {
    const count = 30_000;
    const step = (23 * HOUR) / count;
    const states = Array.from({ length: count }, (_, index) => ({
      s: index === 0 ? "10" : "20",
      lu: (NOW - 23 * HOUR + index * step) / 1000,
    }));
    const callWS = vi.fn(() => Promise.resolve({ "sensor.temperature": states }));
    const card = await mount(
      { series: [{ entity: "sensor.temperature" }] },
      fakeHass([temperature("20", NOW - step)], callWS),
    );
    for (let minute = 1; minute <= 3; minute += 1) {
      vi.setSystemTime(NOW + minute * 2_000);
      card.hass = fakeHass([temperature("21", NOW + minute * 2_000)], callWS);
      await settle(card);
    }
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(firstSeriesData()[0]).toEqual([NOW - 23 * HOUR, 10]);
    expect(firstSeriesData().at(-1)).toEqual([NOW + 6_000, 21]);
  });

  it("colors the value in the header by its threshold", async () => {
    const card = await mount(
      {
        series: [
          {
            entity: "sensor.temperature",
            color_threshold: [
              { value: 0, color: "#0000ff" },
              { value: 21, color: "#ff0000" },
            ],
          },
        ],
      },
      fakeHass([temperature("21.5", NOW)], () => Promise.resolve(history)),
    );
    const state = card.shadowRoot?.querySelector<HTMLElement>(".state");
    expect(state?.style.getPropertyValue("--state-color")).toBe("#ff0000");
  });

  it("joins the group of charts that share a cursor and zoom", async () => {
    const card = await mount(
      { group: "climate", series: [{ entity: "sensor.temperature" }] },
      fakeHass([temperature("21.5", NOW)], () => Promise.resolve(history)),
    );
    expect(chart.setGroup).toHaveBeenLastCalledWith("climate");
    card.setConfig({
      type: "custom:echarts-card",
      series: [{ entity: "sensor.temperature" }],
    });
    expect(chart.setGroup).toHaveBeenLastCalledWith(undefined);
  });

  it("names a comparison by how long ago it was, in the series' color", async () => {
    await mount(
      { series: [{ entity: "sensor.temperature", compare: "1d" }] },
      fakeHass([temperature("21.5", NOW)], () => Promise.resolve(history)),
    );
    const [today, yesterday] = (lastOption()?.series ?? []) as Json[];
    expect(today?.name).toBe("Living room");
    expect(yesterday?.name).toBe("Living room (yesterday)");
    expect((yesterday?.itemStyle as Json).color).toBe((today?.itemStyle as Json).color);
  });

  it("opens more info from the header", async () => {
    const card = await mount(
      { series: [{ entity: "sensor.temperature" }] },
      fakeHass([temperature("21.5", NOW)], () => Promise.resolve(history)),
    );
    const opened = vi.fn();
    card.addEventListener("hass-more-info", (event) => {
      opened((event as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    card.shadowRoot?.querySelector<HTMLElement>(".state")?.click();
    expect(opened).toHaveBeenCalledWith("sensor.temperature");
  });

  it("shows a gauge from the current state without loading history", async () => {
    const callWS = vi.fn(() => Promise.resolve({}));
    await mount(
      { chart_type: "gauge", series: [{ entity: "sensor.temperature", max: 40 }] },
      fakeHass([temperature("21.5", NOW)], callWS),
    );
    expect(callWS).not.toHaveBeenCalled();
    const series = (lastOption()?.series as Json[] | undefined)?.[0];
    expect(series).toMatchObject({ type: "gauge", max: 40, data: [{ value: 21.5 }] });
  });

  it("shows why loading failed", async () => {
    const card = await mount(
      { series: [{ entity: "sensor.temperature" }] },
      fakeHass([], () => Promise.reject(new Error("Unauthorized"))),
    );
    expect(card.shadowRoot?.querySelector(".error")?.textContent).toContain(
      "Unauthorized",
    );
  });

  it("waits for series that another card fills in, as auto-entities does", async () => {
    const callWS = vi.fn(() => Promise.resolve(history));
    const hass = fakeHass([temperature("21.5", NOW - HOUR)], callWS);
    const card = await mount({ series: [] }, hass);
    expect(card.shadowRoot?.querySelector(".overlay")?.textContent).toContain(
      "No data",
    );
    card.setConfig({
      type: "custom:echarts-card",
      series: [{ entity: "sensor.temperature" }],
    });
    await settle(card);
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(firstSeriesData()[0]).toEqual([NOW - 2 * HOUR, 20]);
    expect(header(card)).toContain("21.5 °C");
  });

  it("rejects an invalid configuration", () => {
    const card = document.createElement("echarts-card");
    expect(() => {
      card.setConfig({ type: "custom:echarts-card" });
    }).toThrow(/series/);
  });

  it("suggests a numeric sensor for a new card", () => {
    const hass = fakeHass([entity("light.a", "on"), temperature("21.5", NOW)]);
    expect(EChartsCard.getStubConfig(hass)).toEqual({
      graph_span: "24h",
      series: [{ entity: "sensor.temperature", type: "area" }],
    });
  });

  it("registers itself for the card picker", () => {
    expect(window.customCards).toContainEqual(
      expect.objectContaining({ type: "echarts-card", name: "ECharts Card" }),
    );
  });
});
