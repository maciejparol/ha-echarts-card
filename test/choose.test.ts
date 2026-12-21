import { afterEach, describe, expect, it, vi } from "vitest";
import {
  chooseSeries,
  listen,
  unlisten,
  type Chooser,
  type SeriesAction,
} from "../src/choose";

class Fake implements Chooser {
  shown: boolean[];
  readonly groupName: string | undefined;
  constructor(
    readonly entities: string[],
    groupName?: string,
  ) {
    this.groupName = groupName;
    this.shown = entities.map(() => true);
  }
  choices() {
    return this.entities.map((entity, index) => ({
      pick: { index, entity },
      shown: this.shown[index] ?? false,
    }));
  }
  choose(shown: ReadonlyMap<number, boolean>) {
    this.shown = this.shown.map((old, index) => shown.get(index) ?? old);
  }
}

const fire = (echarts_card: unknown) => {
  document.body.dispatchEvent(
    new CustomEvent("ll-custom", {
      bubbles: true,
      composed: true,
      detail: { action: "fire-dom-event", echarts_card },
    }),
  );
};

describe("chooseSeries", () => {
  const act = (chart: Fake, action: SeriesAction, index: number) => {
    chooseSeries([chart], action, [{ index }]);
    return chart.shown;
  };

  it("isolates a series, then another, then shows all", () => {
    const chart = new Fake(["sensor.a", "sensor.b", "sensor.c"]);
    expect(act(chart, "isolate-series", 0)).toEqual([true, false, false]);
    expect(act(chart, "isolate-series", 1)).toEqual([false, true, false]);
    expect(act(chart, "isolate-series", 1)).toEqual([true, true, true]);
  });

  it("toggles, hides and shows", () => {
    const chart = new Fake(["sensor.a", "sensor.b"]);
    expect(act(chart, "toggle-series", 0)).toEqual([false, true]);
    expect(act(chart, "toggle-series", 0)).toEqual([true, true]);
    expect(act(chart, "hide-series", 1)).toEqual([true, false]);
    expect(act(chart, "hide-series", 1)).toEqual([true, false]);
    expect(act(chart, "show-series", 1)).toEqual([true, true]);
  });

  it("brings charts that differ to the same", () => {
    const one = new Fake(["sensor.a", "sensor.b"]);
    const two = new Fake(["sensor.b"]);
    two.shown = [false];
    chooseSeries([one, two], "toggle-series", [{ entity: "sensor.b" }]);
    expect([one.shown, two.shown]).toEqual([[true, false], [false]]);
    chooseSeries([one, two], "toggle-series", [{ entity: "sensor.b" }]);
    expect([one.shown, two.shown]).toEqual([[true, true], [true]]);
  });
});

describe("the event of another card", () => {
  const one = new Fake(["sensor.a", "sensor.b"], "home");
  const two = new Fake(["sensor.a", "sensor.b"]);

  afterEach(() => {
    unlisten(one);
    unlisten(two);
    one.shown = [true, true];
    two.shown = [true, true];
    vi.restoreAllMocks();
  });

  it("reaches the charts of its group, or all", () => {
    listen(one);
    listen(two);
    const series = { entity: "sensor.a" };
    fire({ action: "hide-series", group: "home", series });
    expect([one.shown, two.shown]).toEqual([
      [false, true],
      [true, true],
    ]);
    fire({ action: "hide-series", series: [series] });
    expect(two.shown).toEqual([false, true]);
    fire({ action: "show-series" });
    expect([one.shown, two.shown]).toEqual([
      [true, true],
      [true, true],
    ]);
  });

  it("says in the console what is wrong, and does nothing", () => {
    listen(one);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    fire({ action: "hide", series: [{ index: 0 }] });
    fire({ action: "hide-series" });
    fire({ action: "hide-series", series: ["sensor.a"] });
    fire(undefined);
    expect(warn).toHaveBeenCalledTimes(3);
    expect(one.shown).toEqual([true, true]);
  });
});
