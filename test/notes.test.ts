import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXAMPLES } from "../demo/gallery";
import type { EChartsCard } from "../src/card";
import { configProblems } from "../src/editor-file";
import "../src/index";
import type { HomeAssistant } from "../src/ha";
import type { Json } from "../src/options/common";
import { problemsOf } from "../src/tools/card-check";
import { HOUR, NOW, entity, fakeHass } from "./fixtures";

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

const GOOD = "sensor.good";
const states = [{ s: "20", lu: (NOW - HOUR) / 1000 }];

type CallWS = (message: Record<string, unknown>) => Promise<unknown>;
const answer: CallWS = (message) =>
  Promise.resolve(
    message.type === "recorder/get_statistics_metadata" ? [] : { [GOOD]: states },
  );

const home = (callWS: CallWS = answer): HomeAssistant =>
  fakeHass([entity(GOOD, "20", {}, NOW - HOUR)], callWS);

const settle = async (card: EChartsCard) => {
  await vi.advanceTimersByTimeAsync(500);
  await card.updateComplete;
};

const mount = async (config: Record<string, unknown>, hass = home()) => {
  const card = document.createElement("echarts-card");
  card.setConfig({ type: "custom:echarts-card", ...config });
  card.hass = hass;
  document.body.append(card);
  await settle(card);
  return card;
};

const notes = (card: EChartsCard) =>
  [...(card.shadowRoot?.querySelectorAll(".notes li") ?? [])].map((item) =>
    item.textContent.trim(),
  );
const overlay = (card: EChartsCard) => card.shadowRoot?.querySelector(".overlay");
const drawn = () => {
  const option = chart.setOption.mock.lastCall?.[0] as Json | undefined;
  return ((option?.series as Json[] | undefined) ?? [])
    .filter(({ data }) => Array.isArray(data) && data.length > 0)
    .map(({ id }) => id);
};

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", undefined);
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
  vi.setSystemTime(NOW);
  chart.setOption.mockClear();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("an entity that does not exist", () => {
  const text = "sensor.typo does not exist in Home Assistant";

  it("is named instead of saying there is no data", async () => {
    const card = await mount({ series: [{ entity: "sensor.typo", compare: "1d" }] });
    expect(notes(card)).toEqual([text]);
    expect(overlay(card)?.textContent).toContain(text);
    expect(overlay(card)?.textContent).not.toContain("No data");
  });

  it("is named under the series that work, until it appears", async () => {
    const card = await mount({ series: [{ entity: GOOD }, { entity: "sensor.typo" }] });
    expect(notes(card)).toEqual([text]);
    expect(overlay(card)).toBeNull();
    expect(drawn()).toContain("s0");
    const hass = home();
    card.hass = {
      ...hass,
      states: { ...hass.states, "sensor.typo": entity("sensor.typo", "1") },
    };
    await settle(card);
    expect(notes(card)).toEqual([]);
  });

  it("is named when a reference line or a threshold takes its value", async () => {
    const card = await mount({
      mark_lines: [{ entity: "sensor.line" }],
      series: [
        { entity: GOOD, color_threshold: [{ entity: "sensor.limit", color: "red" }] },
      ],
    });
    expect(notes(card)).toEqual([
      "sensor.line does not exist in Home Assistant",
      "sensor.limit does not exist in Home Assistant",
    ]);
  });

  it("is fine while its history is still there", async () => {
    const card = await mount(
      { series: [{ entity: "sensor.removed" }] },
      home(() => Promise.resolve({ "sensor.removed": states })),
    );
    expect(notes(card)).toEqual([]);
    expect(drawn()).toContain("s0");
  });

  it("is not blamed on an entity that only has no history", async () => {
    const card = await mount(
      { series: [{ entity: GOOD }] },
      fakeHass([entity(GOOD, "unknown")], () => Promise.resolve({})),
    );
    expect(notes(card)).toEqual([]);
  });
});

