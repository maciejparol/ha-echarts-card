import { describe, expect, it } from "vitest";
import { EXAMPLES } from "../demo/gallery";
import { normalizeConfig } from "../src/config";
import { fromForm, toForm, type Json } from "../src/form";

const TYPE = "custom:echarts-card";
const ENTITY = "sensor.a";

const card = (rest: Json = {}): Json => ({
  type: TYPE,
  series: [{ entity: ENTITY }],
  ...rest,
});

const edited = (config: Json, change: (shown: Json) => Json): Json => {
  const shown = toForm(config);
  return fromForm(config, shown, { ...shown, ...change(shown) });
};

const inRange = (config: Json, change: Json): unknown =>
  edited(config, (shown) => ({
    range_selector: { ...(shown.range_selector as Json), ...change },
  })).range_selector;

const inSeries = (series: Json, change: Json): unknown =>
  (
    edited(card({ series: [{ entity: ENTITY, ...series }] }), (shown) => ({
      series: [{ ...(shown.series as Json[])[0], ...change }],
    })).series as Json[]
  )[0];

describe("the form of the visual editor", () => {
  const configs = EXAMPLES.map((example): [string, Json] => [
    JSON.stringify(example.config.title ?? example.config.chart_type),
    { type: TYPE, ...example.config },
  ]);

  it.each(configs)("leaves %s as it is when nothing changes", (_, config) => {
    expect(fromForm(config, toForm(config), structuredClone(toForm(config)))).toBe(
      config,
    );
  });

  it.each(configs)("writes %s so that it draws the same", (_, config) => {
    const written = normalizeConfig(fromForm({}, {}, toForm(config)));
    const drawn = (read: object) =>
      JSON.stringify({ ...read, raw: undefined }, (key, value: unknown) =>
        key === "align" && value === "start" ? undefined : value,
      );
    expect(drawn(written)).toEqual(drawn(normalizeConfig(config)));
  });

  it.each(configs)("groups %s without changing it", (_, config) => {
    const grouped = toForm(config, { sections: true });
    expect(fromForm(config, grouped, structuredClone(grouped))).toBe(config);
    expect(fromForm(config, grouped, { ...grouped, title: "A" })).toEqual({
      ...config,
      title: "A",
    });
  });

  it("keeps what is not touched as it was written", () => {
    const config = card({
      chart_type: "pie",
      show: { zoom: true, legend: false },
      span: { start: "isoWeek" },
      series: [
        { entity: ENTITY, compare: "1d", stroke_dash: [8, 4], stack_group: "a" },
        { entity: "sensor.b", statistics: true, extend_to: false },
      ],
      range_selector: { presets: ["today"], navigation: { step: "1d" } },
    });
    expect(edited(config, () => ({ title: "New" }))).toEqual({
      ...config,
      title: "New",
    });
    expect(edited(config, () => ({ show: { zoom: "on", legend: true } })).show).toEqual(
      { zoom: true, legend: true },
    );
  });

  it("follows series that are moved, removed and added", () => {
    const config = card({
      series: [
        { entity: ENTITY, compare: "1d" },
        { entity: "sensor.b", statistics: true },
      ],
    });
    const order = (pick: (series: [Json, Json]) => Json[]): unknown =>
      edited(config, (shown) => ({ series: pick(shown.series as [Json, Json]) }))
        .series;
    const [first, second] = config.series as Json[];
    expect(order(([a, b]) => [b, a])).toEqual([second, first]);
    expect(order(([, b]) => [b])).toEqual([second]);
    expect(order((all) => [...all, { entity: "sensor.c", percentiles: "5" }])).toEqual([
      first,
      second,
      { entity: "sensor.c", percentiles: [5] },
    ]);
  });

  it("does not write into the configuration it is given", () => {
    const freeze = (value: unknown): unknown => {
      if (typeof value === "object" && value) Object.values(value).forEach(freeze);
      return Object.freeze(value);
    };
    const config = freeze(
      card({ range_selector: { presets: ["today"], navigation: { step: "1d" } } }),
    ) as Json;
    const result = edited(config, () => ({ title: "New" }));
    expect(Object.isFrozen(result)).toBe(false);
  });
});

