import { describe, expect, it } from "vitest";
import { normalizeConfig } from "../src/config";
import { joinBands } from "../src/data/bands";
import { computeSeries, loadSeries, type Source } from "../src/data/series";
import type { Json } from "../src/options/common";
import { buildTimeseries } from "../src/options/timeseries";
import type { Point } from "../src/types";
import { DAY, HOUR, NOW, buildContext, computed, entity, fakeHass } from "./fixtures";

const read = (series: Json, rest: Json = {}) =>
  normalizeConfig({
    type: "custom:echarts-card",
    series: [{ entity: "sensor.a", ...series }],
    ...rest,
  });

const at = (list: [number, number | null][]): Point[] =>
  list.map(([hour, value]) => [NOW + hour * HOUR, value]);

const joined = (lower: Point[], upper: Point[], series: Json = {}) => {
  const config = read({ upper: "sensor.b", ...series });
  const [band] = joinBands(config, [computed(lower), computed(upper)]);
  const list = (points: readonly Point[] = []) =>
    points.map(([time, value]) => [(time - NOW) / HOUR, value]);
  return { low: list(band?.points), high: list(band?.upper), value: band?.value };
};

describe("a band between two entities", () => {
  it("is a band by itself, with the other entity as a series out of sight", () => {
    const { series } = read({
      upper: "sensor.b",
      transform: "return x;",
      offset: "-1d",
    });
    expect(series.map(({ type, role, entity: id }) => [type, role, id])).toEqual([
      ["band", undefined, "sensor.a"],
      ["line", "upper", "sensor.b"],
    ]);
    expect(series[1]).toMatchObject({
      index: 1,
      id: "s1",
      upperOf: 0,
      offset: series[0]?.offset,
      show: { in_chart: false, in_header: false, in_legend: false },
    });
    expect(series[1]?.transform).toBeDefined();
    expect(series[0]?.statistics).toBeUndefined();
    expect(read({ type: "band" }).series[0]?.statistics).toEqual({});
  });

  it("takes another attribute of the same entity", () => {
    const { series } = read({ attribute: "low", upper: { attribute: "high" } });
    expect(series.map((item) => [item.entity, item.attribute])).toEqual([
      ["sensor.a", "low"],
      ["sensor.a", "high"],
    ]);
  });

  it("takes an empty form as no band", () => {
    for (const upper of ["", {}, { entity: "", attribute: "" }]) {
      expect(read({ upper }).series.map(({ type }) => type)).toEqual(["line"]);
    }
  });

  it("does not go with other types and sources", () => {
    expect(() => read({ upper: "sensor.b", type: "column" })).toThrow(/type: band/);
    const data_generator = "return [];";
    expect(() => read({ upper: "sensor.b", data_generator })).toThrow(/data_generator/);
  });

  it("has both edges at every moment either changed", () => {
    const lower = at([
      [0, 0],
      [4, 4],
    ]);
    const upper = at([
      [1, 10],
      [2, 12],
      [4, 12],
    ]);
    expect(joined(lower, upper)).toEqual({
      low: [
        [0, null],
        [1, 1],
        [2, 2],
        [4, 4],
      ],
      high: [
        [0, null],
        [1, 10],
        [2, 12],
        [4, 12],
      ],
      value: 12,
    });
    expect(joined(lower, upper, { curve: "stepline" }).low).toEqual([
      [0, null],
      [1, 0],
      [2, 0],
      [4, 4],
    ]);
  });

  it("covers what is between them, whichever is higher", () => {
    const { low, high } = joined(
      at([
        [0, 1],
        [2, 9],
      ]),
      at([
        [0, 5],
        [2, 5],
      ]),
    );
    expect(low).toEqual([
      [0, 1],
      [2, 5],
    ]);
    expect(high).toEqual([
      [0, 5],
      [2, 9],
    ]);
  });

  it("leaves a gap where one has none, and keeps peaks of many points", () => {
    expect(
      joined(
        at([
          [0, 1],
          [1, null],
          [2, 1],
        ]),
        at([
          [0, 2],
          [2, 2],
        ]),
      ).low,
    ).toEqual([
      [0, 1],
      [1, null],
      [2, 1],
    ]);
    const many = Array.from({ length: 9000 }, (_, index): Point => [
      NOW + index,
      index === 4321 ? -7 : 0,
    ]);
    const { low } = joined(
      many,
      at([
        [0, 5],
        [1, 5],
      ]),
    );
    expect(low.length).toBeLessThan(1600);
    expect(Math.min(...low.map(([, value]) => value ?? 0))).toBe(-7);
  });

  it("reads the history of both, not their statistics", async () => {
    const { series } = read({ upper: "sensor.b" });
    const hass = fakeHass(
      [entity("sensor.a", "1"), entity("sensor.b", "2")],
      (message) =>
        Promise.resolve(
          Object.fromEntries(
            (message.entity_ids as string[]).map((id) => [
              id,
              [{ s: id === "sensor.a" ? "1" : "2", lu: (NOW - HOUR) / 1000 }],
            ]),
          ),
        ),
    );
    const span = { start: NOW - DAY, end: NOW };
    const sources: Source[] = await Promise.all(
      series.map((item) => loadSeries(hass, item, span, "line")),
    );
    expect(sources.map(({ kind }) => kind)).toEqual(["history", "history"]);
    const context = { hass, ...span, now: NOW, chartType: "line" as const };
    const results = series.map((item, index) =>
      computeSeries(item, sources[index] ?? { kind: "state" }, context),
    );
    const [band] = joinBands(read({ upper: "sensor.b" }), results);
    expect(band?.points.at(-1)).toEqual([NOW, 1]);
    expect(band?.upper?.at(-1)).toEqual([NOW, 2]);
  });
});

describe("a series hidden at first", () => {
  const option = (raw: Json) =>
    buildTimeseries(
      buildContext({ series: [{ entity: "sensor.a", name: "A", ...raw }] }, [
        computed(
          at([
            [-1, 1],
            [0, 2],
          ]),
        ),
      ]),
    ).legend as Json;

  it("is off in a legend that shows even for one", () => {
    expect(option({ show: { hidden_by_default: true } })).toMatchObject({
      show: true,
      selected: { A: false },
    });
    expect(option({})).toMatchObject({ show: false, selected: {} });
  });
});
