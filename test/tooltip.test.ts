import { describe, expect, it } from "vitest";
import { tooltipRow, tooltipRule, tooltipTitle } from "../src/options/common";

const MARKUP = `red"></span><img src=x onerror="alert(1)">`;

const render = (html: string) => {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
};

describe("HTML of tooltips", () => {
  it.each([
    ["the color of a row", tooltipRow(MARKUP, "Kitchen", "20 W")],
    ["the name of a row", tooltipRow("red", MARKUP, "20 W")],
    ["the value of a row", tooltipRow("red", "Kitchen", MARKUP)],
    ["the color of a rule", tooltipRule(MARKUP)],
    ["a title", tooltipTitle(MARKUP)],
  ])("takes no markup from %s", (_, html) => {
    expect(render(html).querySelector("img")).toBeNull();
    expect(html).not.toContain("<img");
  });

  it("keeps the colors that CSS knows", () => {
    for (const color of ["#3B82F6", "rgb(1, 2, 3)", "oklch(0.7 0.15 200)", "red"]) {
      expect(tooltipRow(color, "Kitchen", "20 W")).toContain(`background:${color};`);
    }
    expect(tooltipRule("#000000")).toContain("solid rgba(0,0,0,0.25)");
  });
});
