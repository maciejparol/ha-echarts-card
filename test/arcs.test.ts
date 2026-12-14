import { SunburstChart } from "echarts/charts";
import { init, use } from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { afterEach, describe, expect, it } from "vitest";
import { bend, canBend, createArcs, shorten } from "../src/arcs";
import { fitRings } from "../src/rings";

use([SunburstChart, SVGRenderer]);

const font = "11px sans-serif";
const ring = { cx: 100, cy: 100, r0: 40, r: 60 };
const at = (degrees: number) => ({
  ...ring,
  startAngle: ((degrees - 60) * Math.PI) / 180,
  endAngle: ((degrees + 60) * Math.PI) / 180,
});

describe("names bent along a ring", () => {
  it("curve down at the top and up at the bottom, read from the left", () => {
    const top = bend({ text: "House", font }, at(-90));
    const bottom = bend({ text: "House", font }, at(90));
    for (const letters of [top, bottom]) {
      expect(letters.map(({ text }) => text).join("")).toBe("House");
      const across = letters.map(({ x }) => x);
      expect(across).toEqual([...across].sort((a, b) => a - b));
      for (const { x, y } of letters)
        expect(Math.hypot(x - 100, y - 100)).toBeCloseTo(50);
    }
    expect(top[2]?.rotation).toBeCloseTo(0);
    expect(bottom[2]?.rotation).toBeCloseTo(0);
    expect(top[0]?.y).toBeGreaterThan(top[2]?.y ?? Infinity);
    expect(bottom[0]?.y).toBeLessThan(bottom[2]?.y ?? 0);
  });

  it("are left straight when their letters join", () => {
    expect(["Łazienka", "Гостиная", "キッチン", "Pokój 2 🛋️"].every(canBend)).toBe(
      true,
    );
    expect(["مغسلة", "रसोई", "Salon مطبخ"].some(canBend)).toBe(false);
  });

  it("are shortened to their room", () => {
    expect(shorten("Kitchen", 49, font)).toBe("Kitchen");
    expect(shorten("Living room", 56, font)).toBe("Living…");
    expect(shorten("Kitchen", 5, font)).toBe("");
  });
});

describe("names drawn over a sunburst", () => {
  const chart = init(null, null, {
    renderer: "svg",
    ssr: true,
    width: 400,
    height: 400,
  });
  const arcs = createArcs(chart);
  const draw = (name: string) => {
    const option = {
      animation: false,
      series: [
        {
          id: "sunburst",
          type: "sunburst",
          radius: ["24%", "94%"],
          label: { rotate: "radial", fontSize: 11 },
          data: [{ name, value: 10, label: { color: "#123456" } }],
        },
      ],
    };
    chart.setOption(fitRings(option, 400, 400));
    arcs.draw();
    const letters = chart.renderToSVGString().matchAll(/<text[^>]*>([^<]*)<\/text>/g);
    return Array.from(letters, ([, letter]) => letter);
  };

  afterEach(() => {
    chart.clear();
  });

  it("take the place of the straight ones, letter by letter", () => {
    expect(draw("Hall")).toEqual(["H", "a", "l", "l"]);
    expect(chart.renderToSVGString()).toContain("#123456");
    expect(draw("Den")).toEqual(["D", "e", "n"]);
  });

  it("stay away when the name is drawn straight", () => {
    draw("Hall");
    expect(draw("مطبخ")).toEqual(["مطبخ"]);
  });
});
