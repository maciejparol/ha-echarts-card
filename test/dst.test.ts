import { afterAll, describe, expect, it } from "vitest";
import { groupBy } from "../src/data/aggregate";
import { computeSpan } from "../src/span";

const zone = process.env.TZ;
process.env.TZ = "Europe/Warsaw";

afterAll(() => {
  process.env.TZ = zone;
});

describe("a window anchored to the calendar, over a change of clocks", () => {
  const autumn = new Date(2026, 9, 25, 12).getTime();
  const spring = new Date(2026, 2, 29, 12).getTime();

  it("runs from midnight to midnight on a 25-hour day", () => {
    expect(computeSpan(autumn, 86_400_000, { start: "day", offsetMs: 0 })).toEqual({
      start: new Date(2026, 9, 25).getTime(),
      end: new Date(2026, 9, 26).getTime(),
    });
  });

  it("runs from midnight to midnight on a 23-hour day, ending there too", () => {
    expect(computeSpan(spring, 86_400_000, { end: "day", offsetMs: 0 })).toEqual({
      start: new Date(2026, 2, 29).getTime(),
      end: new Date(2026, 2, 30).getTime(),
    });
  });

  it("moves to the same hours of the day before", () => {
    expect(
      computeSpan(new Date(2026, 9, 26, 12).getTime(), 86_400_000, {
        start: "day",
        offsetMs: -86_400_000,
      }),
    ).toEqual({
      start: new Date(2026, 9, 25).getTime(),
      end: new Date(2026, 9, 26).getTime(),
    });
  });

  it("keeps a rolling window exactly as long as asked", () => {
    const span = computeSpan(autumn, 86_400_000, { offsetMs: 0 });
    expect(span.end - span.start).toBe(86_400_000);
  });
});

describe("group_by over a change of clocks", () => {
  const midnight = (month: number, day: number) => new Date(2026, month, day).getTime();
  const days = (month: number, from: number, to: number): [number, number][] =>
    Array.from({ length: to - from + 1 }, (_, index) => [
      midnight(month, from + index),
      from + index,
    ]);

  it("keeps each day of a 23-hour day's week to itself", () => {
    expect(
      groupBy(days(2, 25, 31), {
        func: "avg",
        durationMs: 86_400_000,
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
        durationMs: 86_400_000,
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
        durationMs: 7 * 86_400_000,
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
      durationMs: 3_600_000,
      fill: "zero",
      start: midnight(2, 29),
      end: midnight(2, 30),
    });
    expect(hours).toHaveLength(23);
    expect(hours[3]).toEqual([midnight(2, 29) + 3 * 3_600_000, 1]);
  });
});
