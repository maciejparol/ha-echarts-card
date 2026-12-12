import { describe, expect, it } from "vitest";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import { tracksOf } from "../src/tracks";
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
    const beat = (option: Json) => tracksOf(option)[0]?.track.beat;

    expect(moving.animation).toBe(true);
    expect(beat(moving)).toBeDefined();
    expect(still.animation).toBe(false);
    expect(beat(still)).toBeUndefined();
    expect((still.tooltip as Json).transitionDuration).toBe(0);
  });
});
