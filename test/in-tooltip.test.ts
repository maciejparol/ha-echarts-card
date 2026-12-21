import { describe, expect, it } from "vitest";
import { buildOption } from "../src/options";
import type { Json } from "../src/options/common";
import { HOUR, NOW, buildContext, computed } from "./fixtures";

const AT = NOW - HOUR;

describe("show.in_tooltip", () => {
  const drawn = (shown: boolean[]) => {
    const option = buildOption(
      buildContext(
        {
          stacked: true,
          series: shown.map((in_tooltip, index) => ({
            entity: `sensor.s${index}`,
            type: "column",
            unit: "W",
            show: { in_tooltip },
          })),
        },
        shown.map((_, index) => computed([[AT, index + 1]])),
      ),
    );
    const { formatter } = option.tooltip as {
      formatter: (params: unknown) => string;
    };
    return formatter(
      shown.map((_, index) => ({
        seriesId: `s${index}`,
        value: [AT, index + 1],
        axisValue: AT,
        dataIndex: 0,
      })),
    );
  };

  it("leaves the series out, but counts it in the total", () => {
    const text = drawn([true, false]);
    expect(text).toContain("sensor.s0");
    expect(text).not.toContain("sensor.s1");
    expect(text).toContain("3 W");
  });

  it("takes its dot at the cursor away", () => {
    const series = (in_tooltip: boolean) =>
      (
        buildOption(
          buildContext({ series: [{ entity: "sensor.a", show: { in_tooltip } }] }, [
            computed([[AT, 1]]),
          ]),
        ).series as Json[]
      )[0];
    expect(series(true)?.track).toBeDefined();
    expect(series(false)?.track).toBeUndefined();
  });
});
