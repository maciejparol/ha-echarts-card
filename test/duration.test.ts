import { describe, expect, it } from "vitest";
import { calendarDuration, optionalDuration, parseDuration } from "../src/duration";

describe("parseDuration", () => {
  it.each([
    ["24h", 86_400_000],
    ["1h30min", 5_400_000],
    ["1.5h", 5_400_000],
    ["30m", 1_800_000],
    ["90s", 90_000],
    ["2w", 1_209_600_000],
    ["1 day", 86_400_000],
    ["-1d", -86_400_000],
    ["+2h", 7_200_000],
    ["250ms", 250],
  ])("reads %s", (text, ms) => {
    expect(parseDuration(text)).toBe(ms);
  });

  it("takes numbers as milliseconds", () => {
    expect(parseDuration(500)).toBe(500);
  });

  it.each(["", "abc", "h", "5 parsecs", "1h-"])("rejects %j", (text) => {
    expect(() => parseDuration(text)).toThrow();
  });

  it.each([undefined, true, {}])("says %j is no duration", (value) => {
    expect(() => parseDuration(value)).toThrow(/^Invalid duration/);
  });

  it("leaves a missing duration missing", () => {
    expect(optionalDuration(undefined)).toEqual({ months: 0, ms: 0 });
    expect(optionalDuration("1min")).toEqual({ months: 0, ms: 60_000 });
  });

  it.each([
    ["1month", 1, 0],
    ["2mo", 2, 0],
    ["1y", 12, 0],
    ["1.5y", 18, 0],
    ["-1y 2months", -14, 0],
    ["1month 12h", 1, 12 * 3_600_000],
    ["1.5months", 1, 15 * 86_400_000],
    ["30d", 0, 30 * 86_400_000],
  ])("counts the months of %s apart", (text, months, ms) => {
    expect(calendarDuration(text)).toEqual({ months, ms });
  });

  it("takes a month for 30 days and a year for 365 where only the length counts", () => {
    expect(parseDuration("1month")).toBe(30 * 86_400_000);
    expect(parseDuration("-1y")).toBe(-365 * 86_400_000);
  });
});