describe("the arrows in the form", () => {
  const presets = ["today"];
  const settings = { step: "1d", show_range: false, max: 2 };
  const flat = card({ range_selector: { presets, navigation: true, ...settings } });
  const nested = card({ range_selector: { presets, navigation: settings } });

  it.each([
    ["next to navigation", flat],
    ["under navigation", nested],
  ])("keep their options %s when turned off and on again", (_, config) => {
    const off = inRange(config, { navigation: false });
    expect(off).toEqual({ presets, navigation: false, ...settings });
    expect(
      normalizeConfig(card({ range_selector: off })).range?.navigation,
    ).toBeUndefined();

    const back = inRange(card({ range_selector: off }), { navigation: true });
    expect(normalizeConfig(card({ range_selector: back })).range).toEqual(
      normalizeConfig(config).range,
    );
  });

  it("show the options written under navigation, and change them", () => {
    expect(toForm(nested).range_selector).toEqual({
      presets: [{ name: "today" }],
      navigation: true,
      ...settings,
    });
    expect(inRange(nested, { step: "6h" })).toEqual({
      presets,
      navigation: true,
      ...settings,
      step: "6h",
    });
  });

  it("stay as written when something else in the section changes", () => {
    expect(inRange(nested, { position: "bottom" })).toEqual({
      presets,
      navigation: settings,
      position: "bottom",
    });
  });

  it("give every preset a form, and leave the short ones short", () => {
    const year = { name: "this_year", label: "12 months" };
    const config = card({ range_selector: { presets: ["today", "last_7d", year] } });
    const shown = [{ name: "today" }, { name: "last_7d" }, year];
    expect(toForm(config).range_selector).toEqual({ presets: shown });
    expect(
      inRange(config, {
        presets: [shown[0], { ...shown[1], label: "1 s" }, year, { name: "last_14d" }],
      }),
    ).toEqual({
      presets: ["today", { name: "last_7d", label: "1 s" }, year, { name: "last_14d" }],
    });
  });
});

