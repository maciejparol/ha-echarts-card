import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawCurtain } from "../src/curtain";

interface Move {
  element: Element;
  from: string;
  duration: number;
  cancel: ReturnType<typeof vi.fn>;
  onfinish?: () => void;
}

describe("the curtain", () => {
  const moves: Move[] = [];
  const own = Object.getOwnPropertyDescriptor(Element.prototype, "animate");

  beforeEach(() => {
    moves.length = 0;
    Object.defineProperty(Element.prototype, "animate", {
      configurable: true,
      value(
        this: Element,
        frames: { transform: string }[],
        options: { duration: number },
      ) {
        const move: Move = {
          element: this,
          from: frames[0]?.transform ?? "",
          duration: options.duration,
          cancel: vi.fn(),
        };
        moves.push(move);
        return move;
      },
    });
  });

  afterEach(() => {
    if (own) Object.defineProperty(Element.prototype, "animate", own);
    else Reflect.deleteProperty(Element.prototype, "animate");
  });

  const hang = (start = 0) => {
    const host = document.createElement("div");
    host.innerHTML = "<canvas></canvas><canvas></canvas><p></p>";
    const canvas = host.querySelectorAll("canvas")[1];
    if (!canvas) throw new Error("no canvas");
    return { host, canvas, open: drawCurtain(canvas, 900, start) };
  };

  it("slides open while the chart under it stays in place", () => {
    const { host, canvas } = hang(0.1);
    expect(moves.map(({ from, duration }) => [from, duration])).toEqual([
      ["translateX(-90%)", 900],
      ["translateX(90%)", 900],
    ]);
    expect(moves[0]?.element).toBe(host.querySelector(".curtain"));
    expect(moves[1]?.element).toBe(canvas);
  });

  it("leaves the canvas where it was", () => {
    const { host } = hang();
    expect([...host.children].map(({ tagName }) => tagName)).toEqual([
      "CANVAS",
      "DIV",
      "P",
    ]);
    moves[0]?.onfinish?.();
    moves[1]?.onfinish?.();
    expect([...host.children].map(({ tagName }) => tagName)).toEqual([
      "CANVAS",
      "CANVAS",
      "P",
    ]);
  });

  it("can be opened at once", () => {
    const { host, open } = hang();
    open();
    open();
    expect(host.querySelector(".curtain")).toBeNull();
    for (const { cancel } of moves) expect(cancel).toHaveBeenCalledTimes(1);
  });
});
