import { describe, expect, it } from "vitest";
import { normalizeConfig, withPreset } from "../src/config";
import { formatter } from "../src/format";
import { localizer } from "../src/localize";
import { formatPattern, unreadable } from "../src/pattern";
import { periodLabel, presetLabel, stepped } from "../src/range";
import { computeSpan } from "../src/span";
import type { Config, Preset } from "../src/types";
import { checkCard } from "../src/tools/check";
import { DAY, HOUR, NOW, fakeHass } from "./fixtures";

const TYPE = "custom:echarts-card";
const SERIES = [{ entity: "sensor.a" }];

const read = (range: unknown, rest: Record<string, unknown> = {}): Config =>
  normalizeConfig({ type: TYPE, series: SERIES, range_selector: range, ...rest });

const presetOf = (config: Config, name: string): Preset => {
  const preset = config.range?.presets.find((item) => item.name === name);
  if (!preset) throw new Error(`no preset ${name}`);
  return preset;
};

const shown = (config: Config, name: string): Config => {
  if (!config.range) throw new Error("no range_selector");
  return withPreset(config, config.range, presetOf(config, name));
};

const at = (...parts: [number, number, number?, number?, number?]): number => {
  const [year, month, day = 1, hour = 0, minute = 0] = parts;
  return new Date(year, month - 1, day, hour, minute).getTime();
};

