import { describe, expect, it } from "vitest";
import { computeSpan, startOf } from "../src/span";
import { DAY, HOUR } from "./fixtures";

// Saturday, 5 December 2026, 14:37:12.
const AT = new Date(2026, 11, 5, 14, 37, 12).getTime();

describe("startOf", () => {
  it.each([
    ["minute", new Date(2026, 11, 5, 14, 37)],
    ["hour", new Date(2026, 11, 5, 14)],
    ["day", new Date(2026, 11, 5)],
    ["week", new Date(2026, 10, 30)],
    ["month", new Date(2026, 11, 1)],
    ["year", new Date(2026, 0, 1)],
  ] as const)("finds the start of the %s", (unit, expected) => {
    expect(startOf(AT, unit)).toBe(expected.getTime());
  });
});

describe("computeSpan", () => {
  it("ends now by default", () => {
    expect(computeSpan(AT, DAY, { offsetMs: 0 })).toEqual({ start: AT - DAY, end: AT });
  });

  it("starts at the start of the unit", () => {
    const midnight = new Date(2026, 11, 5).getTime();
    expect(computeSpan(AT, 12 * HOUR, { start: "day", offsetMs: 0 })).toEqual({
      start: midnight,
      end: midnight + 12 * HOUR,
    });
  });

  it("ends at the end of the unit", () => {
    const tomorrow = new Date(2026, 11, 6).getTime();
    expect(computeSpan(AT, DAY, { end: "day", offsetMs: 0 })).toEqual({
      start: tomorrow - DAY,
      end: tomorrow,
    });
  });

  it("moves by the offset", () => {
    expect(computeSpan(AT, DAY, { offsetMs: -DAY })).toEqual({
      start: AT - 2 * DAY,
      end: AT - DAY,
    });
  });
});
