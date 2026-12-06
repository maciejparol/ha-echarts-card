import { describe, expect, it } from "vitest";
import { optionalDuration, parseDuration } from "../src/duration";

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
    expect(optionalDuration(undefined)).toBeUndefined();
    expect(optionalDuration("1min")).toBe(60_000);
  });
});
