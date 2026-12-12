import { describe, expect, it } from "vitest";
import { addUnits, computeSpan, offsetSpan, startOf } from "../src/span";
import { DAY, HOUR } from "./fixtures";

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

const NONE = { months: 0, ms: 0 };
const MONTH = { months: 1, ms: 0 };
const YEAR = { months: 12, ms: 0 };
const day = (year: number, month: number, date = 1) =>
  new Date(year, month - 1, date).getTime();

describe("addUnits", () => {
  it("ends on the last day of a shorter month", () => {
    expect(addUnits(day(2026, 1, 31), "month", 1)).toBe(day(2026, 2, 28));
    expect(addUnits(day(2026, 3, 31), "month", -1)).toBe(day(2026, 2, 28));
    expect(addUnits(day(2028, 2, 29), "year", -1)).toBe(day(2027, 2, 28));
  });
});

describe("a window of months", () => {
  it.each([
    [day(2026, 12, 12), day(2026, 12), day(2027, 1)],
    [day(2026, 2, 12), day(2026, 2), day(2026, 3)],
    [day(2028, 2, 29), day(2028, 2), day(2028, 3)],
  ])("is the whole month, however long", (now, start, end) => {
    expect(computeSpan(now, MONTH, { start: "month", offset: NONE })).toEqual({
      start,
      end,
    });
    expect(computeSpan(now, MONTH, { end: "month", offset: NONE })).toEqual({
      start,
      end,
    });
  });

  it("is the whole month before", () => {
    const offset = { months: -1, ms: 0 };
    const february = { start: day(2026, 2), end: day(2026, 3) };
    const now = day(2026, 3, 31);
    expect(computeSpan(now, MONTH, { start: "month", offset })).toEqual(february);
    expect(computeSpan(now, MONTH, { end: "month", offset })).toEqual(february);
  });

  it("is the whole of a leap year", () => {
    expect(computeSpan(day(2028, 7), YEAR, { start: "year", offset: NONE })).toEqual({
      start: day(2028, 1),
      end: day(2029, 1),
    });
  });

  it("ends now without an anchor", () => {
    expect(computeSpan(day(2026, 3, 31), MONTH, { offset: NONE })).toEqual({
      start: day(2026, 2, 28),
      end: day(2026, 3, 31),
    });
  });
});

describe("offsetSpan", () => {
  const back = { months: -1, ms: 0 };

  it("lines up the first days, and stops where a shorter month ends", () => {
    expect(offsetSpan({ start: day(2026, 3), end: day(2026, 4) }, back)).toEqual({
      start: day(2026, 2),
      end: day(2026, 3),
    });
  });

  it("leaves out the last days of a longer month", () => {
    expect(offsetSpan({ start: day(2026, 2), end: day(2026, 3) }, back)).toEqual({
      start: day(2026, 1),
      end: day(2026, 1, 29),
    });
  });

  it("keeps the length of any other window", () => {
    expect(
      offsetSpan({ start: day(2026, 3, 30), end: day(2026, 3, 31) }, back),
    ).toEqual({ start: day(2026, 2, 28), end: day(2026, 3, 1) });
  });
});

describe("computeSpan", () => {
  it("ends now by default", () => {
    expect(
      computeSpan(AT, { months: 0, ms: DAY }, { offset: { months: 0, ms: 0 } }),
    ).toEqual({ start: AT - DAY, end: AT });
  });

  it("starts at the start of the unit", () => {
    const midnight = new Date(2026, 11, 5).getTime();
    expect(
      computeSpan(
        AT,
        { months: 0, ms: 12 * HOUR },
        { start: "day", offset: { months: 0, ms: 0 } },
      ),
    ).toEqual({
      start: midnight,
      end: midnight + 12 * HOUR,
    });
  });

  it("ends at the end of the unit", () => {
    const tomorrow = new Date(2026, 11, 6).getTime();
    expect(
      computeSpan(
        AT,
        { months: 0, ms: DAY },
        { end: "day", offset: { months: 0, ms: 0 } },
      ),
    ).toEqual({
      start: tomorrow - DAY,
      end: tomorrow,
    });
  });

  it("moves by the offset", () => {
    expect(
      computeSpan(AT, { months: 0, ms: DAY }, { offset: { months: 0, ms: -DAY } }),
    ).toEqual({
      start: AT - 2 * DAY,
      end: AT - DAY,
    });
  });
});
