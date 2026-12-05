import { describe, expect, it } from "vitest";
import { groupBy, reduce, valuesOf } from "../src/data/aggregate";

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

  it("measures diff from the previous value", () => {
    expect(reduce([5, 8], "diff", 2)).toBe(6);
    expect(reduce([5, 8], "diff")).toBe(3);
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
    durationMs: 20,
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

  it("refuses too many buckets", () => {
    expect(() => groupBy(points, { ...options, durationMs: 1, end: 100_000 })).toThrow(
      /buckets/,
    );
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