describe("one series that fails", () => {
  it("leaves the others drawn when its data_generator throws", async () => {
    const card = await mount({
      series: [
        { entity: GOOD },
        { entity: GOOD, data_generator: "throw new Error('Broken')" },
      ],
    });
    expect(notes(card)).toEqual([`${GOOD}: Broken`]);
    expect(overlay(card)).toBeNull();
    expect(drawn()).toContain("s0");
  });

  it("leaves the others drawn when its statistic is missing", async () => {
    const card = await mount({ series: [{ entity: GOOD }, { entity: "a:gone" }] });
    expect(notes(card)).toEqual([
      "a:gone: Home Assistant has no statistic a:gone; see Developer tools, Statistics",
    ]);
    expect(drawn()).toContain("s0");
  });

  it("leaves the others drawn when its transform throws", async () => {
    const card = await mount({
      series: [
        { entity: GOOD },
        { entity: GOOD, transform: "return x.a.b;", compare: "1d" },
      ],
    });
    expect(notes(card)).toHaveLength(1);
    expect(notes(card)[0]).toMatch(/^sensor\.good: ./);
    expect(overlay(card)).toBeNull();
    expect(drawn()).toContain("s0");
  });

  it("is asked for again in a minute, and drawn once it works", async () => {
    let broken = true;
    const card = await mount(
      { series: [{ entity: GOOD }, { entity: "sensor.other" }] },
      fakeHass([entity(GOOD, "20"), entity("sensor.other", "20")], (message) => {
        const ids = message.entity_ids as string[];
        return broken && ids.includes("sensor.other")
          ? Promise.reject(new Error("Timeout"))
          : Promise.resolve(Object.fromEntries(ids.map((id) => [id, states])));
      }),
    );
    expect(notes(card)).toEqual(["sensor.other: Timeout"]);
    broken = false;
    await vi.advanceTimersByTimeAsync(61_000);
    await settle(card);
    expect(notes(card)).toEqual([]);
    expect(drawn()).toEqual(expect.arrayContaining(["s0", "s1"]));
  });

  it("is forgotten with the configuration it was in", async () => {
    const card = await mount({
      series: [{ entity: GOOD }, { entity: GOOD, data_generator: "throw 1" }],
    });
    expect(notes(card)).toHaveLength(1);
    card.setConfig({ type: "custom:echarts-card", series: [{ entity: GOOD }] });
    await settle(card);
    expect(notes(card)).toEqual([]);
  });

  it("covers the chart when no other series is left", async () => {
    const card = await mount({
      series: [
        { entity: GOOD, data_generator: "throw new Error('First')" },
        { entity: GOOD, data_generator: "throw new Error('Second')" },
      ],
    });
    expect(card.shadowRoot?.querySelector(".error")?.textContent).toBe("First");
    expect(notes(card)).toEqual([]);
  });
});

describe("mistakes in the configuration", () => {
  const wrong = { grahp_span: "1h", series: [{ entity: GOOD, colour: "red" }] };
  const found = [
    "grahp_span is not an option. Did you mean graph_span?",
    "series[0].colour is not an option. Did you mean color?",
  ];

  it("are not looked for without the editor's file", async () => {
    const load = () => Promise.reject(new Error("404"));
    expect(await configProblems({}, load)).toEqual([]);
  });

  it("are listed while the card is edited, and only then", async () => {
    await import("../src/editor-index");
    const card = await mount(wrong);
    expect(notes(card)).toEqual([]);
    card.preview = true;
    await settle(card);
    expect(notes(card)).toEqual(found);
    card.setConfig({ type: "custom:echarts-card", series: [{ entity: GOOD }] });
    await settle(card);
    expect(notes(card)).toEqual([]);
    card.setConfig({ type: "custom:echarts-card", ...wrong });
    await settle(card);
    expect(notes(card)).toEqual(found);
    card.preview = false;
    await settle(card);
    expect(notes(card)).toEqual([]);
  });

  it("are not seen in the demo, nor in what Home Assistant and card-mod add", () => {
    for (const { id, config } of EXAMPLES) {
      expect(problemsOf({ type: "custom:echarts-card", ...config }), id).toEqual([]);
    }
    expect(
      problemsOf({
        type: "custom:echarts-card",
        series: [{ entity: GOOD }],
        grid_options: { columns: 12 },
        visibility: [],
        card_mod: { style: "" },
      }),
    ).toEqual([]);
  });
});
