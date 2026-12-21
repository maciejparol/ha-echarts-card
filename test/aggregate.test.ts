import { describe, expect, it } from "vitest";
import {
  boxesOf,
  groupBy,
  periodOf,
  quantile,
  reduce,
  summarize,
  valuesOf,
} from "../src/data/aggregate";

describe("reduce", () => {
  it.each([
    ["avg", [1, 2, 3, 4], 2.5],
    ["sum", [1, 2, 3, 4], 10],
    ["min", [3, 1, 2], 1],
    ["max", [3, 1, 2], 3],
    ["first", [3, 1, 2], 3],
    ["last", [3, 1, 2], 2],
    ["median", [3, 1, 2], 2],
    ["median", [4, 1, 3, 2], 2.5],
    ["delta", [5, 7, 8], 3],
    ["count", [5, 7, 8], 3],
  ] as const)("%s of %j is %d", (func, values, expected) => {
    expect(reduce(values, func)).toBe(expected);
  });

  it("adds up a counter over its resets, and takes small dips back", () => {
    expect(reduce([5, 8, 1, 4], "increase")).toBe(7);
    expect(reduce([5, 8, 1, 4], "increase", 3)).toBe(9);
    expect(reduce([100, 98, 103], "increase")).toBe(3);
    expect(reduce([-5, -8, -1, -4], "increase")).toBe(-7);
  });

  it("measures diff from the previous value", () => {
    expect(reduce([5, 8], "diff", 2)).toBe(6);
    expect(reduce([5, 8], "diff")).toBe(3);
  });

  it("reduces more values than a call can take as arguments", () => {
    const values = Array.from({ length: 300_000 }, (_, index) => index % 1000);
    expect(reduce(values, "min")).toBe(0);
    expect(reduce(values, "max")).toBe(999);
  });

  it("has no value for no values, except a count", () => {
    expect(reduce([], "avg")).toBeNull();
    expect(reduce([], "count")).toBe(0);
  });
});

describe("groupBy", () => {
  const points: [number, number | null][] = [
    [0, 1],
    [10, 3],
    [20, 5],
    [35, 7],
  ];
  const options = {
    func: "avg",
    duration: { months: 0, ms: 20 },
    fill: "last",
    start: 0,
    end: 60,
  } as const;

  it("reduces each bucket to a point at its start", () => {
    expect(groupBy(points, options)).toEqual([
      [0, 2],
      [20, 6],
      [40, 7],
    ]);
  });

  it("leaves out the buckets still to come, unless they have values", () => {
    const ahead = { ...options, end: 100 };
    const times = (list: typeof points, now: number) =>
      groupBy(list, { ...ahead, now }).map(([at]) => at);
    expect(times(points, 45)).toEqual([0, 20, 40]);
    expect(times([...points, [70, 9]], 45)).toEqual([0, 20, 40, 60]);
    expect(times([], -10)).toEqual([]);
  });

  it("fills empty buckets as asked", () => {
    expect(groupBy(points, { ...options, fill: "zero" })[2]).toEqual([40, 0]);
    expect(groupBy(points, { ...options, fill: "null" })[2]).toEqual([40, null]);
  });

  it("carries the value from before the window", () => {
    expect(
      groupBy(
        [
          [-5, 4],
          [25, 6],
        ],
        { ...options, func: "max", end: 40 },
      ),
    ).toEqual([
      [0, 4],
      [20, 6],
    ]);
  });

  it("fills sums with zero", () => {
    expect(groupBy(points, { ...options, func: "sum" })[2]).toEqual([40, 0]);
  });

  it("skips gaps", () => {
    expect(
      groupBy(
        [
          [0, null],
          [5, 2],
        ],
        { ...options, end: 20 },
      ),
    ).toEqual([[0, 2]]);
  });

  it("puts points out of order into their own buckets", () => {
    const sums = { ...options, func: "sum" } as const;
    expect(groupBy([...points].reverse(), sums)).toEqual(groupBy(points, sums));
  });

  it("refuses too many buckets", () => {
    expect(() =>
      groupBy(points, { ...options, duration: { months: 0, ms: 1 }, end: 100_000 }),
    ).toThrow(/buckets/);
  });
});

describe("valuesOf", () => {
  it("drops gaps", () => {
    expect(
      valuesOf([
        [0, 1],
        [1, null],
        [2, 3],
      ]),
    ).toEqual([1, 3]);
  });
});

