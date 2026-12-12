import { afterAll, describe, expect, it } from "vitest";
import { normalizeConfig } from "../src/config";
import { groupBy } from "../src/data/aggregate";
import { computeSeries, loadSeries } from "../src/data/series";
import { computeSpan } from "../src/span";
import { entity, fakeHass } from "./fixtures";

const zone = process.env.TZ;
process.env.TZ = "Europe/Warsaw";

afterAll(() => {
  process.env.TZ = zone;
});

describe("a window anchored to the calendar, over a change of clocks", () => {
  const autumn = new Date(2026, 9, 25, 12).getTime();
  const spring = new Date(2026, 2, 29, 12).getTime();

  it("runs from midnight to midnight on a 25-hour day", () => {
    expect(
      computeSpan(
        autumn,
        { months: 0, ms: 86_400_000 },
        { start: "day", offset: { months: 0, ms: 0 } },
      ),
    ).toEqual({
      start: new Date(2026, 9, 25).getTime(),
      end: new Date(2026, 9, 26).getTime(),
    });
  });

  it("runs from midnight to midnight on a 23-hour day, ending there too", () => {
    expect(
      computeSpan(
        spring,
        { months: 0, ms: 86_400_000 },
        { end: "day", offset: { months: 0, ms: 0 } },
      ),
    ).toEqual({
      start: new Date(2026, 2, 29).getTime(),
      end: new Date(2026, 2, 30).getTime(),
    });
  });

  it("moves to the same hours of the day before", () => {
    expect(
      computeSpan(
        new Date(2026, 9, 26, 12).getTime(),
        { months: 0, ms: 86_400_000 },
        {
          start: "day",
          offset: { months: 0, ms: -86_400_000 },
        },
      ),
    ).toEqual({
      start: new Date(2026, 9, 25).getTime(),
      end: new Date(2026, 9, 26).getTime(),
    });
  });

  it("keeps a rolling window exactly as long as asked", () => {
    const span = computeSpan(
      autumn,
      { months: 0, ms: 86_400_000 },
      { offset: { months: 0, ms: 0 } },
    );
    expect(span.end - span.start).toBe(86_400_000);
  });
});

describe("group_by over a change of clocks", () => {
  const midnight = (month: number, day: number) => new Date(2026, month, day).getTime();

  it("gives each month of the year its own days", () => {
    const first = Array.from({ length: 12 }, (_, month) => midnight(month, 1));
    const last = Array.from({ length: 12 }, (_, month) => midnight(month + 1, 0));
    const points = [...first, ...last]
      .sort((a, b) => a - b)
      .map((at): [number, number] => [at, 1]);
    expect(
      groupBy(points, {
        func: "sum",
        duration: { months: 1, ms: 0 },
        fill: "zero",
        start: midnight(0, 1),
        end: midnight(12, 1),
      }),
    ).toEqual(first.map((at) => [at, 2]));
  });

  const days = (month: number, from: number, to: number): [number, number][] =>
    Array.from({ length: to - from + 1 }, (_, index) => [
      midnight(month, from + index),
      from + index,
    ]);

  it("keeps each day of a 23-hour day's week to itself", () => {
    expect(
      groupBy(days(2, 25, 31), {
        func: "avg",
        duration: { months: 0, ms: 86_400_000 },
        fill: "null",
        start: midnight(2, 25),
        end: midnight(3, 1),
      }),
    ).toEqual(days(2, 25, 31));
  });

  it("ends a 25-hour day's week with its last day", () => {
    expect(
      groupBy(days(9, 22, 28), {
        func: "sum",
        duration: { months: 0, ms: 86_400_000 },
        fill: "zero",
        start: midnight(9, 22),
        end: midnight(9, 29),
      }),
    ).toEqual(days(9, 22, 28));
  });

  it("adds up a summer week from Monday to Sunday", () => {
    const daily = days(2, 2, 31).map(([time]): [number, number] => [time, 1]);
    expect(
      groupBy(daily, {
        func: "sum",
        duration: { months: 0, ms: 7 * 86_400_000 },
        fill: "zero",
        start: midnight(2, 2),
        end: midnight(3, 6),
      }),
    ).toEqual([
      [midnight(2, 2), 7],
      [midnight(2, 9), 7],
      [midnight(2, 16), 7],
      [midnight(2, 23), 7],
      [midnight(2, 30), 2],
    ]);
  });

  it("still counts hours by the clock's length", () => {
    const hours = groupBy([[midnight(2, 29) + 3 * 3_600_000, 1]], {
      func: "count",
      duration: { months: 0, ms: 3_600_000 },
      fill: "zero",
      start: midnight(2, 29),
      end: midnight(2, 30),
    });
    expect(hours).toHaveLength(23);
    expect(hours[3]).toEqual([midnight(2, 29) + 3 * 3_600_000, 1]);
  });
});

describe("an earlier month beside this one", () => {
  const midnight = (year: number, month: number, day = 1) =>
    new Date(year, month - 1, day).getTime();

  const load = async (
    raw: Record<string, unknown>,
    span: { start: number; end: number },
    answer: unknown[],
  ) => {
    const [series] = normalizeConfig({
      type: "custom:echarts-card",
      series: [{ entity: "sensor.a", ...raw }],
    }).series;
    if (!series) throw new Error("No series");
    const hass = fakeHass([entity("sensor.a", "1")], () =>
      Promise.resolve({ "sensor.a": answer }),
    );
    const source = await loadSeries(hass, series, span, "line");
    const now = span.end;
    return computeSeries(series, source, { ...span, hass, now, chartType: "line" })
      .points;
  };

  it("puts each day on the same day, over a change of clocks", async () => {
    const days = [1, 24, 25, 26, 30];
    const points = await load(
      { offset: "-1month", statistics: { type: "change", period: "day" } },
      { start: midnight(2026, 11), end: midnight(2026, 12) },
      days.map((day) => ({
        start: midnight(2026, 10, day),
        end: midnight(2026, 10, day + 1),
        change: day,
      })),
    );
    expect(points).toEqual(days.map((day) => [midnight(2026, 11, day), day]));
  });

  it("puts each month on the same month of a leap year", async () => {
    const months = [1, 2, 3, 12];
    const points = await load(
      { offset: "-1y", statistics: { type: "change", period: "month" } },
      { start: midnight(2028, 1), end: midnight(2029, 1) },
      months.map((month) => ({
        start: midnight(2027, month),
        end: midnight(2027, month + 1),
        change: month,
      })),
    );
    expect(points).toEqual(months.map((month) => [midnight(2028, month), month]));
  });

  it("stops where the shorter month ends", async () => {
    const points = await load(
      { offset: "-1month" },
      { start: midnight(2026, 5), end: midnight(2026, 6) },
      [{ s: "5", lu: midnight(2026, 4) / 1000 }],
    );
    expect(points).toEqual([
      [midnight(2026, 5), 5],
      [midnight(2026, 5, 31), 5],
    ]);
  });
});