describe("options that can be written in more than one way", () => {
  it.each<[string, Json, Json, Json, Json]>([
    [
      "compare",
      { compare: "1d" },
      { compare: [{ offset: "1d" }] },
      { compare: [{ offset: "1d", name: "Yesterday" }] },
      { compare: [{ offset: "1d", name: "Yesterday" }] },
    ],
    [
      "stroke_dash",
      { stroke_dash: [8, 4] },
      { stroke_dash: "8, 4" },
      { stroke_dash: "2, 6" },
      { stroke_dash: [2, 6] },
    ],
    [
      "one stroke_dash",
      { stroke_dash: 5 },
      { stroke_dash: 5 },
      { stroke_dash: "6" },
      { stroke_dash: 6 },
    ],
    [
      "percentiles",
      { percentiles: [10, 90] },
      { percentiles: "10, 90" },
      { percentiles: "25 75" },
      { percentiles: [25, 75] },
    ],
    [
      "name",
      { name: [{ type: "area" }] },
      { name: '[{"type":"area"}]' },
      { name: '{"type":"device"}' },
      { name: { type: "device" } },
    ],
    [
      "a name in brackets",
      { name: "[1]" },
      { name: "[1]" },
      { name: "[2]" },
      { name: "[2]" },
    ],
    [
      "statistics",
      { statistics: true },
      { statistics: { align: "start" } },
      { statistics: { period: "day" } },
      { statistics: { period: "day" } },
    ],
    [
      "extend_to",
      { extend_to: false },
      { extend_to: "off" },
      { extend_to: "end" },
      { extend_to: "end" },
    ],
    [
      "show.extremas",
      { show: { extremas: true } },
      { show: { extremas: "on" } },
      { show: { extremas: "max" } },
      { show: { extremas: "max" } },
    ],
    [
      "show.header_stats",
      { show: { header_stats: "min" } },
      { show: { header_stats: ["min"] } },
      { show: { header_stats: ["min", "p95"] } },
      { show: { header_stats: ["min", "p95"] } },
    ],
    [
      "stack_group",
      { stack_group: "a" },
      { stack: "a" },
      { stack: "b" },
      { stack: "b" },
    ],
    [
      "a cleared stack_group",
      { stack_group: "a" },
      { stack: "a" },
      { stack: undefined },
      {},
    ],
    [
      "group_by",
      { group_by: { fill: null } },
      { group_by: { fill: "null" } },
      { group_by: { fill: "zero" } },
      { group_by: { fill: "zero" } },
    ],
  ])("shows and writes %s", (_, written, shown, change, result) => {
    const config = card({ series: [{ entity: ENTITY, ...written }] });
    expect((toForm(config).series as Json[])[0]).toEqual({ entity: ENTITY, ...shown });
    expect(inSeries(written, change)).toEqual({ entity: ENTITY, ...result });
  });

  it("shows the defaults of a mapping that is empty, and leaves it empty", () => {
    const series = { entity: ENTITY, statistics: {}, group_by: {} };
    expect(toForm(card({ series: [series] })).series).toEqual([
      { entity: ENTITY, statistics: { align: "start" }, group_by: { duration: "1h" } },
    ]);
    expect(inSeries({ statistics: {}, group_by: {} }, { unit: "W" })).toEqual({
      ...series,
      unit: "W",
    });
  });

  it("drops what the form leaves blank", () => {
    expect(
      inSeries({ statistics: true, unit: "W" }, { statistics: "", unit: "" }),
    ).toEqual({ entity: ENTITY });
  });

  it("writes a height in pixels as a number, and others as they are", () => {
    expect(edited(card(), () => ({ height: "300" })).height).toBe(300);
    expect(edited(card(), () => ({ height: "50vh" })).height).toBe("50vh");
  });

  it("takes mappings written in YAML, and actions, as they are", () => {
    const action = { action: "perform-action", data: { name: '{"a":1}' } };
    const echarts = { name: '{"a":1}', stroke_dash: "8, 4" };
    const colors = { on: "red", name: '{"a":1}' };
    expect(inSeries({}, { tap_action: action, echarts, state_colors: colors })).toEqual(
      { entity: ENTITY, tap_action: action, echarts, state_colors: colors },
    );
  });

  it("shows a configuration with mistakes instead of failing", () => {
    const broken = { type: TYPE, series: "sensor.a", range_selector: [], yaxis: null };
    expect(toForm(broken)).toEqual(broken);
    expect(toForm({ type: TYPE, series: ["sensor.a", null] }).series).toEqual([
      "sensor.a",
      null,
    ]);
  });

  describe("with the range of a gauge from an entity", () => {
    const source = { entity: "sensor.peak", transform: "return x * 1.2;" };
    const shownSeries = (series: Json) =>
      (toForm(card({ series: [{ entity: ENTITY, ...series }] })).series as Json[])[0];

    it("shows a number and an entity in fields of their own", () => {
      expect(shownSeries({ min: 5, max: source })).toEqual({
        entity: ENTITY,
        min: 5,
        max_entity: source,
      });
      expect(shownSeries({ min: "1.5", max: "sensor.peak" })).toEqual({
        entity: ENTITY,
        min: "1.5",
        max_entity: { entity: "sensor.peak" },
      });
    });

    it("keeps an entity as it was written when something else changes", () => {
      for (const max of ["sensor.peak", source]) {
        expect(inSeries({ max }, { min: 1 })).toEqual({ entity: ENTITY, max, min: 1 });
      }
    });

    it("writes what was filled in last", () => {
      const both = { entity: ENTITY, max: source };
      expect(inSeries({}, { max_entity: source })).toEqual(both);
      expect(inSeries({ max: 5 }, { max_entity: source })).toEqual(both);
      expect(inSeries({ max: source }, { max: 5 })).toEqual({ entity: ENTITY, max: 5 });
      expect(
        inSeries({ max: "sensor.peak" }, { max_entity: { ...source, attribute: "" } }),
      ).toEqual(both);
    });

    it("takes it out when the entity is cleared", () => {
      for (const max_entity of [undefined, {}, { ...source, entity: "" }]) {
        expect(inSeries({ max: source }, { max_entity })).toEqual({ entity: ENTITY });
        expect(inSeries({ max: 5 }, { max_entity })).toEqual({
          entity: ENTITY,
          max: 5,
        });
      }
    });
  });
});
