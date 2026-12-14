import { describe, expect, it } from "vitest";
import { textWidth } from "../src/labels";
import { fitRings } from "../src/rings";

interface Ring {
  name: string;
  value: number;
  label?: { rotate?: string; width?: number; show?: boolean; color?: string };
  children?: Ring[];
}

const sunburst = (data: Ring[], label: Record<string, unknown> = {}) => ({
  title: { text: "2,250 kWh", textStyle: { fontSize: 16, color: "#222" } },
  series: [
    {
      id: "sunburst",
      type: "sunburst",
      radius: ["24%", "94%"],
      label: { rotate: "radial", fontSize: 11, ...label },
      data,
    },
  ],
});

const house = (): Ring[] => [
  {
    name: "House",
    value: 1000,
    label: { color: "#fff" },
    children: [
      { name: "Ground floor", value: 940 },
      { name: "Bedroom number one", value: 60 },
    ],
  },
];

const fitted = (size: number, data = house()) => {
  const option = fitRings(sunburst(data), size, size);
  const [root] = option.series[0]?.data ?? [];
  return { option, root, children: root?.children ?? [] };
};

describe("names that have to fit their rings", () => {
  it("runs a name along its ring when it fits there whole", () => {
    const { root, children } = fitted(400);
    expect(root?.label).toMatchObject({ rotate: "tangential", color: "#fff" });
    expect(children[0]?.label?.rotate).toBe("tangential");
    expect(children[0]?.label?.width).toBeGreaterThan(
      textWidth("Ground floor", "11px sans-serif"),
    );
    expect(children[0]?.label).not.toHaveProperty("show");
  });

  it("shortens a name longer than its part of the ring", () => {
    const [, bedroom] = fitted(400).children;
    expect(bedroom?.label?.rotate).toBe("radial");
    expect(bedroom?.label?.width).toBeLessThan(
      textWidth("Bedroom number one", "11px sans-serif"),
    );
    expect(bedroom?.label).not.toHaveProperty("show");
  });

  it("leaves a name out when there is no room for a few letters", () => {
    const [, bedroom] = fitted(120).children;
    expect(bedroom?.label?.show).toBe(false);
  });

  it("makes the total smaller only when it does not fit the middle", () => {
    expect(fitted(900).option.title.textStyle).toEqual({ fontSize: 16, color: "#222" });
    const { fontSize, color } = fitted(260).option.title.textStyle;
    expect(fontSize).toBeLessThan(16);
    expect(fontSize).toBeGreaterThanOrEqual(9);
    expect(color).toBe("#222");
  });

  it("leaves other charts and labels set by hand alone", () => {
    const bars = { series: [{ type: "bar", data: [1, 2] }] };
    expect(fitRings(bars, 400, 400)).toBe(bars);
    for (const label of [{ rotate: "tangential" }, { rotate: 0 }, { width: 40 }]) {
      const option = sunburst(house(), label);
      expect(fitRings(option, 400, 400)).toBe(option);
    }
    const empty = sunburst([]);
    expect(fitRings(empty, 400, 400)).toBe(empty);
  });
});
