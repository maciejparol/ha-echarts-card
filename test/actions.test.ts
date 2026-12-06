import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOUBLE_TAP_MS, Gesture, HOLD_MS, parseActions } from "../src/actions";

describe("gestures", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("taps at once without a double tap to wait for", () => {
    const fire = vi.fn();
    const gesture = new Gesture();
    gesture.down("a", {}, fire);
    gesture.up("a", {}, fire);
    expect(fire).toHaveBeenCalledWith("tap");
  });

  it("holds only while the pointer stays put", () => {
    const fire = vi.fn();
    const gesture = new Gesture();
    const actions = { hold: { action: "more-info" } };
    gesture.down("a", actions, fire, [10, 10]);
    gesture.move([12, 13]);
    vi.advanceTimersByTime(HOLD_MS);
    gesture.up("a", actions, fire);
    expect(fire.mock.calls).toEqual([["hold"]]);

    fire.mockClear();
    gesture.down("a", actions, fire, [10, 10]);
    gesture.move([40, 10]);
    vi.advanceTimersByTime(HOLD_MS);
    gesture.up("a", actions, fire);
    expect(fire).not.toHaveBeenCalled();
  });

  it("does not tap after a drag, nor on a release it saw no press for", () => {
    const fire = vi.fn();
    const gesture = new Gesture();
    gesture.down("a", {}, fire, [10, 10]);
    gesture.move([30, 10]);
    gesture.up("a", {}, fire);
    gesture.up("a", {}, fire);
    expect(fire).not.toHaveBeenCalled();
    gesture.down("a", {}, fire, [10, 10]);
    gesture.move([14, 12]);
    gesture.up("a", {}, fire);
    expect(fire.mock.calls).toEqual([["tap"]]);
  });

  it("tells a double tap from two taps on different things", () => {
    const fire = vi.fn();
    const gesture = new Gesture();
    const actions = { double_tap: { action: "toggle" } };
    gesture.down("a", actions, fire);
    gesture.up("a", actions, fire);
    gesture.down("a", actions, fire);
    gesture.up("a", actions, fire);
    expect(fire.mock.calls).toEqual([["double_tap"]]);

    fire.mockClear();
    gesture.down("a", actions, fire);
    gesture.up("a", actions, fire);
    gesture.down("b", actions, fire);
    gesture.up("b", actions, fire);
    vi.advanceTimersByTime(DOUBLE_TAP_MS);
    expect(fire.mock.calls).toEqual([["tap"]]);
  });

  it("ignores a press that ends on something else", () => {
    const fire = vi.fn();
    const gesture = new Gesture();
    gesture.down("a", {}, fire);
    gesture.up("b", {}, fire);
    expect(fire).not.toHaveBeenCalled();
  });

  it("reads the three actions", () => {
    expect(
      parseActions(
        { tap_action: { action: "toggle" }, hold_action: { action: "none" } },
        "x",
      ),
    ).toEqual({ tap: { action: "toggle" }, hold: { action: "none" } });
  });
});
