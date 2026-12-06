import { describe, test } from "vitest";
import { parseHistory } from "../src/data/history";
import { addState, computeSeries, type HistorySource } from "../src/data/series";
import { buildOption } from "../src/options";
import { DAY, NOW, buildContext, fakeHass } from "../test/fixtures";

const SECOND = 1000;
const hass = fakeHass();

const readings = (span: number) =>
  Array.from({ length: span / SECOND }, (_, index) => ({
    s: (200 + 150 * Math.sin(index / 500) + 40 * Math.sin(index / 7)).toFixed(2),
    lu: (NOW - span + index * SECOND) / 1000,
  }));

for (const [name, span] of [
  ["a day", DAY],
  ["a week", 7 * DAY],
] as const) {
  describe(`${name} of readings every second`, () => {
    const raw = readings(span);
    const states = parseHistory(raw);
    const graph = { graph_span: `${span / DAY}d` };
    const plain = buildContext({ ...graph, series: [{ entity: "sensor.a" }] }, []);
    const busy = buildContext(
      {
        ...graph,
        series: [
          {
            entity: "sensor.a",
            type: "area",
            moving_average: "1h",
            percentiles: [5, 50, 95],
            show: { extremas: true },
          },
        ],
      },
      [],
    );
    const [series] = plain.config.series;
    if (!series) throw new Error("No series");
    const window = (now: number) => ({
      hass,
      start: now - span,
      end: now,
      now,
      chartType: "line" as const,
    });
    const data = [computeSeries(series, { kind: "history", states }, window(NOW))];
    const live: HistorySource = { kind: "history", states: [...states] };
    computeSeries(series, live, window(NOW));
    let now = NOW;

    test("each step", async ({ bench }) => {
      await bench.compare(
        bench("read the history", () => {
          parseHistory(raw);
        }),
        bench("compute the line", () => {
          computeSeries(series, { kind: "history", states }, window(NOW));
        }),
        bench("compute it again after a new state", () => {
          now += SECOND;
          addState(live, { t: now, s: "250" }, now - span);
          computeSeries(series, live, window(now));
        }),
        bench("build the chart", () => {
          buildOption({ ...plain, data });
        }),
        bench("build it with an average, percentiles and extremes", () => {
          buildOption({ ...busy, data });
        }),
      );
    });
  });
}
