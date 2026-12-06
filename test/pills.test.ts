import { describe, expect, it } from "vitest";
import { fitPills, pillLabel, pillOf, placePill, type Pill } from "../src/pills";

const WIDTH = 400;
const HEIGHT = 200;
const inside = (x: number, y: number) => x >= 0 && x <= WIDTH && y >= 0 && y <= HEIGHT;
const max: Pill = { extreme: "max", width: 60, height: 20 };
const min: Pill = { extreme: "min", width: 60, height: 20 };
const place = (pill: Pill, x: number, y: number) => {
  const { position, align, verticalAlign } = placePill(pill, [x, y], inside);
  return [position, align, verticalAlign];
};

describe("placing the pills of the extremes", () => {
  it("puts the highest value above its point and the lowest below", () => {
    expect(place(max, 200, 100)).toEqual(["top", "center", "bottom"]);
    expect(place(min, 200, 100)).toEqual(["bottom", "center", "top"]);
  });

  it("keeps a pill near a side inside the plot", () => {
    expect(place(max, 395, 100)).toEqual(["top", "right", "bottom"]);
    expect(place(max, 5, 100)).toEqual(["top", "left", "bottom"]);
    expect(place(min, 395, 100)).toEqual(["bottom", "right", "top"]);
  });

  it("moves a pill beside its point when there is no room above or below", () => {
    expect(place(max, 200, 25)).toEqual(["right", "left", "middle"]);
    expect(place(min, 200, 180)).toEqual(["right", "left", "middle"]);
    expect(place(min, 380, 180)).toEqual(["left", "right", "middle"]);
  });

  it("hangs a pill from a point on the top edge and stands it on one on the bottom", () => {
    expect(place(max, 200, 2)).toEqual(["right", "left", "top"]);
    expect(place(min, 200, 198)).toEqual(["right", "left", "bottom"]);
    expect(place(min, 395, 198)).toEqual(["left", "right", "bottom"]);
  });

  it("falls back to the usual place when nothing fits", () => {
    expect(placePill(max, [10, 10], () => false)).toEqual(pillLabel("max"));
  });

  it("sizes a pill by its text", () => {
    const short = pillOf("max", "9 W", "sans-serif");
    const long = pillOf("max", "12,345 kWh", "sans-serif");
    expect(long.width).toBeGreaterThan(short.width);
    expect(short.height).toBe(20);
  });
});

describe("fitting the pills to the drawn chart", () => {
  const option = () => ({
    series: [
      {
        id: "line",
        markPoint: {
          data: [{ coord: [1, 2], value: 2, pill: max, label: pillLabel("max") }],
        },
      },
      { id: "plain", markPoint: { data: [{ type: "max" }] } },
      { id: "gauge" },
    ],
  });

  it("returns the series whose pills moved, with every pill of them", () => {
    const fitted = option();
    const patch = fitPills(fitted, { toPixel: () => [398, 100], inside });
    expect(patch).toEqual([
      {
        id: "line",
        markPoint: {
          data: [
            {
              coord: [1, 2],
              value: 2,
              pill: max,
              label: {
                position: "top",
                distance: 8,
                align: "right",
                verticalAlign: "bottom",
              },
            },
          ],
        },
      },
    ]);
    expect(fitPills(fitted, { toPixel: () => [398, 100], inside })).toEqual([]);
  });

  it("leaves the pills alone while the chart has not drawn them", () => {
    const fitted = option();
    expect(fitPills(fitted, { toPixel: () => undefined, inside })).toEqual([]);
    expect(fitted).toEqual(option());
  });
});