describe("the presets of range_selector", () => {
  it("have defaults for what is left out", () => {
    expect(read({ presets: ["today", "last_7d"] }).range).toEqual({
      type: "buttons",
      position: "top",
      align: "end",
      first: "today",
      adapt: true,
      shared: false,
      navigation: undefined,
      presets: [{ name: "today" }, { name: "last_7d" }],
    });
    expect(read({ presets: ["today"], navigation: true }).range?.navigation).toEqual({
      step: undefined,
      showRange: true,
      max: 0,
    });
  });

  it("take the options of the arrows next to navigation, or under it", () => {
    const presets = ["last_7d"];
    const settings = { step: "1d", show_range: false, max: 2 };
    const flat = read({ presets, navigation: true, ...settings });
    expect(flat.range?.navigation).toMatchObject({ showRange: false, max: 2 });
    expect(flat.range).toEqual(read({ presets, navigation: settings }).range);
    expect(
      read({ presets, navigation: { step: "6h" }, ...settings }).range?.navigation,
    ).toEqual({ step: { months: 0, ms: 6 * HOUR }, showRange: false, max: 2 });
    expect(read({ presets, ...settings }).range?.navigation).toBeUndefined();
    expect(
      read({ presets, navigation: false, ...settings }).range?.navigation,
    ).toBeUndefined();
  });

  it("show no bar when there are none", () => {
    expect(read({ presets: [] }).range).toBeUndefined();
    expect(read(undefined).range).toBeUndefined();
  });

  it.each([
    ["today", at(2026, 12, 5), at(2026, 12, 6)],
    ["yesterday", at(2026, 12, 4), at(2026, 12, 5)],
    ["this_week", at(2026, 11, 30), at(2026, 12, 7)],
    ["last_week", at(2026, 11, 23), at(2026, 11, 30)],
    ["this_month", at(2026, 12), at(2027, 1)],
    ["last_month", at(2026, 11), at(2026, 12)],
    ["this_year", at(2026, 1), at(2027, 1)],
    ["last_year", at(2025, 1), at(2026, 1)],
    ["last_24h", NOW - DAY, NOW],
    ["last_1h30min", NOW - 1.5 * HOUR, NOW],
  ])("show %s", (name, start, end) => {
    const config = shown(
      read({ presets: [name] }, { graph_span: "3h", span: { offset: "-9d" } }),
      name,
    );
    expect(computeSpan(NOW, config.graphSpan, config.span)).toEqual({ start, end });
  });

  it.each([
    [{}, "needs a list of presets"],
    [{ presets: ["todya"] }, 'no preset "todya"'],
    [{ presets: ["last_0h"] }, 'no preset "last_0h"'],
    [{ presets: ["last_5x"] }, 'no preset "last_5x"'],
    [{ presets: [{ label: "A" }] }, "needs a name"],
    [{ presets: ["today", { name: "today" }] }, 'two presets named "today"'],
    [{ presets: ["today"], default: "week" }, 'default of range_selector is "week"'],
    [{ presets: ["today"], type: "tabs" }, "type of range_selector"],
    [{ presets: ["today"], navigation: { max: 1.5 } }, "navigation.max"],
    [{ presets: ["today"], navigation: { step: "-1d" } }, "navigation.step"],
    [{ presets: ["today"], navigation: true, max: -1 }, /^max of range_selector/],
    [{ presets: ["today"], navigation: true, step: "0h" }, /^step of range_selector/],
    [{ presets: [{ name: "a", range_label: "EVAL:(" }] }, "range_label of a"],
    [
      { presets: [{ name: "a", range_label: { YYYY: null } }] },
      'range_label of a must be text; put it in quotes, such as "{YYYY}"',
    ],
    [
      { presets: [{ name: "a", range_label: "Year {yyyy}" }] },
      "range_label of a: {yyyy} is not a date",
    ],
    [
      { presets: [{ name: "a", range_label: "Year {}" }] },
      "range_label of a: {} is not a date",
    ],
    [
      { presets: [{ name: "a", config: { graph_span: "5x" } }] },
      "range_selector, preset a: ",
    ],
    [
      { presets: [{ name: "a", config: { series: [{ entity: "sensor.b" }] } }] },
      "no series has the entity sensor.b",
    ],
    [{ presets: [{ name: "a", config: { series: [{ index: 3 }] } }] }, "index 3"],
    [
      { presets: [{ name: "a", config: { series: [{ color: "red" }] } }] },
      "needs the entity or the index",
    ],
  ])("say what is wrong in %j", (range, message) => {
    expect(() => read(range)).toThrow(message);
  });

  it("do not go with the Energy dashboard's date picker", () => {
    expect(() => read({ presets: ["today"] }, { energy_date_selection: true })).toThrow(
      "either range_selector or energy_date_selection",
    );
  });

  it("give series that group their data buckets to suit the period", () => {
    const config = read(
      { presets: ["last_6h", "today", "this_month", "this_year"] },
      {
        series: [
          { entity: "sensor.a", statistics: { type: "change", period: "hour" } },
          { entity: "sensor.b", group_by: { func: "max", duration: "10min" } },
          { entity: "sensor.c", group_by: { func: "raw" } },
          { entity: "sensor.d", type: "band" },
          { entity: "opower:energy" },
        ],
      },
    );
    const buckets = (name: string) =>
      shown(config, name).series.map(
        ({ statistics, groupBy }) => statistics?.period ?? groupBy?.duration,
      );
    const min5 = { months: 0, ms: 300_000 };
    expect(buckets("last_6h")).toEqual([
      "5minute",
      min5,
      undefined,
      "5minute",
      "5minute",
    ]);
    const hour = { months: 0, ms: HOUR };
    expect(buckets("today")).toEqual(["hour", hour, undefined, "hour", "hour"]);
    const day = { months: 0, ms: DAY };
    expect(buckets("this_month")).toEqual(["day", day, undefined, "day", "day"]);
    const month = { months: 1, ms: 0 };
    expect(buckets("this_year")).toEqual(["month", month, undefined, "month", "month"]);
    expect(shown(config, "today").series[0]?.statistics?.type).toBe("change");
    expect(shown(config, "today").series[1]?.groupBy?.func).toBe("max");
  });

  it("leave the buckets alone when told to, and in charts that need hours", () => {
    const series = [{ entity: "sensor.a", statistics: { period: "hour" } }];
    const own = read({ presets: ["this_year"], adapt_period: false }, { series });
    expect(shown(own, "this_year").series[0]?.statistics?.period).toBe("hour");
    const heat = read({ presets: ["this_year"] }, { series, chart_type: "heatmap" });
    expect(shown(heat, "this_year").series[0]?.statistics?.period).toBe("hour");
  });

  it("change the card's options, and each series in turn", () => {
    const config = read(
      {
        presets: [
          "today",
          {
            name: "this_year",
            config: {
              header: { title: "The year" },
              colors: ["red"],
              all_series_config: { type: "column", statistics: { period: "week" } },
              series: [
                { entity: "sensor.b", color: "#123456" },
                { index: 0, type: "area", show: { in_chart: false } },
              ],
            },
          },
        ],
      },
      {
        title: "Energy",
        colors: ["blue", "green"],
        header: { show_trend: false },
        all_series_config: { statistics: { type: "max" }, stroke_width: 4 },
        series: [
          { entity: "sensor.a", show: { pulse: false } },
          { entity: "sensor.b" },
        ],
      },
    );
    const year = shown(config, "this_year");
    expect(year.title).toBe("Energy");
    expect(year.header).toMatchObject({ title: "The year", showTrend: false });
    expect(year.colors).toEqual(["red"]);
    expect(year.series).toHaveLength(2);
    expect(year.series[0]).toMatchObject({
      type: "area",
      strokeWidth: 4,
      statistics: { type: "max", period: "week" },
      show: { in_chart: false, pulse: false },
    });
    expect(year.series[1]).toMatchObject({ type: "column", color: "#123456" });
    expect(shown(config, "today").series[0]).toMatchObject({ type: "line" });
  });

  it("need more than the entity for one that is there twice", () => {
    const series = [{ entity: "sensor.a" }, { entity: "sensor.a", attribute: "b" }];
    const change = (pick: object) =>
      read(
        { presets: [{ name: "x", config: { series: [{ ...pick, color: "red" }] } }] },
        { series },
      );
    expect(() => change({ entity: "sensor.a" })).toThrow("use index instead");
    const config = change({ entity: "sensor.a", attribute: "b" });
    expect(shown(config, "x").series.map(({ color }) => color)).toEqual([
      undefined,
      "red",
    ]);
  });

  it("wait for series that another card fills in", () => {
    const presets = [{ name: "x", config: { series: [{ entity: "sensor.a" }] } }];
    expect(() => read({ presets }, { series: [] })).not.toThrow();
  });
});

