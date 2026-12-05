import { describe, expect, it } from "vitest";
import { deepMerge, evaluate } from "../src/merge";

describe("deepMerge", () => {
  it("merges objects key by key", () => {
    expect(
      deepMerge({ grid: { left: 1, top: 2 }, a: 1 }, { grid: { left: 9 } }),
    ).toEqual({
      grid: { left: 9, top: 2 },
      a: 1,
    });
  });

  it("merges lists item by item", () => {
    expect(deepMerge([{ a: 1 }, { b: 2 }], [{ c: 3 }])).toEqual([
      { a: 1, c: 3 },
      { b: 2 },
    ]);
  });

  it("replaces anything else", () => {
    expect(deepMerge({ a: [1] }, { a: "x" })).toEqual({ a: "x" });
    expect(deepMerge(1, undefined)).toBe(1);
  });
});

describe("evaluate", () => {
  it("turns EVAL: strings into functions", () => {
    const result = evaluate({
      formatter: "EVAL:(value) => value * 2",
      other: "text",
    }) as {
      formatter: (value: number) => number;
      other: string;
    };
    expect(result.formatter(2)).toBe(4);
    expect(result.other).toBe("text");
  });
});
