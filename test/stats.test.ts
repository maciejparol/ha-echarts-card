import { describe, expect, it } from "vitest";
import {
  durations,
  indexAt,
  linearFit,
  pairUp,
  thin,
  valueAt,
} from "../src/data/stats";
import type { Point } from "../src/types";

const points: Point[] = [
  [10, 1],
  [20, null],
  [30, 3],
];

describe("thin", () => {
  it("keeps the first, lowest, highest and last point of each column, in order", () => {
    const points: Point[] = [
      [0, 5],
      [1, 9],
      [2, 1],
      [3, 4],
      [4, 6],
      [10, 3],
      [11, 3],
      [12, 8],
    ];
    expect(thin(points, 10)).toEqual([
      [0, 5],
      [1, 9],
      [2, 1],
      [4, 6],
      [10, 3],
      [12, 8],
    ]);
  });

  it("keeps gaps where they are", () => {
    const points: Point[] = [
      [0, 1],
      [1, 2],
      [2, null],
      [3, 3],
      [4, 4],
      [5, 0],
    ];
    expect(thin(points, 10)).toEqual([
      [0, 1],
      [1, 2],
      [2, null],
      [3, 3],
      [4, 4],
      [5, 0],
    ]);
  });

  it("picks the same points as the window moves on", () => {
    const points: Point[] = Array.from({ length: 1000 }, (_, at) => [
      at,
      (at * 37) % 101,
    ]);
    const later = thin(points.slice(5), 50);
    const earlier = thin(points, 50);
    const settled = (list: Point[]) => list.filter(([at]) => at >= 50);
    expect(settled(later)).toEqual(settled(earlier));
    expect(earlier.length).toBeLessThanOrEqual(80);
  });
});

describe("valueAt", () => {
  it("holds the last value until the next one", () => {
    expect(indexAt(points, 5)).toBe(-1);
    expect(indexAt(points, 10)).toBe(0);
    expect(indexAt(points, 29)).toBe(1);
    expect(indexAt(points, 99)).toBe(2);
    expect(valueAt(points, 5)).toBeNull();
    expect(valueAt(points, 15)).toBe(1);
    expect(valueAt(points, 25)).toBeNull();
    expect(valueAt(points, 30)).toBe(3);
    expect(valueAt([], 30)).toBeNull();
  });
});

describe("pairUp", () => {
  it("pairs each y value with the x value at its time", () => {
    const y: Point[] = [
      [5, 100],
      [10, 110],
      [25, 120],
      [35, null],
      [40, 130],
    ];
    expect(pairUp(points, y)).toEqual([
      [1, 110, 10],
      [3, 130, 40],
    ]);
  });
});

describe("linearFit", () => {
  it("fits a straight line and says how well", () => {
    const fit = linearFit([
      [0, 1],
      [1, 3],
      [2, 5],
    ]);
    expect(fit?.slope).toBeCloseTo(2);
    expect(fit?.intercept).toBeCloseTo(1);
    expect(fit?.r2).toBeCloseTo(1);
    const loose = linearFit([
      [0, 0],
      [1, 2],
      [2, 1],
      [3, 3],
    ]);
    expect(loose?.r2).toBeGreaterThan(0);
    expect(loose?.r2).toBeLessThan(1);
  });

  it("stays precise with times in milliseconds", () => {
    const start = 1_780_000_000_000;
    const fit = linearFit([
      [start, 10],
      [start + 3_600_000, 11],
      [start + 7_200_000, 12],
    ]);
    expect((fit?.slope ?? 0) * 3_600_000).toBeCloseTo(1);
  });

  it("needs two different x values", () => {
    expect(linearFit([[1, 1]])).toBeUndefined();
    expect(
      linearFit([
        [1, 1],
        [1, 2],
      ]),
    ).toBeUndefined();
  });
});

describe("durations", () => {
  it("lasts each value until the next, and the last until the end", () => {
    expect(durations(points, 40)).toEqual([
      [1, 10],
      [3, 10],
    ]);
    expect(durations(points, 25)).toEqual([[1, 10]]);
  });
});
