import { describe, expect, it } from "vitest";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import { DAY, NOW, buildContext, computed } from "./fixtures";

const recent = computed([
  [NOW - DAY, 1],
  [NOW, 2],
]);

describe("reduced motion", () => {
  it("keeps the chart still: no animation, no ripples, no gliding tooltip", () => {
    const moving = buildOption(
      buildContext({ series: [{ entity: "sensor.a" }] }, [recent]),
    );
    const still = buildOption({
      ...buildContext({ series: [{ entity: "sensor.a" }] }, [recent]),
      still: true,
    });
    const pulse = (option: Json) =>
      (option.series as Json[]).find((item) => item.id === "s0-pulse");

    expect(moving.animation).toBe(true);
    expect(pulse(moving)?.type).toBe("effectScatter");
    expect(still.animation).toBe(false);
    expect(pulse(still)).toMatchObject({ type: "scatter", rippleEffect: undefined });
    expect((still.tooltip as Json).transitionDuration).toBe(0);
  });
});
