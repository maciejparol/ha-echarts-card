import { describe, expect, it } from "vitest";
import { boxesOf } from "../src/data/aggregate";
import { formatter } from "../src/format";
import { firstWeekday } from "../src/ha";
import { formatPattern } from "../src/pattern";
import { addUnits, computeSpan, startOf } from "../src/span";
import { DAY, fakeHass } from "./fixtures";

const at = (day: number) => new Date(2026, 11, day).getTime();
const NONE = { months: 0, ms: 0 };
const WEEK = { months: 0, ms: 7 * DAY };

const hassOf = (language: string, first_weekday?: string) => ({
  ...fakeHass(),
  locale: { language, first_weekday },
});

describe("the first day of the week", () => {
  it("is the one of the profile, or of its language", () => {
    expect(firstWeekday(hassOf("en", "monday"))).toBe(1);
    expect(firstWeekday(hassOf("pl", "saturday"))).toBe(6);
    expect(firstWeekday(hassOf("en", "language"))).toBe(0);
    expect(firstWeekday(hassOf("en-GB"))).toBe(1);
    expect(firstWeekday(hassOf("pl", "language"))).toBe(1);
    expect(firstWeekday(undefined)).toBe(1);
    expect(firstWeekday(hassOf("not a language"))).toBe(1);
  });

  it("starts a window of a week, except an ISO week", () => {
    const now = at(9) + DAY / 2;
    const span = (unit: "week" | "isoWeek", first: number) =>
      computeSpan(now, WEEK, { start: unit, offset: NONE }, first);
    expect(span("week", 0)).toEqual({ start: at(6), end: at(13) });
    expect(span("week", 1)).toEqual({ start: at(7), end: at(14) });
    expect(span("week", 6)).toEqual({ start: at(5), end: at(12) });
    expect(span("isoWeek", 0)).toEqual({ start: at(7), end: at(14) });
    expect(startOf(at(6), "week", 0)).toBe(at(6));
    expect(startOf(at(6), "week")).toBe(addUnits(at(7), "day", -7));
  });

  it("numbers a week by its Thursday", () => {
    expect(formatPattern("{W}", at(6), "en", 0)).toBe("50");
    expect(formatPattern("{W}", at(6), "en")).toBe("49");
    expect(formatPattern("{W}", at(7), "en")).toBe("50");
  });

  it("names a whole week by its days", () => {
    const fmt = formatter(hassOf("en", "sunday"));
    expect(fmt.period({ start: at(6), end: at(13) }, at(9))).toContain("6");
  });

  it("starts the boxes of a week", () => {
    const [box] = boxesOf([[at(9), 1]], WEEK, 0, 0);
    expect(box).toMatchObject({ start: at(6), end: at(13) });
  });
});