describe("boxes", () => {
  it("interpolates quantiles", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([1, 2, 3, 4], 0.25)).toBe(1.75);
    expect(quantile([7], 0.75)).toBe(7);
  });

  it("puts days and weeks on the calendar, and other periods from the anchor", () => {
    const at = new Date(2026, 11, 3, 15).getTime();
    const day = new Date(2026, 11, 3).getTime();
    expect(periodOf(at, { months: 0, ms: 86_400_000 }, 0)).toEqual({
      start: day,
      end: new Date(2026, 11, 4).getTime(),
    });
    expect(periodOf(at, { months: 0, ms: 7 * 86_400_000 }, 0).start).toBe(
      new Date(2026, 10, 30).getTime(),
    );
    expect(periodOf(at, { months: 0, ms: 6 * 3_600_000 }, day)).toEqual({
      start: day + 12 * 3_600_000,
      end: day + 18 * 3_600_000,
    });
  });

  it("puts months, quarters and years on the calendar", () => {
    const at = new Date(2026, 10, 12, 15).getTime();
    const periods = [1, 3, 12].map((months) => periodOf(at, { months, ms: 0 }, 0));
    expect(periods).toEqual([
      {
        start: new Date(2026, 10, 1).getTime(),
        end: new Date(2026, 11, 1).getTime(),
      },
      { start: new Date(2026, 9, 1).getTime(), end: new Date(2027, 0, 1).getTime() },
      { start: new Date(2026, 0, 1).getTime(), end: new Date(2027, 0, 1).getTime() },
    ]);
  });

  it("summarizes the values of each period", () => {
    expect(
      boxesOf(
        [
          [0, 3],
          [1, 1],
          [2, null],
          [10, 5],
        ],
        { months: 0, ms: 10 },
        0,
      ),
    ).toEqual([
      { start: 0, end: 10, min: 1, q1: 1.5, median: 2, q3: 2.5, max: 3 },
      { start: 10, end: 20, min: 5, q1: 5, median: 5, q3: 5, max: 5 },
    ]);
  });
});

describe("time_avg", () => {
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const grouped = (
    points: [number, number | null][],
    end: number,
    now?: number,
    fill: "last" | "zero" | "null" = "last",
  ) =>
    groupBy(points, {
      func: "time_avg",
      duration: { months: 0, ms: HOUR },
      fill,
      start: 0,
      end,
      now,
    });

  it("weighs each state by how long it lasted", () => {
    const points: [number, number][] = [
      [0, 10],
      [55 * MINUTE, 70],
    ];
    expect(summarize(points, "time_avg", HOUR)).toBe(15);
    expect(summarize(points, "avg", HOUR)).toBe(40);
    expect(summarize([[HOUR, 5]], "time_avg", HOUR)).toBe(5);
    expect(summarize([], "time_avg", HOUR)).toBeNull();
  });

  it("starts each group with the state it holds", () => {
    expect(
      grouped(
        [
          [-HOUR, 10],
          [30 * MINUTE, 20],
          [2.5 * HOUR, 40],
        ],
        3 * HOUR,
      ),
    ).toEqual([
      [0, 15],
      [HOUR, 20],
      [2 * HOUR, 30],
    ]);
  });

  it("stops at now", () => {
    expect(
      grouped(
        [
          [0, 10],
          [HOUR, 20],
          [1.25 * HOUR, 40],
        ],
        4 * HOUR,
        1.5 * HOUR,
      ),
    ).toEqual([
      [0, 10],
      [HOUR, 30],
    ]);
  });

  it("leaves out the time without a value, and fills what is empty", () => {
    const points: [number, number | null][] = [
      [0, 10],
      [30 * MINUTE, null],
      [2.5 * HOUR, 40],
    ];
    expect(grouped(points, 3 * HOUR)).toEqual([
      [0, 10],
      [HOUR, 10],
      [2 * HOUR, 40],
    ]);
    expect(grouped(points, 2 * HOUR, undefined, "zero")[1]).toEqual([HOUR, 0]);
    expect(grouped(points, 2 * HOUR, undefined, "null")[1]).toEqual([HOUR, null]);
  });
});

describe("increase", () => {
  it("counts from the last value of the group before, through a reset", () => {
    const HOUR = 3_600_000;
    expect(
      groupBy(
        [
          [0, 5],
          [0.5 * HOUR, 8],
          [1.2 * HOUR, 9],
          [1.5 * HOUR, 0],
          [1.8 * HOUR, 2],
        ],
        {
          func: "increase",
          duration: { months: 0, ms: HOUR },
          fill: "last",
          start: 0,
          end: 3 * HOUR,
        },
      ),
    ).toEqual([
      [0, 3],
      [HOUR, 3],
      [2 * HOUR, 0],
    ]);
  });
});
