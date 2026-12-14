import { describe, expect, it } from "vitest";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import { bearing, gusts, sectorOf } from "../src/options/wind";
import { DAY, HOUR, NOW, buildContext, computed } from "./fixtures";

const START = NOW - DAY;

describe("bearing", () => {
  it("reads degrees and compass points", () => {
    expect(bearing(90)).toBe(90);
    expect(bearing(-90)).toBe(270);
    expect(bearing("370")).toBe(10);
    expect(bearing("ssw")).toBe(202.5);
    expect(bearing("calm")).toBeNull();
    expect(bearing("")).toBeNull();
    expect(bearing(null)).toBeNull();
  });

  it("puts bearings in the nearest of 16 sectors", () => {
    expect(sectorOf(0)).toBe(0);
    expect(sectorOf(11)).toBe(0);
    expect(sectorOf(12)).toBe(1);
    expect(sectorOf(355)).toBe(0);
    expect(sectorOf(270)).toBe(12);
  });
});

describe("gusts", () => {
  it("weighs each direction and speed by how long both held", () => {
    expect(
      gusts(
        [
          [0, 0],
          [30, 90],
        ],
        [
          [0, 5],
          [10, 20],
        ],
        60,
      ),
    ).toEqual([
      { sector: 0, speed: 5, ms: 10 },
      { sector: 0, speed: 20, ms: 20 },
      { sector: 4, speed: 20, ms: 30 },
    ]);
  });
});

describe("wind rose", () => {
  it("stacks the time from each direction by speed", () => {
    const option = buildOption(
      buildContext(
        {
          chart_type: "wind_rose",
          series: [
            { entity: "sensor.direction" },
            {
              entity: "sensor.speed",
              unit: "km/h",
              color_threshold: [
                { value: 0, color: "green", name: "Breeze" },
                { value: 20, color: "red", name: "Strong" },
              ],
            },
          ],
        },
        [
          computed([], {
            states: [
              { t: START, s: "N" },
              { t: START + 12 * HOUR, s: "E" },
            ],
          }),
          computed([
            [START, 10],
            [START + 18 * HOUR, 30],
          ]),
        ],
      ),
    );
    const series = option.series as Json[];
    expect(series.map((item) => item.name)).toEqual(["Breeze", "Strong"]);
    const shares = series.map((item) =>
      (item.data as { value: number }[]).map((cell) => cell.value),
    );
    expect(shares[0]?.[0]).toBe(0.5);
    expect(shares[0]?.[4]).toBe(0.25);
    expect(shares[1]?.[4]).toBe(0.25);
    expect((option.angleAxis as Json).data).toHaveLength(16);
  });

  it("leaves out the scale labels that the bars next to the scale would cover", () => {
    const scale = (points: [number, number][]) => {
      const option = buildOption(
        buildContext({ chart_type: "wind_rose", series: [{ entity: "sensor.d" }] }, [
          computed(points),
        ]),
      );
      const label = (option.radiusAxis as Json).axisLabel as {
        formatter: (value: number) => string;
        verticalAlign: string;
      };
      expect(label.verticalAlign).toBe("top");
      return (values: number[]) => values.map(label.formatter);
    };
    const north = scale([
      [START, 0],
      [START + 12 * HOUR, 90],
    ]);
    expect(north([0, 0.2, 0.5, 0.6])).toEqual(["", "", "", "60%"]);
    const northWest = scale([
      [START, 0],
      [START + 2.4 * HOUR, 315],
      [START + 7.2 * HOUR, 90],
    ]);
    expect(northWest([0.2, 0.3, 0.4])).toEqual(["", "30%", "40%"]);
  });

  it("counts directions alone without a speed", () => {
    const option = buildOption(
      buildContext({ chart_type: "wind_rose", series: [{ entity: "sensor.d" }] }, [
        computed([
          [START, 180],
          [START + 6 * HOUR, 180],
        ]),
      ]),
    );
    const [only] = option.series as Json[];
    expect((only?.data as { value: number }[])[8]?.value).toBe(1);
  });
});
