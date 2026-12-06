import { describe, expect, it } from "vitest";
import { fitLabels, textWidth } from "../src/labels";

const option = (show = true) => ({
  series: [
    { id: "narrow", label: { show }, fitLabel: { span: 0.1, width: 40 } },
    { id: "wide", label: { show }, fitLabel: { span: 0.5, width: 40 } },
    { id: "plain", label: { show } },
  ],
});
const across = (pixels: number) => (value: number) => value * pixels;

describe("labels that have to fit their bars", () => {
  it("hides a label wider than its bar and says which ones changed", () => {
    const fitted = option();
    expect(fitLabels(fitted, across(300))).toEqual([
      { id: "narrow", label: { show: false } },
    ]);
    expect(fitted.series.map((series) => series.label.show)).toEqual([
      false,
      true,
      true,
    ]);
    expect(fitLabels(fitted, across(300))).toEqual([]);
  });

  it("shows it again once the bar is wide enough", () => {
    const fitted = option(false);
    expect(fitLabels(fitted, across(500))).toEqual([
      { id: "narrow", label: { show: true } },
      { id: "wide", label: { show: true } },
    ]);
  });

  it("leaves the labels alone while the chart has no axis to measure", () => {
    const fitted = option();
    expect(fitLabels(fitted, () => undefined)).toEqual([]);
    expect(fitted).toEqual(option());
  });

  it("measures longer text as wider", () => {
    expect(textWidth("88.5%", "11px sans-serif")).toBeGreaterThan(
      textWidth("5%", "11px sans-serif"),
    );
  });
});
