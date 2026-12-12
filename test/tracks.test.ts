import { describe, expect, it } from "vitest";
import { strokeOf } from "../src/layer";
import { beatsOf, spotsAt, tracksOf, type Tracked } from "../src/tracks";

const shown = () => false;

const track = (id: string, data: unknown[], extra: Partial<Tracked> = {}): Tracked => ({
  id,
  name: id,
  data,
  track: { color: (value) => `c${value}`, border: "white", size: 10, beat: "red" },
  ...extra,
});

const heights = (
  tracks: Tracked[],
  at: number,
  hidden: (name?: string) => boolean = shown,
) => spotsAt(tracks, at, hidden).map(({ id, height }) => [id, height]);

describe("dots under the pointer", () => {
  it("are only on lines with a value at that very time", () => {
    const tracks = [
      track("a", [
        [1, 5],
        [2, 6],
        [3, null],
      ]),
      track("b", [
        [1, 7],
        [3, 8],
      ]),
    ];
    expect(heights(tracks, 2)).toEqual([["a", 6]]);
    expect(heights(tracks, 3)).toEqual([["b", 8]]);
    expect(heights(tracks, 9)).toEqual([]);
  });

  it("take the color of their own value", () => {
    expect(spotsAt([track("a", [[1, 5]])], 1, shown)[0]?.color).toBe("c5");
  });

  it("sit on the stack, above what has the same sign", () => {
    const stack = (id: string, value: number) =>
      track(id, [[1, value]], { stack: "total" });
    const tracks = [stack("a", 2), stack("b", -1), stack("c", 3), stack("d", -4)];
    expect(heights(tracks, 1)).toEqual([
      ["a", 2],
      ["b", -1],
      ["c", 5],
      ["d", -5],
    ]);
    expect(heights(tracks, 1, (name) => name === "a")).toEqual([
      ["b", -1],
      ["c", 3],
      ["d", -5],
    ]);
    expect(spotsAt(tracks, 1, shown)[2]?.color).toBe("c3");
  });
});

describe("the pulse", () => {
  it("is at the latest value, past a gap at the end", () => {
    const beats = beatsOf(
      [
        track("a", [
          [1, 5],
          [2, 6],
          [3, null],
        ]),
      ],
      shown,
    );
    expect(beats).toMatchObject([{ id: "a", at: 2, height: 6, color: "red" }]);
  });

  it("is left out without a color, a value or a place in the legend", () => {
    const quiet = track("a", [[1, 5]]);
    delete quiet.track.beat;
    expect(
      beatsOf([quiet, track("b", []), track("c", [[1, 1]])], (name) => name === "c"),
    ).toEqual([]);
  });
});

describe("what is tracked", () => {
  it("is every series with a track and symbols", () => {
    const line = track("a", []);
    expect(
      tracksOf({
        series: [line, { id: "b", data: [] }, { ...line, symbol: "none" }, null],
      }),
    ).toEqual([line]);
    expect(tracksOf({})).toEqual([]);
  });
});

describe("the line of the pointer", () => {
  it("follows the style given to the chart", () => {
    expect(strokeOf({ color: "red", width: 2 })).toEqual({
      width: 2,
      background: "red",
    });
    expect(strokeOf({ color: "red", type: [6, 2] }).background).toBe(
      "repeating-linear-gradient(red 0 6px, transparent 6px 8px)",
    );
    expect(strokeOf({ color: "red", type: "dotted" }).background).toContain("1px 4px");
    expect(strokeOf()).toEqual({ width: 1, background: "currentColor" });
  });
});
