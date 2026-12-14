import { describe, expect, it } from "vitest";
import { textWidth } from "../src/labels";
import { fitRings } from "../src/rings";

interface Ring {
  name: string;
  value: number;
  label?: { rotate?: string; width?: number; show?: boolean; color?: string };
  arc?: { text: string; font: string; color?: string };
  emphasis?: { label: { show: boolean } };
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
  it("bends a name along its ring in place of the label of ECharts", () => {
    const { root, children } = fitted(400);
    expect(root?.arc).toEqual({
      text: "House",
      font: "normal 11px sans-serif",
      color: "#fff",
    });
    expect(root?.label).toEqual({ color: "#fff", show: false });
    expect(root?.emphasis).toEqual({ label: { show: false } });
    expect(children[0]?.arc?.text).toBe("Ground floor");
    const narrow = fitted(200, [
      { name: "Ground floor", value: 22 },
      { name: "Garden", value: 78 },
    ]);
    expect(narrow.root?.arc?.text).toBe("Ground fl…");
  });

  it("keeps a name with joined letters straight along its ring", () => {
    const { root } = fitted(400, [{ name: "مطبخ", value: 10 }]);
    expect(root?.arc).toBeUndefined();
    expect(root?.label?.rotate).toBe("tangential");
    expect(root?.label?.width).toBeGreaterThan(textWidth("مطبخ", "11px sans-serif"));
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
    expect(bedroom?.emphasis?.label.show).toBe(false);
    expect(bedroom?.arc).toBeUndefined();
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
    const own = [
      { rotate: "tangential" },
      { rotate: 0 },
      { width: 40 },
      { formatter: "{b}: {c}" },
    ];
    for (const label of own) {
      const option = sunburst(house(), label);
      expect(fitRings(option, 400, 400)).toBe(option);
    }
    const empty = sunburst([]);
    expect(fitRings(empty, 400, 400)).toBe(empty);
  });
});
