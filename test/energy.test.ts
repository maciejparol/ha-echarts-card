import { describe, expect, it } from "vitest";
import { energyCollection, energySpan, periodFor } from "../src/energy";
import { DAY, NOW, fakeHass } from "./fixtures";

describe("the Energy dashboard's period", () => {
  it("runs to the end of the day it picked, or of today", () => {
    expect(
      energySpan({ start: new Date(NOW), end: new Date(NOW + DAY - 1) }, NOW),
    ).toEqual({
      start: NOW,
      end: NOW + DAY,
    });
    const today = energySpan({ start: new Date(NOW - 1000) }, NOW);
    expect(today.end).toBeGreaterThan(NOW);
    expect(today.end - NOW).toBeLessThanOrEqual(DAY);
  });

  it("takes hours, days or months by its length", () => {
    expect(periodFor({ start: 0, end: DAY })).toBe("hour");
    expect(periodFor({ start: 0, end: 7 * DAY })).toBe("day");
    expect(periodFor({ start: 0, end: 365 * DAY })).toBe("month");
  });

  it("is found on the connection under its key", () => {
    const collection = { subscribe: () => () => undefined };
    const hass = { ...fakeHass(), connection: { _energy: collection, _other: {} } };
    expect(energyCollection(hass, "energy")).toBe(collection);
    expect(energyCollection(hass, "other")).toBeUndefined();
    expect(energyCollection(fakeHass(), "energy")).toBeUndefined();
  });
});
