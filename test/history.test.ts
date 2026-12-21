import { describe, expect, it, vi } from "vitest";
import {
  fetchExternalStatistics,
  fetchHistory,
  fetchStatistics,
  parseHistory,
  statisticPoints,
  toNumber,
} from "../src/data/history";
import { fakeHass } from "./fixtures";

describe("toNumber", () => {
  it.each([
    ["21.5", 21.5],
    [" 7 ", 7],
    ["on", 1],
    ["off", 0],
    ["unavailable", null],
    ["unknown", null],
    ["", null],
    ["  ", null],
    ["0", 0],
    [" On ", 1],
    ["1e3", 1000],
    ["Infinity", null],
    ["constructor", null],
    ["toString", null],
    [3, 3],
    [Number.NaN, null],
    [true, 1],
    [null, null],
    [{}, null],
  ])("reads %j as %j", (value, expected) => {
    expect(toNumber(value)).toBe(expected);
  });
});

describe("parseHistory", () => {
  it("reads the compressed format", () => {
    expect(
      parseHistory([
        { s: "1", lu: 1000.5 },
        { s: "2", lc: 1002 },
      ]),
    ).toEqual([
      { t: 1_000_500, s: "1" },
      { t: 1_002_000, s: "2" },
    ]);
  });

  it("carries attributes forward", () => {
    const states = parseHistory([
      { s: "1", a: { temperature: 20 }, lu: 1 },
      { s: "2", lu: 2 },
    ]);
    expect(states[1]?.a).toEqual({ temperature: 20 });
  });

  it("reads the full format and skips what it cannot", () => {
    expect(
      parseHistory([
        { state: "3", last_updated: "2026-12-05T10:00:00Z" },
        null,
        { lu: 5 },
        { s: "4", last_changed: "not a date" },
      ]),
    ).toEqual([{ t: Date.parse("2026-12-05T10:00:00Z"), s: "3" }]);
  });

  it("sorts by time", () => {
    expect(
      parseHistory([
        { s: "b", lu: 2 },
        { s: "a", lu: 1 },
      ]).map((x) => x.s),
    ).toEqual(["a", "b"]);
  });
});

describe("fetching", () => {
  it("asks for the history of one entity", async () => {
    const callWS = vi.fn(() => Promise.resolve({ "sensor.a": [{ s: "5", lu: 1 }] }));
    const states = await fetchHistory(fakeHass([], callWS), "sensor.a", 0, 1000, false);
    expect(states).toEqual([{ t: 1000, s: "5" }]);
    expect(callWS).toHaveBeenCalledWith({
      type: "history/history_during_period",
      start_time: new Date(0).toISOString(),
      end_time: new Date(10_000).toISOString(),
      entity_ids: ["sensor.a"],
      minimal_response: true,
      no_attributes: true,
      significant_changes_only: false,
    });
  });

  it("asks for statistics", async () => {
    const rows = [{ start: 0, end: 3_600_000, mean: 4 }];
    const callWS = vi.fn(() => Promise.resolve({ "sensor.a": rows }));
    await expect(
      fetchStatistics(fakeHass([], callWS), "sensor.a", 0, 1000, "hour", ["mean"]),
    ).resolves.toEqual(rows);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "recorder/statistics_during_period",
        start_time: new Date(0).toISOString(),
        end_time: new Date(999).toISOString(),
        statistic_ids: ["sensor.a"],
        period: "hour",
        types: ["mean"],
      }),
    );
  });

  it("returns nothing for an entity without data", async () => {
    await expect(
      fetchHistory(
        fakeHass([], () => Promise.resolve({})),
        "sensor.a",
        0,
        1,
        true,
      ),
    ).resolves.toEqual([]);
  });
});

describe("statisticPoints", () => {
  const rows = [
    { start: 1000, end: 2000, mean: 5 },
    { start: "1970-01-01T00:00:02.000Z", end: 3000, mean: null },
  ];

  it("places values at the start, the middle or the end", () => {
    expect(statisticPoints(rows, "mean", "start")).toEqual([
      [1000, 5],
      [2000, null],
    ]);
    expect(statisticPoints(rows, "mean", "middle")[0]).toEqual([1500, 5]);
    expect(statisticPoints(rows, "mean", "end")[0]).toEqual([2000, 5]);
  });
});

