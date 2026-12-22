import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EChartsCard } from "../src/card";
import "../src/index";
import type { Json } from "../src/options/common";
import type { HomeAssistant } from "../src/ha";
import { DAY, HOUR, NOW, entity, fakeHass } from "./fixtures";

const chart = vi.hoisted(() => ({
  setOption: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
  on: vi.fn(),
  onMove: vi.fn(),
  setGroup: vi.fn(),
  select: vi.fn(),
  onSelect: vi.fn(),
}));

vi.mock("../src/echarts", () => ({ createChart: () => chart }));

const temperature = (state: string, at: number) =>
  entity(
    "sensor.temperature",
    state,
    {
      unit_of_measurement: "°C",
      friendly_name: "Living room",
    },
    at,
  );

const GATHERED = 10;

const history = {
  "sensor.temperature": [
    { s: "20", lu: (NOW - 2 * HOUR) / 1000 },
    { s: "21.5", lu: (NOW - HOUR) / 1000 },
  ],
};

type CallWS = (message: Record<string, unknown>) => Promise<unknown>;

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

const press = (element: Element | null | undefined) => {
  element?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  element?.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
};

const lastOption = () => chart.setOption.mock.lastCall?.[0] as Json | undefined;
const firstSeriesData = () =>
  ((lastOption()?.series as Json[] | undefined)?.[0]?.data ?? []) as unknown[];

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", undefined);
});

