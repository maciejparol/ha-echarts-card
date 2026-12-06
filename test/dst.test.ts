import { afterAll, describe, expect, it } from "vitest";
import { computeSpan } from "../src/span";

const zone = process.env.TZ;
process.env.TZ = "Europe/Warsaw";

describe("a window anchored to the calendar, over a change of clocks", () => {
  afterAll(() => {
    process.env.TZ = zone;
  });

  const autumn = new Date(2026, 9, 25, 12).getTime();
  const spring = new Date(2026, 2, 29, 12).getTime();

  it("runs from midnight to midnight on a 25-hour day", () => {
    expect(computeSpan(autumn, 86_400_000, { start: "day", offsetMs: 0 })).toEqual({
      start: new Date(2026, 9, 25).getTime(),
      end: new Date(2026, 9, 26).getTime(),
    });
  });

  it("runs from midnight to midnight on a 23-hour day, ending there too", () => {
    expect(computeSpan(spring, 86_400_000, { end: "day", offsetMs: 0 })).toEqual({
      start: new Date(2026, 2, 29).getTime(),
      end: new Date(2026, 2, 30).getTime(),
    });
  });

  it("moves to the same hours of the day before", () => {
    expect(
      computeSpan(new Date(2026, 9, 26, 12).getTime(), 86_400_000, {
        start: "day",
        offsetMs: -86_400_000,
      }),
    ).toEqual({
      start: new Date(2026, 9, 25).getTime(),
      end: new Date(2026, 9, 26).getTime(),
    });
  });

  it("keeps a rolling window exactly as long as asked", () => {
    const span = computeSpan(autumn, 86_400_000, { offsetMs: 0 });
    expect(span.end - span.start).toBe(86_400_000);
  });
});