describe("asking together", () => {
  it("asks once for the histories wanted at the same moment", async () => {
    const callWS = vi.fn(() =>
      Promise.resolve({
        "sensor.a": [
          { s: "1", lu: 21 },
          { s: "9", lu: 21.5 },
        ],
        "sensor.b": [{ s: "2", lu: 21.5 }],
      }),
    );
    const hass = fakeHass([], callWS);
    const first = fetchHistory(hass, "sensor.a", 12_001, 21_000, false);
    await new Promise((resolve) => setTimeout(resolve, 1));
    const [a, b] = await Promise.all([
      first,
      fetchHistory(hass, "sensor.b", 12_003, 22_000, false),
    ]);
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        entity_ids: ["sensor.a", "sensor.b"],
        start_time: new Date(10_000).toISOString(),
        end_time: new Date(30_000).toISOString(),
      }),
    );
    expect(a).toEqual([{ t: 21_000, s: "1" }]);
    expect(b).toEqual([{ t: 21_500, s: "2" }]);
  });

  it("asks apart for another window, for attributes, and later", async () => {
    const callWS = vi.fn(() => Promise.resolve({}));
    const hass = fakeHass([], callWS);
    await Promise.all([
      fetchHistory(hass, "sensor.a", 0, 1000, false),
      fetchHistory(hass, "sensor.b", 0, 20_000, false),
      fetchHistory(hass, "sensor.c", 0, 1000, true),
      fetchHistory(hass, "sensor.d", 0, 1000, false, false),
    ]);
    await fetchHistory(hass, "sensor.e", 0, 1000, false);
    expect(callWS).toHaveBeenCalledTimes(5);
  });

  it("asks once for the statistics of a window, with every type wanted", async () => {
    const rows = {
      "sensor.a": [{ start: 0, end: 1000, min: 1, max: 3, mean: 2 }],
      "sensor.b": [{ start: 0, end: 1000, change: 5 }],
    };
    const callWS = vi.fn(() => Promise.resolve(rows));
    const hass = fakeHass([], callWS);
    const [band, mean, change] = await Promise.all([
      fetchStatistics(hass, "sensor.a", 0, 1000, "day", ["min", "max"]),
      fetchStatistics(hass, "sensor.a", 0, 1000, "day", ["mean"]),
      fetchStatistics(hass, "sensor.b", 0, 1000, "day", ["change"]),
    ]);
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        statistic_ids: ["sensor.a", "sensor.b"],
        types: ["min", "max", "mean", "change"],
      }),
    );
    expect(band).toEqual(rows["sensor.a"]);
    expect(mean).toEqual(rows["sensor.a"]);
    expect(change).toEqual(rows["sensor.b"]);
  });

  it("lists the statistics without an entity by name", async () => {
    const callWS = vi.fn(() =>
      Promise.resolve([
        { statistic_id: "sensor.a", name: null },
        { statistic_id: "tibber:energy", name: "Tibber" },
        { statistic_id: "opower:gas", name: null },
        { statistic_id: "opower:energy", name: "Electricity" },
      ]),
    );
    expect(await fetchExternalStatistics(fakeHass([], callWS))).toEqual([
      { id: "opower:energy", name: "Electricity" },
      { id: "opower:gas", name: "opower:gas" },
      { id: "tibber:energy", name: "Tibber" },
    ]);
    expect(callWS).toHaveBeenCalledWith({ type: "recorder/list_statistic_ids" });
    expect(await fetchExternalStatistics(fakeHass())).toEqual([]);
  });

  it("keeps a failure to the series that caused it", async () => {
    const callWS = vi.fn((message: Record<string, unknown>) =>
      (message.entity_ids as string[]).includes("sensor.Wrong")
        ? Promise.reject(new Error("Invalid entity_ids"))
        : Promise.resolve({ "sensor.a": [{ s: "1", lu: 1 }] }),
    );
    const hass = fakeHass([], callWS);
    const [good, bad] = await Promise.allSettled([
      fetchHistory(hass, "sensor.a", 0, 1000, false),
      fetchHistory(hass, "sensor.Wrong", 0, 1000, false),
    ]);
    expect(good).toEqual({ status: "fulfilled", value: [{ t: 1000, s: "1" }] });
    expect(bad).toMatchObject({
      status: "rejected",
      reason: new Error("Invalid entity_ids"),
    });
    expect(callWS).toHaveBeenCalledTimes(3);
  });

  it("fails every series asked when nothing can be asked", async () => {
    const hass = fakeHass([], () => Promise.reject(new Error("Offline")));
    const results = await Promise.allSettled([
      fetchHistory(hass, "sensor.a", 0, 1000, false),
      fetchHistory(hass, "sensor.b", 0, 1000, false),
    ]);
    expect(results.map((result) => result.status)).toEqual(["rejected", "rejected"]);
  });
});
