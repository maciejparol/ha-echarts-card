import { describe, expect, it } from "vitest";
import { convert } from "../src/units";

describe("convert", () => {
  it("scales within a family of units", () => {
    expect(convert(1200, "W", "kW")).toBeCloseTo(1.2);
    expect(convert(1, "kWh", "MJ")).toBeCloseTo(3.6);
    expect(convert(1, "bar", "hPa")).toBeCloseTo(1000);
    expect(convert(36, "km/h", "m/s")).toBeCloseTo(10);
    expect(convert(1, "m³/h", "L/min")).toBeCloseTo(16.667, 3);
  });

  it("moves between temperature scales", () => {
    expect(convert(21, "°C", "°F")).toBeCloseTo(69.8);
    expect(convert(32, "°F", "°C")).toBeCloseTo(0);
    expect(convert(0, "°C", "K")).toBeCloseTo(273.15);
  });

  it("leaves the same unit alone, known or not", () => {
    expect(convert(5, "widgets", "widgets")).toBe(5);
    expect(convert(5, undefined, undefined)).toBe(5);
  });

  it("has no answer across families", () => {
    expect(convert(5, "W", "kWh")).toBeUndefined();
    expect(convert(5, "°C", "kW")).toBeUndefined();
    expect(convert(5, "W", undefined)).toBeUndefined();
    expect(convert(5, "constructor", "W")).toBeUndefined();
    expect(convert(5, "W", "toString")).toBeUndefined();
    expect(convert(5, "toString", "W")).toBeUndefined();
  });
});
