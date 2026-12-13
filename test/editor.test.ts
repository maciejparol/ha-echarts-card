import { describe, expect, it } from "vitest";
import { normalizeConfig } from "../src/config";
import { configForm } from "../src/editor";
import { LANGUAGES, localizer } from "../src/localize";
import { resolveColor } from "../src/theme";

type Node = Record<string, unknown>;

const walk = (nodes: Node[], visit: (node: Node) => void): void => {
  for (const node of nodes) {
    visit(node);
    if (Array.isArray(node.schema)) walk(node.schema as Node[], visit);
  }
};

const fieldLabels = (selector: unknown): string[] => {
  const object = (
    selector as { object?: { fields?: Record<string, Node> } } | undefined
  )?.object;
  return Object.values(object?.fields ?? {}).flatMap((field) => [
    String(field.label),
    ...fieldLabels(field.selector),
  ]);
};

describe("the visual editor", () => {
  for (const language of LANGUAGES) {
    it(`labels every field in ${language}`, () => {
      const form = configForm(localizer(language));
      const labels: string[] = [];
      walk(form.schema, (node) => {
        if (node.type !== "grid") labels.push(form.computeLabel(node));
        labels.push(...fieldLabels(node.selector));
      });
      expect(labels.length).toBeGreaterThan(80);
      for (const label of labels) {
        expect(label, JSON.stringify(labels)).toBeTruthy();
        expect(label).not.toBe("undefined");
      }
    });
  }

  it("groups options in sections, nested where the configuration nests them", () => {
    const form = configForm(localizer("en"));
    const sections = form.schema
      .filter((node) => node.type === "expandable")
      .map((node) => [node.name, node.flatten]);
    expect(sections).toEqual([
      ["span", false],
      ["range_selector", false],
      ["header", false],
      ["show", false],
      ["effects", false],
      ["yaxis_section", true],
      ["marks", true],
      ["interactions", true],
      ["advanced", true],
    ]);
  });

  it("takes what the form leaves blank as not set", () => {
    const config = normalizeConfig({
      type: "custom:echarts-card",
      title: "",
      graph_span: "",
      show: { zoom: "on" },
      series: [{ entity: "sensor.a", name: "", offset: "", compare: "", color: "" }],
      yaxis: [{ id: "a", min: "", max: "~10" }],
    });
    expect(config.title).toBeUndefined();
    expect(config.graphSpan).toEqual({ months: 0, ms: 24 * 3_600_000 });
    expect(config.show.zoom).toBe(true);
    expect(config.series).toHaveLength(1);
    expect(config.series[0]).toMatchObject({
      offset: { months: 0, ms: 0 },
      name: undefined,
    });
    expect(config.yaxis[0]).toEqual({ id: "a", max: "~10" });
    expect(
      normalizeConfig({
        type: "custom:echarts-card",
        show: { zoom: "off" },
        series: [],
      }).show.zoom,
    ).toBe(false);
  });

  it("reads Home Assistant's color names", () => {
    const element = document.createElement("div");
    expect(resolveColor(element, "red")).toBe("#f44336");
    expect(resolveColor(element, "deep-orange")).toBe("#ff6f22");
    expect(resolveColor(element, "#123456")).toBe("#123456");
  });
});
