import { describe, expect, it } from "vitest";
import { normalizeConfig } from "../src/config";
import { statisticsFor } from "../src/data/series";
import { formatter } from "../src/format";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import { DAY, HOUR, NOW, buildContext, computed, fakeHass } from "./fixtures";

const START = NOW - DAY;

const config = (raw: Record<string, unknown>) =>
  normalizeConfig({ type: "custom:echarts-card", ...raw });

describe("compare", () => {
  it("adds the same series from earlier, after the others", () => {
    const { series } = config({
      series: [
        { entity: "sensor.power", type: "area", compare: "1d", stack: "a" },
        { entity: "sensor.solar" },
        {
          entity: "sensor.energy",
          type: "column",
          compare: { offset: "-1w", name: "Last week", color: "red" },
        },
      ],
    });
    expect(
      series.map((item) => [item.id, item.entity, item.role, item.compareOf]),
    ).toEqual([
      ["s0", "sensor.power", undefined, undefined],
      ["s1", "sensor.solar", undefined, undefined],
      ["s2", "sensor.energy", undefined, undefined],
      ["s3", "sensor.power", "compare", 0],
      ["s4", "sensor.energy", "compare", 2],
    ]);
    const [, , , power, energy] = series;
    expect(power).toMatchObject({
      offset: { months: 0, ms: -DAY },
      stack: undefined,
      name: undefined,
    });
    expect(power?.show).toMatchObject({
      in_header: false,
      pulse: false,
      extremas: false,
    });
    expect(energy).toMatchObject({
      offset: { months: 0, ms: -7 * DAY },
      name: "Last week",
      color: "red",
    });
    expect(power && statisticsFor(power, fakeHass(), "line")).toBeUndefined();
  });

  it("goes back by whole months, on top of an offset", () => {
    const { series } = config({
      series: [{ entity: "sensor.power", offset: "-1d", compare: "1month" }],
    });
    expect(series[1]?.offset).toEqual({ months: -1, ms: -DAY });
    expect(series[1]?.compare?.duration).toEqual({ months: 1, ms: 0 });
  });

  it("keeps to charts over time, and needs a length", () => {
    expect(
      config({ chart_type: "pie", series: [{ entity: "sensor.a", compare: "1d" }] })
        .series,
    ).toHaveLength(1);
    expect(() => config({ series: [{ entity: "sensor.a", compare: "0d" }] })).toThrow(
      /compare/,
    );
    expect(() =>
      config({ series: [{ entity: "sensor.a", compare: { name: "Then" } }] }),
    ).toThrow("compare of sensor.a needs an offset, such as 1d");
  });

  it("says how long ago in the user's language", () => {
    const en = formatter(fakeHass());
    expect(en.ago({ months: 0, ms: DAY })).toBe("yesterday");
    expect(en.ago({ months: 0, ms: 7 * DAY })).toBe("last week");
    expect(en.ago({ months: 0, ms: 2 * HOUR })).toBe("2 hours ago");
    expect(en.ago({ months: 0, ms: 36 * HOUR })).toBe("36 hours ago");
    expect(en.ago({ months: 1, ms: 0 })).toBe("last month");
    expect(en.ago({ months: 18, ms: 0 })).toBe("18 months ago");
    expect(en.ago({ months: 24, ms: 0 })).toBe("2 years ago");
    expect(en.ago({ months: 0, ms: 30 * DAY })).toBe("30 days ago");
    const pl = formatter({ ...fakeHass(), locale: { language: "pl" } });
    expect(pl.ago({ months: 0, ms: DAY })).toBe("wczoraj");
  });

  it("writes durations with the user's language's units", () => {
    expect(formatter(fakeHass()).duration(DAY + 2 * HOUR + 60_000)).toBe("1d 2h 1m");
    const de = formatter({ ...fakeHass(), locale: { language: "de" } });
    expect(de.duration(30 * 60_000)).toBe("30 Min.");
  });

  it("draws columns from earlier as a dashed step over each column", () => {
    const today = computed([
      [START, 1],
      [START + HOUR, 2],
    ]);
    const earlier = computed([
      [START, 3],
      [START + HOUR, 1],
      [START + 2 * HOUR, 4],
    ]);
    const context = buildContext(
      {
        series: [
          {
            entity: "sensor.energy",
            name: "Today",
            type: "column",
            compare: { offset: "1d", name: "Yesterday" },
          },
        ],
      },
      [today, earlier],
    );
    const option = buildOption(context);
    const ghost = (option.series as Json[]).find((item) => item.id === "s1");
    expect(ghost).toMatchObject({ type: "line", step: "middle", z: 2 });
    expect(ghost?.data).toEqual([
      [START - HOUR / 2, 3],
      [START, 3],
      [START + HOUR, 1],
      [START + 2 * HOUR, 4],
      [START + 2.5 * HOUR, 4],
    ]);
    expect((ghost?.lineStyle as Json).type).toEqual([5, 4]);
    expect((option.legend as Json).data).toEqual([
      "Today",
      { name: "Yesterday", itemStyle: { opacity: 0.45 } },
    ]);
  });

  it("tells the change in the tooltip while there is a value to compare", () => {
    const today = computed([
      [START, 100],
      [START + HOUR, 120],
    ]);
    const earlier = computed([
      [START, 80],
      [START + HOUR, 100],
      [START + 2 * HOUR, 90],
    ]);
    const context = buildContext(
      {
        series: [
          {
            entity: "sensor.power",
            name: "Today",
            unit: "W",
            compare: { offset: "1d", name: "Yesterday" },
          },
        ],
      },
      [today, earlier],
    );
    const tooltip = (buildOption(context).tooltip as Json).formatter as (
      params: Json[],
    ) => string;
    const text = (html: string) =>
      html
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    expect(
      text(
        tooltip([
          { seriesId: "s0", axisValue: START + HOUR, value: [START + HOUR, 120] },
          { seriesId: "s1", axisValue: START + HOUR, value: [START + HOUR, 100] },
        ]),
      ),
    ).toContain("Yesterday 100 W Change ▲ 20 W · 20%");
    expect(
      text(
        tooltip([
          { seriesId: "s0", axisValue: START + 2 * HOUR, value: [START + HOUR, 120] },
          {
            seriesId: "s1",
            axisValue: START + 2 * HOUR,
            value: [START + 2 * HOUR, 90],
          },
        ]),
      ),
    ).not.toContain("Change");
  });
});