describe("a card out of view", () => {
  let look: (seen: boolean) => void = () => undefined;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
    });
    vi.setSystemTime(NOW);
    chart.setOption.mockClear();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
          look = (isIntersecting) => {
            report([{ isIntersecting }]);
          };
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  const draws = async (config: Record<string, unknown> = {}) => {
    const card = await mount({ ...config, series: [{ entity: "sensor.temperature" }] });
    look(true);
    await card.updateComplete;
    const first = chart.setOption.mock.calls.length;
    look(false);
    await vi.advanceTimersByTimeAsync(120_000);
    await card.updateComplete;
    const away = chart.setOption.mock.calls.length;
    look(true);
    await card.updateComplete;
    return [first, away, chart.setOption.mock.calls.length] as const;
  };

  it("is drawn once, then waits until it is seen again", async () => {
    const [first, away, back] = await draws();
    expect(first).toBeGreaterThan(0);
    expect(away).toBe(first);
    expect(back).toBe(first + 1);
  });

  it("loads its data, but is not drawn before it comes near the view", async () => {
    const callWS = vi.fn(() => Promise.resolve({}));
    const card = await mount(
      { series: [{ entity: "sensor.temperature" }] },
      fakeHass([temperature("21.5", NOW)], callWS),
    );
    look(false);
    await vi.advanceTimersByTimeAsync(1000);
    await card.updateComplete;
    expect(callWS).toHaveBeenCalled();
    expect(chart.setOption).not.toHaveBeenCalled();
    look(true);
    await card.updateComplete;
    expect(chart.setOption).toHaveBeenCalledOnce();
  });

  it("keeps up in a group, whose cards share the pointer", async () => {
    const [first, away] = await draws({ group: "home" });
    expect(away).toBeGreaterThan(first);
  });
});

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

  it("tells the change from the same moment of an earlier period", async () => {
    const callWS = (message: Record<string, unknown>) => {
      const from = Date.parse(message.start_time as string);
      const value = from < NOW - DAY - HOUR ? "50" : "60";
      return Promise.resolve({ "sensor.temperature": [{ s: value, lu: from / 1000 }] });
    };
    const power = entity("sensor.temperature", "60", { unit_of_measurement: "W" });
    const change = async (rest: Record<string, unknown>) => {
      const card = await mount(
        { series: [{ entity: "sensor.temperature", compare: "1d" }], ...rest },
        fakeHass([power], callWS),
      );
      return card.shadowRoot?.querySelector(".trend")?.textContent.trim();
    };
    expect(await change({})).toBe("▲ 20% · yesterday");
    expect(await change({ header: { show_trend: "window" } })).toBe("0 W");
  });

  it("writes the statistics of the window under the state", async () => {
    const card = await mount(
      {
        series: [
          { entity: "sensor.temperature", show: { header_stats: ["min", "max"] } },
        ],
      },
      fakeHass([temperature("21.5", NOW - HOUR)], () => Promise.resolve(history)),
    );
    const text = card.shadowRoot?.querySelector(".stats")?.textContent;
    expect(text?.replace(/\s+/g, " ").trim()).toBe("min 20 °C max 21.5 °C");
  });

  it("isolates a tapped series, and dims the hidden ones", async () => {
    chart.select.mockClear();
    const card = await mount(
      {
        tap_action: { action: "isolate-series" },
        series: [
          { entity: "sensor.temperature", name: "A" },
          { entity: "sensor.temperature", name: "B" },
        ],
      },
      fakeHass([temperature("21.5", NOW - HOUR)], () => Promise.resolve(history)),
    );
    const states = () => [...(card.shadowRoot?.querySelectorAll(".state") ?? [])];
    press(states()[1]);
    expect(chart.select).toHaveBeenLastCalledWith({ A: false, B: true });
    const report = chart.onSelect.mock.lastCall?.[0] as (shown: object) => void;
    report({ A: false, B: true });
    await card.updateComplete;
    expect(states().map((state) => state.classList.contains("off"))).toEqual([
      true,
      false,
    ]);
    press(states()[1]);
    expect(chart.select).toHaveBeenLastCalledWith({ A: true, B: true });
  });

  it("goes without a background when asked to", async () => {
    const series = [{ entity: "sensor.temperature" }];
    const card = await mount({ series });
    expect(card.shadowRoot?.querySelector("ha-card")?.className).toBe("");
    card.setConfig({
      type: "custom:echarts-card",
      series,
      show: { background: false },
    });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("ha-card")?.className).toBe("bare");
  });

  it("asks for the history of all its series at once", async () => {
    const callWS = vi.fn(() => Promise.resolve(history));
    await mount(
      {
        series: [
          { entity: "sensor.temperature" },
          { entity: "sensor.humidity" },
          { entity: "sensor.temperature", attribute: "target" },
        ],
      },
      fakeHass([temperature("21.5", NOW - HOUR)], callWS),
    );
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        entity_ids: ["sensor.temperature", "sensor.humidity"],
        no_attributes: true,
      }),
    );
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
      [NOW + GATHERED, 21.5],
    ]);
    const text = header(card);
    expect(text).toContain("Climate");
    expect(text).toContain("21.5 °C");
    expect(text).toContain("▲ 1.5 °C");
    expect(text).toContain("Living room");
  });

  it.each([
    ["21.5", 1, "0.0 °C"],
    ["21.46", 1, "0.0 °C"],
    ["21.54", 1, "0.0 °C"],
    ["21.56", 1, "▼ 0.1 °C"],
    ["21.44", 1, "▲ 0.1 °C"],
    ["21.46", 2, "▲ 0.04 °C"],
  ])(
    "shows a change from %s with %d decimals as %s",
    async (first, float_precision, shown) => {
      const start = { s: first, lu: (NOW - 2 * HOUR) / 1000 };
      const loaded = {
        "sensor.temperature": [start, history["sensor.temperature"][1]],
      };
      const card = await mount(
        { series: [{ entity: "sensor.temperature", float_precision }] },
        fakeHass([temperature("21.5", NOW - HOUR)], () => Promise.resolve(loaded)),
      );
      expect(header(card)).toContain("21.5");
      const trend = card.shadowRoot?.querySelector(".trend")?.textContent;
      expect(trend?.replace(/\s+/g, " ").trim()).toBe(shown);
    },
  );

  it("shows no change for a single value, which has nothing to compare with", async () => {
    const trends = async (config: Record<string, unknown>) => {
      const card = await mount(
        { header: { show_states: true }, ...config },
        fakeHass([temperature("21.5", NOW - HOUR)], () => Promise.resolve(history)),
      );
      expect(header(card)).toContain("21.5");
      return card.shadowRoot?.querySelectorAll(".trend").length;
    };
    const series = [{ entity: "sensor.temperature", show: { in_header: true } }];
    const days = { func: "last", duration: "30d" };
    expect(await trends({ chart_type: "gauge", series })).toBe(0);
    expect(
      await trends({ series: [{ ...series[0], type: "column", group_by: days }] }),
    ).toBe(0);
    expect(await trends({ series })).toBe(1);
  });

  it("starts with statistics where the history does not reach, and asks once", async () => {
    const callWS = vi.fn<CallWS>((message) =>
      Promise.resolve(
        message.type === "recorder/statistics_during_period"
          ? {
              "sensor.temperature": [20, 10].map((ago) => ({
                start: NOW - ago * HOUR,
                end: NOW - (ago - 1) * HOUR,
                mean: ago,
              })),
            }
          : history,
      ),
    );
    const measured = (state: string, at: number) => {
      const { attributes, ...rest } = temperature(state, at);
      return { ...rest, attributes: { ...attributes, state_class: "measurement" } };
    };
    const card = await mount(
      { series: [{ entity: "sensor.temperature" }] },
      fakeHass([measured("21.5", NOW - HOUR)], callWS),
    );
    expect(callWS).toHaveBeenCalledTimes(2);
    vi.setSystemTime(NOW + 60_000);
    card.hass = fakeHass([measured("23", NOW + 60_000)], callWS);
    await settle(card);
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(firstSeriesData()).toEqual([
      [NOW - 19.5 * HOUR, 20],
      [NOW - 9.5 * HOUR, 10],
      [NOW - 2 * HOUR, 20],
      [NOW - HOUR, 21.5],
      [NOW + 60_000, 23],
    ]);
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

  it("adds a state that came while the history was loading", async () => {
    const callWS = vi.fn(() => Promise.resolve(history));
    await mount(
      { series: [{ entity: "sensor.temperature" }] },
      fakeHass([temperature("25", NOW - 5_000)], callWS),
    );
    expect(firstSeriesData().slice(-3)).toEqual([
      [NOW - HOUR, 21.5],
      [NOW - 5_000, 25],
      [NOW + GATHERED, 25],
    ]);
  });

  describe("loading again", () => {
    const MINUTE = 60_000;
    const later = {
      "sensor.temperature": [
        { s: "21.5", lu: (NOW + 10 * MINUTE) / 1000 },
        { s: "22", lu: (NOW + 14 * MINUTE) / 1000 },
      ],
    };
    const request = (call: unknown[] | undefined) => call?.[0] as Json | undefined;

    it("asks only for what is new, and joins it to what it has", async () => {
      const callWS = vi.fn<CallWS>((message) =>
        Promise.resolve(message.include_start_time_state === false ? later : history),
      );
      await mount(
        { series: [{ entity: "sensor.temperature" }] },
        fakeHass([temperature("21.5", NOW - HOUR)], callWS),
      );
      await vi.advanceTimersByTimeAsync(15 * MINUTE);
      expect(callWS).toHaveBeenCalledTimes(2);
      expect(request(callWS.mock.lastCall)).toMatchObject({
        start_time: new Date(NOW - MINUTE).toISOString(),
        end_time: new Date(NOW + 15 * MINUTE).toISOString(),
        include_start_time_state: false,
      });
      expect(firstSeriesData()).toEqual([
        [NOW - 2 * HOUR, 20],
        [NOW - HOUR, 21.5],
        [NOW + 10 * MINUTE, 21.5],
        [NOW + 14 * MINUTE, 22],
        [NOW + 15 * MINUTE + GATHERED, 22],
      ]);
    });

    it("loads all of an earlier month, whose days can move", async () => {
      const callWS = vi.fn<CallWS>(() => Promise.resolve(history));
      await mount(
        { series: [{ entity: "sensor.temperature", offset: "-1month" }] },
        fakeHass([temperature("21.5", NOW - HOUR)], callWS),
      );
      await vi.advanceTimersByTimeAsync(15 * MINUTE);
      expect(callWS).toHaveBeenCalledTimes(2);
      const again = request(callWS.mock.lastCall);
      expect(again?.include_start_time_state).toBeUndefined();
      expect(again?.start_time).toBe(new Date(2026, 10, 4, 12, 15).toISOString());
    });

    it("loads the whole window again after an error", async () => {
      let fail = true;
      const callWS = vi.fn<CallWS>(() =>
        fail ? Promise.reject(new Error("Offline")) : Promise.resolve(history),
      );
      await mount(
        { series: [{ entity: "sensor.temperature" }] },
        fakeHass([temperature("21.5", NOW - HOUR)], callWS),
      );
      fail = false;
      await vi.advanceTimersByTimeAsync(MINUTE);
      expect(callWS).toHaveBeenCalledTimes(2);
      expect(request(callWS.mock.lastCall)?.include_start_time_state).toBeUndefined();
      expect(firstSeriesData()[0]).toEqual([NOW - 2 * HOUR, 20]);
    });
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

  it("draws as many columns as the screen has pixels across the card", async () => {
    const count = 30_000;
    const step = (23 * HOUR) / count;
    const states = Array.from({ length: count }, (_, index) => ({
      s: index === 12_345 ? "90" : String(20 + (index % 7)),
      lu: (NOW - 23 * HOUR + index * step) / 1000,
    }));
    vi.stubGlobal("devicePixelRatio", 2);
    const card = document.createElement("echarts-card");
    Object.defineProperty(card, "clientWidth", { value: 400 });
    card.setConfig({
      type: "custom:echarts-card",
      series: [{ entity: "sensor.temperature" }],
    });
    card.hass = fakeHass([temperature("20", NOW - step)], () =>
      Promise.resolve({ "sensor.temperature": states }),
    );
    document.body.append(card);
    await settle(card);
    vi.unstubAllGlobals();
    const data = firstSeriesData() as [number, number][];
    expect(data.length).toBeLessThanOrEqual(4 * 800 + 2);
    expect(data.some(([, value]) => value === 90)).toBe(true);
  });

  it("hands the title to Home Assistant's card, to style as on its own", async () => {
    const hass = fakeHass(
      [temperature("21.5", NOW - HOUR)],
      vi.fn(() => Promise.resolve(history)),
    );
    const series = [{ entity: "sensor.temperature" }];
    const parts = (card: EChartsCard) =>
      [...(card.shadowRoot?.querySelector("ha-card")?.children ?? [])].map((part) => [
        part.className,
        part.querySelector(".title")?.textContent,
      ]);
    const own = await mount({ title: "Climate", series }, hass);
    expect(parts(own)).toEqual([
      ["header", "Climate"],
      ["chart-wrap", undefined],
    ]);
    const standard = await mount(
      { title: "Climate", header: { standard_format: true }, series },
      hass,
    );
    expect(parts(standard)).toEqual([
      ["card-header", undefined],
      ["header below", undefined],
      ["chart-wrap", undefined],
    ]);
    const title = standard.shadowRoot?.querySelector("ha-card > .card-header");
    expect(title?.textContent).toBe("Climate");
    expect(header(standard)).toContain("21.5 °C");
    const untitled = await mount({ header: { standard_format: true }, series }, hass);
    expect(parts(untitled)[0]).toEqual(["header", undefined]);
  });

  it("lays the values of the header out as asked", async () => {
    const hass = fakeHass(
      [temperature("21.5", NOW - HOUR)],
      vi.fn(() => Promise.resolve(history)),
    );
    const series = [{ entity: "sensor.temperature" }];
    const partsOf = (element: Element | null | undefined) =>
      [...(element?.children ?? [])].map((part) => part.className);
    const layout = async (options: Record<string, unknown>) => {
      const card = await mount({ header: options, series }, hass);
      const states = card.shadowRoot?.querySelector(".states");
      return {
        header: states?.parentElement?.className,
        states: states?.className,
        state: partsOf(states?.querySelector(".state")),
        value: partsOf(states?.querySelector(".value")),
      };
    };
    expect(await layout({})).toEqual({
      header: "header",
      states: "states stacked",
      state: ["value", "name"],
      value: ["unit", "trend"],
    });
    expect(await layout({ mode: "table", size: "small" })).toEqual({
      header: "header small",
      states: "states table",
      state: ["name", "value", "trend"],
      value: ["unit"],
    });
    expect(await layout({ mode: "compact", size: "large" })).toEqual({
      header: "header large",
      states: "states compact",
      state: ["name", "value"],
      value: ["unit"],
    });
    expect(
      await layout({ title: "Climate", standard_format: true, size: "small" }),
    ).toMatchObject({ header: "header below small" });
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

  describe("with a name in parts", () => {
    const parts = [{ type: "area" }, { type: "entity" }];
    const config = { series: [{ entity: "sensor.temperature", name: parts }] };
    const home = (area?: string): HomeAssistant => ({
      ...fakeHass([temperature("21.5", NOW)], () => Promise.resolve(history)),
      formatEntityName: area
        ? (_, name) =>
            name.map(({ type }) => (type === "area" ? area : "Sensor")).join(" ")
        : undefined,
    });

    it("has Home Assistant put it together", async () => {
      const card = await mount(config, home("Kitchen"));
      expect(header(card)).toContain("Kitchen Sensor");
      expect((lastOption()?.series as Json[])[0]?.name).toBe("Kitchen Sensor");
    });

    it("follows when the entity moves to another area", async () => {
      const hass = home("Kitchen");
      const card = await mount(config, hass);
      card.hass = { ...hass, formatEntityName: home("Attic").formatEntityName };
      await settle(card);
      expect(header(card)).toContain("Attic Sensor");
    });

    it("falls back to the friendly name on an older Home Assistant", async () => {
      const card = await mount(config, home());
      expect(header(card)).toContain("Living room");
    });

    it("does not redraw a chart whose names are plain", async () => {
      const hass = home("Kitchen");
      const card = await mount({ series: [{ entity: "sensor.temperature" }] }, hass);
      chart.setOption.mockClear();
      card.hass = { ...hass, formatEntityName: home("Attic").formatEntityName };
      await settle(card);
      expect(chart.setOption).not.toHaveBeenCalled();
    });
  });

  describe("on an Energy dashboard", () => {
    const collection = () => {
      const listeners: ((data: { start: Date; end?: Date }) => void)[] = [];
      let period = { start: new Date(NOW - 7 * DAY), end: new Date(NOW - 1) };
      return {
        subscribe: vi.fn((listener: (data: { start: Date; end?: Date }) => void) => {
          listeners.push(listener);
          listener(period);
          return vi.fn();
        }),
        select(start: number, end: number) {
          period = { start: new Date(start), end: new Date(end - 1) };
          for (const listener of listeners) listener(period);
        },
      };
    };
    const withEnergy = (callWS: CallWS, connection: Record<string, unknown>) =>
      ({
        ...fakeHass([temperature("21.5", NOW)], callWS),
        connection,
      }) as HomeAssistant;
    const windowOf = (call: unknown[] | undefined) => {
      const message = call?.[0] as Record<string, unknown> | undefined;
      return [message?.start_time, message?.end_time, message?.period];
    };

    it("shows the period picked there, with statistics to suit its length", async () => {
      const energy = collection();
      const callWS = vi.fn<CallWS>(() => Promise.resolve({}));
      const card = await mount(
        {
          energy_date_selection: true,
          series: [{ entity: "sensor.temperature", statistics: true }],
        },
        withEnergy(callWS, { _energy: energy }),
      );
      expect(callWS).toHaveBeenCalledTimes(1);
      expect(windowOf(callWS.mock.lastCall)).toEqual([
        new Date(NOW - 7 * DAY).toISOString(),
        new Date(NOW - 1).toISOString(),
        "day",
      ]);
      energy.select(NOW - DAY, NOW);
      await settle(card);
      expect(callWS).toHaveBeenCalledTimes(2);
      expect(windowOf(callWS.mock.lastCall)).toEqual([
        new Date(NOW - DAY).toISOString(),
        new Date(NOW - 1).toISOString(),
        "hour",
      ]);
    });

    it("loads all of today's history after the day before", async () => {
      const energy = collection();
      const midnight = new Date(NOW).setHours(0, 0, 0, 0);
      energy.select(midnight - DAY, midnight);
      const callWS = vi.fn<CallWS>(() => Promise.resolve(history));
      const card = await mount(
        { energy_date_selection: true, series: [{ entity: "sensor.temperature" }] },
        withEnergy(callWS, { _energy: energy }),
      );
      energy.select(midnight, midnight + DAY);
      await settle(card);
      const [start] = windowOf(callWS.mock.lastCall);
      expect(Date.parse(String(start))).toBeLessThanOrEqual(midnight);
    });

    it("finds a collection of its own key, or keeps to its own window", async () => {
      const energy = collection();
      const callWS = vi.fn<CallWS>(() => Promise.resolve(history));
      await mount(
        {
          energy_date_selection: true,
          collection_key: "energy_custom",
          series: [{ entity: "sensor.temperature" }],
        },
        withEnergy(callWS, { _energy_custom: energy }),
      );
      expect(energy.subscribe).toHaveBeenCalledTimes(1);
      document.body.replaceChildren();

      const alone = vi.fn<CallWS>(() => Promise.resolve(history));
      await mount(
        { energy_date_selection: true, series: [{ entity: "sensor.temperature" }] },
        withEnergy(alone, {}),
      );
      expect(alone).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(10_000);
      const [start, end] = windowOf(alone.mock.lastCall);
      expect(Date.parse(String(end)) - Date.parse(String(start))).toBe(DAY);
    });

    it("follows the dashboard's own date picker without a key", async () => {
      const energy = collection();
      const callWS = vi.fn<CallWS>(() => Promise.resolve({}));
      const card = await mount(
        {
          energy_date_selection: true,
          series: [{ entity: "sensor.temperature", statistics: true }],
        },
        {
          ...withEnergy(callWS, { _energy_lovelace: energy }),
          panelUrl: "lovelace",
        },
      );
      energy.select(NOW - 2 * DAY, NOW - DAY);
      await settle(card);
      expect(windowOf(callWS.mock.lastCall)).toEqual([
        new Date(NOW - 2 * DAY).toISOString(),
        new Date(NOW - DAY - 1).toISOString(),
        "hour",
      ]);
    });

    it("leaves another dashboard's date picker for its own", async () => {
      const own = collection();
      const other = collection();
      other.select(NOW - 3 * DAY, NOW - 2 * DAY);
      const callWS = vi.fn<CallWS>(() => Promise.resolve({}));
      const hass = withEnergy(callWS, {
        _energy_lovelace: own,
        _energy_other: other,
      });
      const card = await mount(
        {
          energy_date_selection: true,
          series: [{ entity: "sensor.temperature", statistics: true }],
        },
        { ...hass, panelUrl: "other" },
      );
      expect(windowOf(callWS.mock.lastCall)[2]).toBe("hour");
      card.hass = { ...hass, panelUrl: "lovelace" };
      await settle(card);
      expect(windowOf(callWS.mock.lastCall)).toEqual([
        new Date(NOW - 7 * DAY).toISOString(),
        new Date(NOW - 1).toISOString(),
        "day",
      ]);
      expect(other.subscribe.mock.results[0]?.value).toHaveBeenCalledTimes(1);
    });

    it("keeps to its own window on a dashboard without a date picker", async () => {
      const other = collection();
      const callWS = vi.fn<CallWS>(() => Promise.resolve({}));
      const hass = withEnergy(callWS, { _energy_other: other });
      const card = await mount(
        {
          energy_date_selection: true,
          series: [{ entity: "sensor.temperature", statistics: true }],
        },
        { ...hass, panelUrl: "other" },
      );
      card.hass = { ...hass, panelUrl: "lovelace" };
      await settle(card);
      await vi.advanceTimersByTimeAsync(10_000);
      const [start, end] = windowOf(callWS.mock.lastCall);
      expect(Date.parse(String(end)) - Date.parse(String(start))).toBe(DAY - 1);
    });
  });

  describe("with a range_selector", () => {
    const MIDNIGHT = new Date(NOW).setHours(0, 0, 0, 0);
    const windowOf = (call: unknown[] | undefined) => {
      const { start_time: start, end_time: end } = (call?.[0] ?? {}) as Json;
      return [Date.parse(String(start)), Date.parse(String(end))];
    };
    const recorded = (message: Record<string, unknown>) => {
      const from = Date.parse(message.start_time as string);
      const to = Math.min(Date.parse(message.end_time as string), Date.now());
      const states = [];
      for (let at = Math.floor(from / HOUR) * HOUR; at <= to; at += HOUR) {
        states.push({ s: String(Math.round((at - MIDNIGHT) / HOUR)), lu: at / 1000 });
      }
      return Promise.resolve({ "sensor.temperature": states });
    };
    const bar = (card: EChartsCard) => card.shadowRoot?.querySelector(".range");
    const buttons = (card: EChartsCard) => [
      ...(card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".preset") ?? []),
    ];
    const pressed = (card: EChartsCard) =>
      buttons(card)
        .filter((button) => button.getAttribute("aria-pressed") === "true")
        .map((button) => button.textContent.trim());
    const period = (card: EChartsCard) =>
      card.shadowRoot?.querySelector(".period")?.textContent.trim();
    const arrows = (card: EChartsCard) => [
      ...(card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".arrow") ?? []),
    ];
    const click = async (card: EChartsCard, button: HTMLElement | undefined | null) => {
      button?.click();
      await settle(card);
    };
    const open = async (
      range: Record<string, unknown>,
      rest: Record<string, unknown> = {},
      callWS: CallWS = recorded,
    ) => {
      const ws = vi.fn<CallWS>(callWS);
      const card = await mount(
        {
          range_selector: { navigation: true, ...range },
          series: [{ entity: "sensor.temperature" }],
          ...rest,
        },
        fakeHass([temperature("12", NOW)], ws),
      );
      return { card, ws };
    };
    const hours = () => [
      ...new Set((firstSeriesData() as [number, number][]).map(([, value]) => value)),
    ];

    it("opens on its default and switches to another period", async () => {
      const { card, ws } = await open({
        presets: ["today", "last_6h"],
        default: "last_6h",
      });
      expect(pressed(card)).toEqual(["6h"]);
      expect(period(card)).toBe("Last 6 hours");
      expect(windowOf(ws.mock.lastCall)[0]).toBe(NOW - 6 * HOUR);
      await click(card, buttons(card)[0]);
      expect(pressed(card)).toEqual(["Today"]);
      expect(period(card)).toBe("Today");
      expect(windowOf(ws.mock.lastCall)[0]).toBe(MIDNIGHT);
      expect(hours()[0]).toBe(0);
      expect(ws).toHaveBeenCalledTimes(2);
    });

    const picker = (card: EChartsCard) =>
      card.shadowRoot?.querySelector<HTMLFormElement>(".pick");
    const pick = async (card: EChartsCard, from: string, to: string) => {
      const inputs = [...(picker(card)?.querySelectorAll("input") ?? [])];
      for (const [index, day] of [from, to].entries()) {
        const input = inputs[index];
        if (input) input.value = day;
      }
      picker(card)?.dispatchEvent(new Event("submit", { cancelable: true }));
      await settle(card);
    };
    const day = (month: number, date: number) =>
      new Date(2026, month - 1, date).getTime();

    it("shows the days picked in the calendar", async () => {
      const { card, ws } = await open({ presets: ["today", "calendar"] });
      expect(picker(card)).toBeNull();
      await click(card, buttons(card)[1]);
      expect(picker(card)).not.toBeNull();
      expect(pressed(card)).toEqual(["Today"]);
      await pick(card, "2026-11-12", "2026-11-10");
      expect(picker(card)).toBeNull();
      expect(pressed(card)).toEqual(["Custom"]);
      expect(windowOf(ws.mock.lastCall)).toEqual([day(11, 10), day(11, 13)]);
      await click(card, arrows(card)[1]);
      expect(period(card)).toMatch(/13.*15/);
      await click(card, buttons(card)[0]);
      expect(pressed(card)).toEqual(["Today"]);
      expect(windowOf(ws.mock.lastCall)[0]).toBe(MIDNIGHT);
    });

    it("steps by whole months when those were picked, but not past now", async () => {
      const { card, ws } = await open({ presets: ["calendar", "today"] });
      await click(card, buttons(card)[0]);
      await pick(card, "2026-11-01", "2026-11-30");
      expect(period(card)).toBe("November 2026");
      await click(card, arrows(card)[0]);
      expect(windowOf(ws.mock.lastCall)).toEqual([day(10, 1), day(11, 1)]);
      await click(card, arrows(card)[1]);
      await click(card, arrows(card)[1]);
      expect(period(card)).toBe("December 2026");
      expect(arrows(card)[1]?.disabled).toBe(true);
      const calls = ws.mock.calls.length;
      await click(card, card.shadowRoot?.querySelector<HTMLElement>(".period"));
      await pick(card, "", "2026-11-30");
      expect(ws).toHaveBeenCalledTimes(calls);
    });

    describe("in a group", () => {
      const spanOf = (card: EChartsCard) => {
        const { start, end } = (
          card as unknown as { span: { start: number; end: number } }
        ).span;
        return [start, end];
      };
      const follower = (config: Record<string, unknown> = {}) =>
        mount(
          { group: "energy", series: [{ entity: "sensor.temperature" }], ...config },
          fakeHass([temperature("12", NOW)], recorded),
        );
      const barOf = (range: Record<string, unknown> = {}) =>
        mount({
          group: "energy",
          range_selector: {
            presets: ["today", "yesterday"],
            navigation: true,
            ...range,
          },
        });

      it("a card without series turns the others", async () => {
        const early = await follower();
        const lead = await barOf();
        await settle(early);
        const late = await follower();
        const own = await follower({ range_selector: { presets: ["last_6h"] } });
        expect(lead.shadowRoot?.querySelector(".chart")).toBeNull();
        expect(lead.getCardSize()).toBe(1);
        expect(spanOf(early)).toEqual([MIDNIGHT, MIDNIGHT + DAY]);
        expect(spanOf(late)).toEqual([MIDNIGHT, MIDNIGHT + DAY]);
        await click(lead, buttons(lead)[1]);
        await settle(early);
        expect(spanOf(early)).toEqual([MIDNIGHT - DAY, MIDNIGHT]);
        await click(lead, arrows(lead)[0]);
        await settle(late);
        expect(spanOf(late)).toEqual([MIDNIGHT - 2 * DAY, MIDNIGHT - DAY]);
        const [from = 0, to = 0] = spanOf(own);
        expect(to - from).toBe(6 * HOUR);
      });

      it("shared selectors turn each other", async () => {
        const range_selector = { presets: ["today", "yesterday"], shared: true };
        const one = await follower({ range_selector });
        const two = await follower({ range_selector });
        await click(two, buttons(two)[1]);
        await settle(one);
        expect(pressed(one)).toEqual(["Yesterday"]);
        expect(spanOf(one)).toEqual([MIDNIGHT - DAY, MIDNIGHT]);
        await click(one, buttons(one)[0]);
        await settle(two);
        expect(pressed(two)).toEqual(["Today"]);
        expect(spanOf(two)).toEqual([MIDNIGHT, MIDNIGHT + DAY]);
      });

      it("needs the group", () => {
        const card = document.createElement("echarts-card");
        const type = "custom:echarts-card";
        const range_selector = { presets: ["today"], shared: true };
        expect(() => {
          card.setConfig({ type, series: [{ entity: "sensor.a" }], range_selector });
        }).toThrow("needs a group");
        expect(() => {
          card.setConfig({ type, range_selector: { presets: ["today"] } });
        }).toThrow("under series");
      });
    });

    it("loads the whole day again on the way back from the day before", async () => {
      const { card } = await open({ presets: ["today"] });
      const today = hours();
      expect(today).toHaveLength(13);
      await click(card, arrows(card)[0]);
      expect(period(card)).toBe("Yesterday");
      expect(hours()[0]).toBe(-24);
      expect(Math.max(...hours())).toBe(0);
      await click(card, arrows(card)[1]);
      expect(period(card)).toBe("Today");
      expect(hours()).toEqual(today);
    });

    it("goes no further than it may, and back to now from its text or button", async () => {
      const { card } = await open({ presets: ["today"], navigation: { max: 1 } });
      const [back, forth] = arrows(card);
      expect(forth?.disabled).toBe(false);
      await click(card, forth);
      expect(period(card)).toBe("Tomorrow");
      expect(forth?.disabled).toBe(true);
      await click(card, card.shadowRoot?.querySelector<HTMLElement>(".period"));
      expect(period(card)).toBe("Today");
      await click(card, back);
      await click(card, back);
      expect(period(card)).toBe("Thu, Dec 3");
      await click(card, buttons(card)[0]);
      expect(period(card)).toBe("Today");
    });

    it("leaves a period that has ended as it is", async () => {
      const { card, ws } = await open({ presets: ["last_6h"] });
      await click(card, arrows(card)[0]);
      const calls = ws.mock.calls.length;
      const drawn = hours();
      const text = period(card);
      vi.setSystemTime(NOW + HOUR + 60_000);
      card.hass = fakeHass([temperature("99", NOW + HOUR + 60_000)], ws);
      await vi.advanceTimersByTimeAsync(20 * 60_000);
      await settle(card);
      expect(ws).toHaveBeenCalledTimes(calls);
      expect(hours()).toEqual(drawn);
      expect(period(card)).toBe(text);
      await click(card, buttons(card)[0]);
      expect(hours().at(-1)).toBe(99);
    });

    it("keeps the chart until the new period has loaded", async () => {
      let answer: (value: unknown) => void = () => undefined;
      let slow = false;
      const { card } = await open({ presets: ["today", "last_6h"] }, {}, (message) =>
        slow
          ? new Promise((resolve) => {
              answer = resolve;
            })
          : recorded(message),
      );
      const before = chart.setOption.mock.calls.length;
      slow = true;
      await click(card, buttons(card)[1]);
      const box = () => card.shadowRoot?.querySelector(".chart")?.className;
      expect(box()).toContain("turning");
      expect(card.shadowRoot?.querySelector(".overlay")).toBeNull();
      expect(chart.setOption).toHaveBeenCalledTimes(before);
      answer(history);
      await settle(card);
      expect(box()).not.toContain("turning");
      expect(chart.setOption).toHaveBeenCalledTimes(before + 1);
      expect(chart.setOption.mock.lastCall?.[1]).toEqual({
        notMerge: true,
        keepHidden: true,
      });
    });

    it("shows the last period asked for when they are clicked in a hurry", async () => {
      const { card } = await open({ presets: ["today", "last_6h", "last_7d"] });
      buttons(card)[2]?.click();
      buttons(card)[1]?.click();
      await settle(card);
      expect(pressed(card)).toEqual(["6h"]);
      expect(hours()).toEqual([6, 7, 8, 9, 10, 11, 12]);
    });

    it("says why a period did not load, and recovers with the next", async () => {
      let fail = false;
      const { card } = await open({ presets: ["today", "last_6h"] }, {}, (message) =>
        fail ? Promise.reject(new Error("Too slow")) : recorded(message),
      );
      fail = true;
      await click(card, buttons(card)[1]);
      expect(card.shadowRoot?.querySelector(".error")?.textContent).toBe("Too slow");
      fail = false;
      await click(card, buttons(card)[0]);
      expect(card.shadowRoot?.querySelector(".error")).toBeNull();
      expect(hours()).toHaveLength(13);
    });

    it("applies a preset's own options, and takes them back", async () => {
      const { card } = await open(
        {
          presets: [
            "today",
            { name: "last_6h", label: "Short", config: { title: "The last hours" } },
          ],
        },
        { title: "Climate" },
      );
      await click(card, buttons(card)[1]);
      expect(pressed(card)).toEqual(["Short"]);
      expect(header(card)).toContain("The last hours");
      await click(card, buttons(card)[0]);
      expect(header(card)).toContain("Climate");
    });

    it("shows a gauge as it was at the end of a past period", async () => {
      const { card, ws } = await open(
        { presets: ["today"] },
        { chart_type: "gauge", header: { show_states: true } },
      );
      expect(ws).not.toHaveBeenCalled();
      await click(card, arrows(card)[0]);
      expect(windowOf(ws.mock.lastCall)).toEqual([MIDNIGHT - DAY, MIDNIGHT]);
    });

    it("sits above the chart, below it or in the header", async () => {
      const place = async (range: object, rest: object = {}) => {
        const { card } = await open({ presets: ["today"], ...range }, { ...rest });
        return bar(card)?.parentElement?.className ?? "card";
      };
      expect(await place({})).toBe("");
      expect(await place({ position: "header" }, { title: "A" })).toBe("heading");
      expect(
        await place(
          { position: "header" },
          { title: "A", header: { standard_format: true } },
        ),
      ).toBe("card-header heading");
      const { card } = await open({ presets: ["today"], position: "bottom" });
      expect(bar(card)?.previousElementSibling?.className).toBe("chart-wrap");
      const { card: bare } = await open(
        { presets: ["today"], position: "header" },
        { header: { show: false } },
      );
      expect(bar(bare)?.nextElementSibling?.className).toBe("chart-wrap");
    });

    it("can be a dropdown, and have icons or no arrows", async () => {
      const { card } = await open({
        type: "dropdown",
        navigation: false,
        presets: ["today", "last_6h"],
      });
      expect(arrows(card)).toHaveLength(0);
      const select = card.shadowRoot?.querySelector("select");
      expect(select?.value).toBe("today");
      if (select) select.selectedIndex = 1;
      select?.dispatchEvent(new Event("change"));
      await settle(card);
      expect(hours()[0]).toBe(6);
      const { card: icons } = await open({
        presets: [{ name: "today", icon: "mdi:calendar-today" }],
      });
      expect(buttons(icons)[0]?.querySelector("ha-icon")).not.toBeNull();
      expect(buttons(icons)[0]?.getAttribute("aria-label")).toBe("Today");
    });

    it("takes the series that another card fills in later", async () => {
      const { card } = await open({ presets: ["today"] }, { series: [] });
      card.setConfig({
        type: "custom:echarts-card",
        range_selector: { presets: ["today"] },
        series: [{ entity: "sensor.temperature" }],
      });
      await settle(card);
      expect(hours()).toHaveLength(13);
    });
  });

  it("stops moving when the system asks for less motion", async () => {
    let reduce = false;
    let changed: (() => void) | undefined;
    const spy = vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          get matches() {
            return query.includes("reduced-motion") && reduce;
          },
          addEventListener: (_type: string, listener: () => void) => {
            if (query.includes("reduced-motion")) changed = listener;
          },
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList,
    );
    const card = await mount(
      { series: [{ entity: "sensor.temperature" }] },
      fakeHass([temperature("21.5", NOW)], () => Promise.resolve(history)),
    );
    expect(lastOption()?.animation).toBe(true);
    reduce = true;
    changed?.();
    await card.updateComplete;
    expect(lastOption()?.animation).toBe(false);
    spy.mockRestore();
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
    press(card.shadowRoot?.querySelector(".state"));
    expect(opened).toHaveBeenCalledWith("sensor.temperature");
  });

  describe("with statistics that have no entity", () => {
    const answers =
      (metadata: unknown[]): CallWS =>
      (message) =>
        Promise.resolve(
          message.type === "recorder/get_statistics_metadata"
            ? metadata
            : {
                "opower:energy": [
                  { start: NOW - 2 * HOUR, end: NOW - HOUR, change: 1.5, mean: 7 },
                  { start: NOW - HOUR, end: NOW, change: 2.5, mean: 8 },
                ],
              },
        );
    const energy = {
      statistic_id: "opower:energy",
      name: "Electricity",
      has_sum: true,
      display_unit_of_measurement: null,
      statistics_unit_of_measurement: "kWh",
    };
    const asked = (callWS: ReturnType<typeof vi.fn<CallWS>>) =>
      callWS.mock.calls.map(([message]) => message.type);

    it("takes the values, the name and the unit from the statistic", async () => {
      const callWS = vi.fn(answers([energy]));
      const card = await mount(
        { series: [{ entity: "opower:energy", type: "column" }] },
        fakeHass([], callWS),
      );
      expect(asked(callWS)).toEqual([
        "recorder/get_statistics_metadata",
        "recorder/statistics_during_period",
      ]);
      expect(callWS).toHaveBeenLastCalledWith(
        expect.objectContaining({ types: ["change"], period: "hour" }),
      );
      expect(header(card)).toContain("2.5 kWh");
      expect(header(card)).toContain("Electricity");
    });

    it("shows the mean of what does not add up, under its own name and unit", async () => {
      const callWS = vi.fn(answers([{ ...energy, has_sum: false }]));
      const card = await mount(
        { series: [{ entity: "opower:energy", name: "Mine", unit: "W" }] },
        fakeHass([], callWS),
      );
      expect(callWS).toHaveBeenLastCalledWith(
        expect.objectContaining({ types: ["mean"] }),
      );
      expect(header(card)).toContain("8 W");
      expect(header(card)).toContain("Mine");
    });

    it("asks about the statistic once", async () => {
      const callWS = vi.fn(answers([energy]));
      await mount(
        { update_interval: "1min", series: [{ entity: "opower:energy" }] },
        fakeHass([], callWS),
      );
      await vi.advanceTimersByTimeAsync(180_000);
      const types = asked(callWS);
      expect(types.length).toBeGreaterThan(2);
      expect(
        types.filter((type) => type?.toString().includes("metadata")),
      ).toHaveLength(1);
    });

    it("says so when there is no such statistic", async () => {
      const card = await mount(
        { series: [{ entity: "opower:energy" }] },
        fakeHass([], answers([])),
      );
      expect(card.shadowRoot?.querySelector(".error")?.textContent).toContain(
        "Home Assistant has no statistic opower:energy",
      );
    });

    it("adds up in a donut", async () => {
      await mount(
        {
          chart_type: "donut",
          series: [{ entity: "opower:energy", aggregate: "sum" }],
        },
        fakeHass([], answers([energy])),
      );
      expect(firstSeriesData()).toMatchObject([{ name: "Electricity", value: 4 }]);
    });

    it("has no more info to open", async () => {
      const card = await mount(
        { series: [{ entity: "opower:energy" }] },
        fakeHass([], answers([energy])),
      );
      const opened = vi.fn();
      card.addEventListener("hass-more-info", opened);
      press(card.shadowRoot?.querySelector(".state"));
      expect(opened).not.toHaveBeenCalled();
    });
  });

  describe("actions", () => {
    const actionsOf = (card: EChartsCard) => {
      const fired = vi.fn();
      card.addEventListener("hass-action", (event) => {
        const { config, action } = (
          event as CustomEvent<{ config: Json; action: string }>
        ).detail;
        fired(action, config);
      });
      return fired;
    };
    const mountWith = (config: Record<string, unknown>) =>
      mount(
        { series: [{ entity: "sensor.temperature" }], ...config },
        fakeHass([temperature("21.5", NOW)], () => Promise.resolve(history)),
      );

    it("taps, holds and double taps the values in the header", async () => {
      const card = await mountWith({
        title: "Climate",
        tap_action: { action: "navigate", navigation_path: "/energy" },
        series: [
          {
            entity: "sensor.temperature",
            hold_action: { action: "more-info" },
            double_tap_action: { action: "toggle" },
          },
        ],
      });
      const fired = actionsOf(card);
      const state = card.shadowRoot?.querySelector(".state");

      press(state);
      expect(fired).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(300);
      expect(fired).toHaveBeenLastCalledWith("tap", {
        entity: "sensor.temperature",
        tap_action: { action: "navigate", navigation_path: "/energy" },
        hold_action: { action: "more-info" },
        double_tap_action: { action: "toggle" },
      });

      press(state);
      press(state);
      expect(fired).toHaveBeenLastCalledWith("double_tap", expect.anything());

      state?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      await vi.advanceTimersByTimeAsync(600);
      state?.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
      await vi.advanceTimersByTimeAsync(300);
      expect(fired).toHaveBeenLastCalledWith("hold", expect.anything());
      expect(fired).toHaveBeenCalledTimes(3);
    });

    it("gives the title the card's actions, and the chart its series'", async () => {
      const card = await mountWith({
        title: "Climate",
        tap_action: { action: "navigate", navigation_path: "/history" },
      });
      const fired = actionsOf(card);
      press(card.shadowRoot?.querySelector(".title"));
      expect(fired).toHaveBeenLastCalledWith(
        "tap",
        expect.objectContaining({ entity: "sensor.temperature" }),
      );
      const handler = (name: string) =>
        chart.on.mock.calls.findLast(([event]) => event === name)?.[1] as (
          params: Json,
        ) => void;
      handler("mousedown")({ seriesId: "s0", at: [0, 0] });
      handler("click")({ seriesId: "s0", at: [0, 0] });
      expect(fired).toHaveBeenCalledTimes(2);
      handler("mousedown")({ seriesId: "s0-average", at: [0, 0] });
      handler("click")({ seriesId: "s0-average", at: [0, 0] });
      expect(fired).toHaveBeenCalledTimes(3);
    });

    it("keeps them on a title in Home Assistant's own format", async () => {
      const card = await mountWith({
        title: "Climate",
        header: { standard_format: true },
        tap_action: { action: "navigate", navigation_path: "/history" },
      });
      const fired = actionsOf(card);
      press(card.shadowRoot?.querySelector(".card-header"));
      expect(fired).toHaveBeenLastCalledWith(
        "tap",
        expect.objectContaining({ entity: "sensor.temperature" }),
      );
    });

    it("needs an action in each", () => {
      const card = document.createElement("echarts-card");
      expect(() => {
        card.setConfig({
          type: "custom:echarts-card",
          series: [{ entity: "sensor.a", tap_action: "toggle" }],
        });
      }).toThrow(/tap_action/);
    });
  });

  it("clears an error in drawing once the configuration is fixed", async () => {
    const callWS = vi.fn(() => Promise.resolve(history));
    const hass = fakeHass([temperature("21.5", NOW - HOUR)], callWS);
    const series = [{ entity: "sensor.temperature" }];
    const card = await mount({ series, echarts_options: { title: "EVAL:(" } }, hass);
    expect(card.shadowRoot?.querySelector(".error")?.textContent).toMatch(/\S/);
    card.setConfig({
      type: "custom:echarts-card",
      series,
      echarts_options: { title: { text: "Fixed" } },
    });
    await settle(card);
    expect(card.shadowRoot?.querySelector(".error")).toBeNull();
    expect(lastOption()?.title).toEqual({ text: "Fixed" });
    expect(callWS).toHaveBeenCalledTimes(1);
  });

  it("speaks the language the user switches to at once", async () => {
    const callWS = vi.fn(() => Promise.resolve(history));
    const hass = fakeHass([temperature("21.5", NOW - HOUR)], callWS);
    const card = await mount(
      { show: { toolbox: true }, series: [{ entity: "sensor.temperature" }] },
      hass,
    );
    const title = () =>
      (lastOption()?.toolbox as { feature: Record<string, Json> }).feature.myTable
        ?.title;
    expect(title()).toBe("Data table");
    card.hass = {
      ...hass,
      language: "pl",
      locale: { ...(hass.locale ?? { language: "pl" }), language: "pl" },
    };
    await card.updateComplete;
    expect(title()).toBe("Tabela danych");
  });

  it("draws the Energy dashboard's sources without any series", async () => {
    let change = 2;
    const callWS = vi.fn<CallWS>((message) =>
      Promise.resolve(
        message.type === "energy/get_prefs"
          ? { energy_sources: [{ type: "grid", stat_energy_from: "sensor.grid" }] }
          : { "sensor.grid": [{ start: NOW - HOUR, end: NOW, change }] },
      ),
    );
    const card = await mount({ energy_dashboard: true }, fakeHass([], callWS));
    const links = () => (lastOption()?.series as Json[])[0]?.links;
    expect(links()).toEqual([{ source: "grid", target: "home", value: 2 }]);
    expect(card.shadowRoot?.querySelector(".overlay")).toBeNull();
    change = 3;
    await vi.advanceTimersByTimeAsync(16 * 60_000);
    expect(links()).toEqual([{ source: "grid", target: "home", value: 3 }]);
  });

  it("says there is no data while nothing flows in a sankey", async () => {
    const card = await mount(
      {
        chart_type: "sankey",
        min_flow: 0.5,
        series: [{ entity: "sensor.temperature", source: "Grid" }],
      },
      fakeHass([temperature("0", NOW)]),
    );
    const overlay = () => card.shadowRoot?.querySelector(".overlay")?.textContent;
    expect(overlay()).toContain("No data");
    expect(firstSeriesData()).toEqual([]);
    card.hass = fakeHass([temperature("0.4", NOW + 1_000)]);
    await vi.advanceTimersByTimeAsync(60_000);
    await card.updateComplete;
    expect(overlay()).toContain("No data");
    card.hass = fakeHass([temperature("2", NOW + 2_000)]);
    await vi.advanceTimersByTimeAsync(60_000);
    await card.updateComplete;
    expect(overlay()).toBeUndefined();
    expect(firstSeriesData()).toHaveLength(2);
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

  it("waits with drawing while Home Assistant has it off the page", async () => {
    chart.setOption.mockClear();
    const card = document.createElement("echarts-card");
    card.setConfig({
      type: "custom:echarts-card",
      chart_type: "gauge",
      series: [{ entity: "sensor.temperature" }],
    });
    card.hass = fakeHass([temperature("21.5", NOW)]);
    document.body.append(card);
    card.remove();
    await settle(card);
    expect(chart.setOption).not.toHaveBeenCalled();
    document.body.append(card);
    await settle(card);
    expect(chart.setOption).toHaveBeenCalled();
    const host = card.shadowRoot?.querySelector<HTMLElement>(".chart");
    expect(host?.style.position).toBe("absolute");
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

  it("shows its data as a table, and as a CSV, from the toolbox", async () => {
    const callWS = vi.fn(() => Promise.resolve(history));
    const card = await mount(
      {
        title: "Climate",
        show: { toolbox: true },
        series: [{ entity: "sensor.temperature" }],
      },
      fakeHass([temperature("21.5", NOW - HOUR)], callWS),
    );
    const toolbox = lastOption()?.toolbox as { feature: Record<string, Json> };
    (toolbox.feature.myTable?.onclick as () => void)();
    await settle(card);

    const dialog = card.shadowRoot?.querySelector(".data");
    expect(dialog?.getAttribute("aria-label")).toBe("Data table");
    const text = (cell: Element) => cell.textContent.replace(/\s+/g, " ").trim();
    const heads = [...(dialog?.querySelectorAll("thead th") ?? [])].map(text);
    const rows = [...(dialog?.querySelectorAll("tbody tr") ?? [])].map((row) =>
      [...row.children].map(text),
    );
    expect(heads).toEqual(["Time", "Living room"]);
    expect(rows.map((row) => row[1])).toEqual(["21.5 °C", "20 °C"]);
    expect(card.shadowRoot?.activeElement?.classList.contains("close")).toBe(true);

    const blobs: Blob[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      if (blob instanceof Blob) blobs.push(blob);
      return "blob:csv";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    dialog?.querySelector<HTMLButtonElement>(".data-button:not(.close)")?.click();
    expect(saved).toEqual(["climate-2026-12-05.csv"]);
    expect(await blobs[0]?.text()).toBe(
      "\uFEFFTime,Living room (°C)\r\n" +
        `${new Date(NOW - 2 * HOUR).toISOString()},20\r\n` +
        `${new Date(NOW - HOUR).toISOString()},21.5\r\n`,
    );
    vi.restoreAllMocks();

    dialog?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".data")).toBeNull();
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