describe("going back and forth", () => {
  const window = (name: string, steps: number, now = NOW, navigation: unknown = true) =>
    stepped(shown(read({ presets: [name], navigation }), name), now, steps);

  it("moves by the calendar, whatever the length of a month", () => {
    const now = at(2026, 3, 31, 12);
    expect(window("this_month", -1, now)).toEqual({
      start: at(2026, 2),
      end: at(2026, 3),
    });
    expect(window("last_month", -1, now)).toEqual({
      start: at(2026, 1),
      end: at(2026, 2),
    });
    expect(window("this_week", -2)).toEqual({
      start: at(2026, 11, 16),
      end: at(2026, 11, 23),
    });
    expect(window("today", 1)).toEqual({
      start: at(2026, 12, 6),
      end: at(2026, 12, 7),
    });
  });

  it("moves a window that ends now by its length, or by a step", () => {
    expect(window("last_6h", -1)).toEqual({
      start: NOW - 12 * HOUR,
      end: NOW - 6 * HOUR,
    });
    expect(window("last_6h", -1, NOW, { step: "1h" })).toEqual({
      start: NOW - 7 * HOUR,
      end: NOW - HOUR,
    });
  });
});

describe("the texts of the bar", () => {
  const hass = (language: string) => {
    const base = fakeHass();
    return { ...base, language, locale: { ...base.locale, language } };
  };
  const label = (
    name: string,
    steps: number,
    language = "en",
    preset: Record<string, unknown> = {},
  ) => {
    const config = read({ presets: [{ name, ...preset }], navigation: true });
    const active = shown(config, name);
    const home = hass(language);
    return periodLabel({
      config: active,
      preset: presetOf(config, name),
      span: stepped(active, NOW, steps),
      now: NOW,
      steps,
      hass: home,
      fmt: formatter(home),
      t: localizer(language),
    }).replace(/\s/g, " ");
  };

  it("name whole days, weeks, months and years", () => {
    expect(label("today", 0)).toBe("Today");
    expect(label("today", -1)).toBe("Yesterday");
    expect(label("today", 1)).toBe("Tomorrow");
    expect(label("today", -2)).toBe("Thu, Dec 3");
    expect(label("today", -400)).toBe("Fri, Oct 31, 2025");
    expect(label("this_week", 0)).toBe("Nov 30 – Dec 6, 2026");
    expect(label("this_month", -1)).toBe("November 2026");
    expect(label("this_year", -1)).toBe("2025");
  });

  it("tell how long a window that ends now is, and its times when it has ended", () => {
    expect(label("last_24h", 0)).toBe("Last 24 hours");
    expect(label("last_1d", 0)).toBe("Last 24 hours");
    expect(label("last_7d", 0)).toBe("Last 7 days");
    expect(label("last_1h", 0)).toBe("Last 60 minutes");
    expect(label("last_1y", 0)).toBe("Last 12 months");
    expect(label("last_2y", 0)).toBe("Last 2 years");
    expect(label("last_1month", 0)).toBe("Nov 5 – Dec 5, 2026");
    expect(label("last_6h", -1)).toBe("Dec 5, 00:00 – 06:00");
    expect(label("last_7d", -1)).toBe("Nov 21 – 28, 2026");
  });

  it("speak the user's language", () => {
    expect(label("today", -1, "pl")).toBe("Wczoraj");
    expect(label("this_month", 0, "pl")).toBe("Grudzień 2026");
    expect(label("last_24h", 0, "pl")).toBe("Ostatnie 24 godziny");
    expect(label("last_7d", 0, "fr")).toBe("Depuis 7 jours");
    const names = ["today", "this_week", "this_month", "last_year", "last_7d", "Mine"];
    const buttons = (language: string) =>
      names.map((name) => presetLabel({ name }, hass(language)));
    expect(buttons("en")).toEqual([
      "Today",
      "Week",
      "Month",
      "Last year",
      "7d",
      "Mine",
    ]);
    expect(buttons("de").slice(0, 4)).toEqual([
      "Heute",
      "Woche",
      "Monat",
      "Letztes Jahr",
    ]);
    expect(presetLabel({ name: "today", label: "Now" }, hass("pl"))).toBe("Now");
  });

  it("take a pattern or code of one's own", () => {
    expect(label("this_week", 0, "en", { range_label: "[Week] W, YYYY" })).toBe(
      "Week 49, 2026",
    );
    expect(
      label("this_week", 0, "en", {
        range_label:
          "EVAL:(start, end) => [start.getDate(), end.getDate(), hass.language].join()",
      }),
    ).toBe("30,6,en");
  });

  it.each([
    ["Rok {YYYY}", "Rok 2026"],
    ["{YYYY}r.", "2026r."],
    ["MAMA a {YY}", "MAMA a 26"],
    ["Semaine {W}, {D MMMM YYYY}", "Semaine 32, 6 August 2026"],
    ["{YYYY-MM-DDTHH:mm}", "2026-08-06T15:04"],
    ["{[Week] W}", "Week 32"],
    ["[{Q}]", "[3]"],
  ])("read only what is in braces in %s", (pattern, text) => {
    expect(formatPattern(pattern, at(2026, 8, 6, 15, 4), "en")).toBe(text);
    expect(unreadable(pattern)).toBeUndefined();
  });

  it("read moment.js patterns", () => {
    const time = at(2026, 8, 6, 15, 4);
    expect(formatPattern("YYYY-MM-DD HH:mm", time, "en")).toBe("2026-08-06 15:04");
    expect(formatPattern("D MMM YY, h:mm a", time, "en")).toBe("6 Aug 26, 3:04 pm");
    expect(formatPattern("dddd, MMMM [Q]Q", time, "en")).toBe("Thursday, August Q3");
    expect(formatPattern("ddd M/D H A hh m", time, "en")).toBe("Thu 8/6 15 PM 03 4");
    expect(formatPattern("LL", time, "en")).toBe("August 6, 2026");
    expect(formatPattern("YYYYMMDD, HHmm", time, "en")).toBe("20260806, 1504");
    expect(formatPattern("YYYY-MM-DDTHH:mm", time, "en")).toBe("2026-08-06T15:04");
  });

  it.each([
    ["Année YY", "Année 26"],
    ["Anne\u0301e YY", "Anne\u0301e 26"],
    ["N° Semaine W", "N° Semaine 32"],
    ["Semaine du D MMMM", "Semaine du 6 August"],
    ["Rok YYYY", "Rok 2026"],
    ["Tydzień W", "Tydzień 32"],
    ["saltinbanque, Minute, HOUR, SALE", "saltinbanque, Minute, HOUR, SALE"],
    ["Cette semaine", "Cette semaine"],
    ["YYYY年M月D日", "2026年8月6日"],
    ["Неделя W, YYYYг.", "Неделя 32, 2026г."],
    ["[MAMA] YYYY", "MAMA 2026"],
    ["W[e] semaine", "32e semaine"],
  ])("leave the words in %s as they are", (pattern, text) => {
    expect(formatPattern(pattern, at(2026, 8, 6, 15, 4), "en")).toBe(text);
  });

  it.each([
    [at(2026, 1, 1), "01"],
    [at(2026, 8, 6), "32"],
    [at(2027, 1, 1), "53"],
    [at(2024, 12, 30), "01"],
  ])("number the weeks as ISO 8601 does", (time, week) => {
    expect(formatPattern("WW", time, "en")).toBe(week);
  });
});

describe("checking range_selector", () => {
  const check = (range: unknown, rest: Record<string, unknown> = {}) =>
    checkCard({ type: TYPE, series: SERIES, range_selector: range, ...rest }).map(
      ({ path, message }) => `${path.join(".")}: ${message}`,
    );

  it("accepts built-in presets next to ones with options", () => {
    expect(
      check({
        default: "this_week",
        navigation: { step: "1d", show_range: false, max: 2 },
        presets: [
          "today",
          "this_week",
          { name: "this_month", icon: "mdi:calendar-month" },
          { name: "this_year", config: { header: { title: "Energy this year" } } },
          {
            name: "Live",
            config: { series: [{ index: 0, show: { in_chart: false } }] },
          },
        ],
      }),
    ).toEqual([]);
  });

  it("finds mistakes in the bar and in a preset's options", () => {
    expect(check({ presets: ["todya"] })[0]).toContain("range_selector.presets.0");
    expect(check({ preset: ["today"] }).join()).toContain("Did you mean presets?");
    expect(
      check({ presets: [{ name: "a", config: { grap_span: "1h" } }] }).join(),
    ).toContain("Did you mean graph_span?");
    expect(check({ presets: ["today"], default: "week" })).toEqual([
      'range_selector: default of range_selector is "week"; use one of: today',
    ]);
  });
});
