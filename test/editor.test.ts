import { describe, expect, it, vi } from "vitest";
import { normalizeConfig } from "../src/config";
import { configForm, defaultsOf } from "../src/editor";
import { EChartsCardEditor } from "../src/editor-element";
import { createEditor, EDITOR_TYPE } from "../src/editor-file";
import { editorLocalizer as localizer } from "../src/editor-localize";
import { SECTIONS } from "../src/form";
import { LANGUAGES } from "../src/localize";
import { resolveColor } from "../src/theme";
import { SCHEMA, type Schema } from "../src/tools/schema";
import { fakeHass } from "./fixtures";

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

const fieldsOf = (selector: unknown): Record<string, Node> =>
  (selector as { object?: { fields?: Record<string, Node> } } | undefined)?.object
    ?.fields ?? {};

const pathsIn = (fields: Record<string, Node>, path: string): string[] =>
  Object.entries(fields).flatMap(([name, field]) =>
    name in SECTIONS
      ? pathsIn(fieldsOf(field.selector), path)
      : [path + name, ...pathsIn(fieldsOf(field.selector), `${path}${name}.`)],
  );

const paths = (nodes: Node[], path = ""): string[] =>
  nodes.flatMap((node) => {
    const name = String(node.name);
    const own = node.type === "grid" || node.flatten ? path : `${path}${name}.`;
    return Array.isArray(node.schema)
      ? [own.slice(0, -1), ...paths(node.schema as Node[], own)]
      : [path + name, ...pathsIn(fieldsOf(node.selector), `${path}${name}.`)];
  });

const definition = (schema: Schema): Schema => {
  const name = (schema.$ref ?? schema.allOf?.[0]?.$ref)?.split("/").at(-1);
  return name ? definition(SCHEMA.definitions?.[name] ?? {}) : schema;
};

const IN_YAML = new Set(["all_series_config", "range_selector.presets.config"]);
const ANOTHER_NAME = new Set([
  "type",
  "series.stack_group",
  "range_selector.navigation.step",
  "range_selector.navigation.show_range",
  "range_selector.navigation.max",
]);
const NAME_PART = /(^|\.)name\.(type|text)$/;
const inForm = (option: string) =>
  option.replace(/^series\.(min|max)\./, "series.$1_entity.");

const optionsIn = (schema: Schema, path = ""): string[] => {
  const node = definition(schema);
  const inner = [...(node.anyOf ?? []), ...(node.items ? [node.items] : [])];
  return [
    ...inner.flatMap((item) => optionsIn(item, path)),
    ...Object.entries(node.properties ?? {}).flatMap(([name, child]) => {
      const own = path ? `${path}.${name}` : name;
      if (child.deprecationMessage) return [];
      const nested = IN_YAML.has(own) || /(^|\.)\w*tap_action$|hold_action$/.test(own);
      return [own, ...(nested ? [] : optionsIn(child, own))];
    }),
  ];
};

describe("the visual editor", () => {
  it("comes from its own file, once", async () => {
    const missing = () => Promise.reject(new Error("404"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const note = await createEditor(missing);
    expect(note).not.toBeInstanceOf(EChartsCardEditor);
    expect(note.textContent).toContain("echarts-card-editor.js");
    expect(note).toHaveProperty("setConfig");
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
    const load = vi.fn<(url: string) => Promise<unknown>>(
      () => import("../src/editor-index"),
    );
    expect(await createEditor(load)).toBeInstanceOf(EChartsCardEditor);
    expect(load.mock.calls[0]?.[0]).toMatch(/\/echarts-card-editor\.js\?v=/);
    expect(await createEditor(missing)).toBeInstanceOf(EChartsCardEditor);
  });

  it("has a field for every option of the card", () => {
    const formOf = (sections: boolean) =>
      paths(configForm(localizer("en"), undefined, [], sections).schema);
    const form = new Set(formOf(true));
    expect(formOf(false).sort()).toEqual(formOf(true).sort());
    const host = new Set(["grid_options", "layout_options", "view_layout"]);
    const options = optionsIn(SCHEMA.definitions?.card ?? {}).filter(
      (option) =>
        !ANOTHER_NAME.has(option) &&
        !NAME_PART.test(option) &&
        !host.has(option) &&
        !["visibility", "card_mod"].includes(option),
    );
    expect(options).toContain("range_selector.show_range");
    expect(options).toContain("series.group_by.fill");
    expect(options.filter((option) => !form.has(inForm(option)))).toEqual([]);
  });

  it("shows what is on by default as on", () => {
    const toggles = (config: Record<string, unknown>) => {
      const read = normalizeConfig({ type: "custom:echarts-card", ...config });
      const found: Record<string, unknown> = {};
      walk(configForm(localizer("en"), defaultsOf(read)).schema, (node) => {
        if (JSON.stringify(node.selector) === '{"boolean":{}}') {
          found[String(node.name)] = node.default ?? false;
        }
      });
      return found;
    };
    const one = [{ entity: "sensor.a" }];
    expect(toggles({ series: one })).toMatchObject({
      show: true,
      show_states: true,
      show_trend: true,
      show_range: true,
      adapt_period: true,
      navigation: false,
      legend: false,
      glow: true,
    });
    expect(
      toggles({ series: [...one, ...one], header: { mode: "compact" } }),
    ).toMatchObject({ legend: true, show_trend: false });
    expect(toggles({ series: one, chart_type: "donut" })).toMatchObject({
      show: false,
      show_states: false,
      legend: true,
    });
  });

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

  it("names every choice in every language", () => {
    for (const language of LANGUAGES) {
      const found = JSON.stringify(configForm(localizer(language)).schema).matchAll(
        /\{"value":"([^"]+)"(?:,"label":"([^"]*)")?\}/g,
      );
      const choices = [...found];
      expect(choices.length).toBeGreaterThan(100);
      for (const [, value, name] of choices) {
        expect(name, `${language} ${value}`).toBeTruthy();
        expect(name, language).not.toBe(value);
      }
    }
  });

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

  describe("in Home Assistant", () => {
    it("offers history only for a series, and keeps its statistics", async () => {
      const statistics = { type: "max", period: "day" };
      const { form, change, saved } = await open({
        series: [{ entity: "sensor.a", statistics }],
      });
      const list = form().schema.find(({ name }) => name === "series");
      expect(fieldsOf(list?.selector).history_only).toMatchObject({
        selector: { boolean: {} },
        description: expect.stringContaining("statistics") as string,
      });
      const [shown] = form().data.series as unknown as Node[];
      await change({ ...form().data, series: [{ ...shown, history_only: true }] });
      expect(saved.at(-1)?.series).toEqual([
        { entity: "sensor.a", statistics, history_only: true },
      ]);
    });

    it("names the kinds of a forecast", async () => {
      const { form } = await open({
        series: [{ entity: "weather.home", forecast: "daily" }],
      });
      const series = form().schema.find(({ name }) => name === "series");
      expect(fieldsOf(series?.selector).forecast?.selector).toMatchObject({
        select: {
          options: [
            { value: "hourly", label: "Hourly" },
            { value: "daily", label: "Daily" },
            { value: "twice_daily", label: "Twice daily" },
          ],
        },
      });
    });

    it("groups the options of a series, and writes them without the groups", async () => {
      const config = {
        type: "custom:echarts-card",
        series: [
          { entity: "sensor.a", curve: "stepline", stroke_dash: [8, 4], min: 0 },
        ],
      };
      const { form, change, saved } = await open(config);
      const look = { curve: "stepline", stroke_dash: "8, 4", min: 0 };
      expect(form().data.series).toEqual([{ entity: "sensor.a", look_section: look }]);
      const edit = (series: Node) => change({ ...form().data, series: [series] });
      await edit({
        entity: "sensor.a",
        look_section: { ...look, curve: "smooth" },
        values_section: { offset: "-1d" },
      });
      expect(saved.at(-1)?.series).toEqual([
        {
          entity: "sensor.a",
          curve: "smooth",
          stroke_dash: [8, 4],
          min: 0,
          offset: "-1d",
        },
      ]);
      await edit({
        entity: "sensor.a",
        look_section: "",
        values_section: { offset: "-1d" },
      });
      expect(saved.at(-1)?.series).toEqual([{ entity: "sensor.a", offset: "-1d" }]);
    });

    it("has no groups where Home Assistant cannot open them", async () => {
      const config = { series: [{ entity: "sensor.a", curve: "smooth" }] };
      const names = async (version: string) => {
        const { form } = await open(config, version);
        const series = form().schema.find(({ name }) => name === "series");
        return [
          Object.keys(fieldsOf(series?.selector)).includes("curve"),
          form().data.series,
        ];
      };
      expect(await names("2026.5.4")).toEqual([true, config.series]);
      expect(await names("2026.6.0")).toEqual([
        false,
        [{ entity: "sensor.a", look_section: { curve: "smooth" } }],
      ]);
    });

    it("writes a band's upper entity, a hidden series and weather icons", async () => {
      const config = { series: [{ entity: "sensor.a", upper: "sensor.b" }] };
      const { form, change, saved } = await open(config);
      const upper = { entity: "sensor.b" };
      expect(form().data.series).toEqual([{ entity: "sensor.a", upper }]);
      const show = { hidden_by_default: true, weather_icons: true };
      await change({ ...form().data, series: [{ entity: "sensor.a", upper, show }] });
      expect(saved.at(-1)?.series).toEqual([
        { entity: "sensor.a", upper: "sensor.b", show },
      ]);
      const series = form().schema.find(({ name }) => name === "series");
      const fields = fieldsOf(series?.selector);
      const helped = [
        fieldsOf(fields.upper?.selector).entity,
        fieldsOf(fields.show?.selector).hidden_by_default,
        fieldsOf(fields.show?.selector).weather_icons,
      ];
      for (const field of helped) expect(field?.description).toBeTruthy();
    });

    it("explains what animating new states costs", async () => {
      const { form } = await open({ series: [{ entity: "sensor.a" }] });
      const find = (nodes: Node[], name: string): Node | undefined =>
        nodes
          .flatMap((node) => [node, find((node.schema ?? []) as Node[], name)])
          .find((node) => node?.name === name);
      const help = (name: string) => {
        const field = find(form().schema, name);
        return field && form().computeHelper(field);
      };
      expect(help("live_animation")).toContain("processor");
      expect(help("glow")).toBeUndefined();
    });

    interface Form extends HTMLElement {
      data: Record<string, Node>;
      schema: Node[];
      hass: unknown;
      computeLabel: (item: Node) => string;
      computeHelper: (item: Node) => string | undefined;
    }

    const open = async (
      config: Record<string, unknown>,
      version = "2026.12.0",
      callWS: (message: Record<string, unknown>) => Promise<unknown> = () =>
        Promise.resolve([]),
    ) => {
      if (!customElements.get(EDITOR_TYPE)) {
        customElements.define(EDITOR_TYPE, EChartsCardEditor);
      }
      const editor = new EChartsCardEditor();
      const saved: Record<string, unknown>[] = [];
      editor.addEventListener("config-changed", (event) => {
        if (!(event instanceof CustomEvent)) return;
        const { config: next } = event.detail as { config: Node };
        saved.push(next);
        editor.setConfig(next);
      });
      const hass = fakeHass([], callWS);
      editor.hass = { ...hass, config: { ...hass.config, version } };
      editor.setConfig(config);
      document.body.append(editor);
      await editor.updateComplete;
      const form = (): Form => {
        const found = editor.renderRoot.querySelector<Form>("ha-form");
        if (!found) throw new Error("no form");
        return found;
      };
      const change = async (value: Record<string, unknown>) => {
        form().dispatchEvent(new CustomEvent("value-changed", { detail: { value } }));
        await editor.updateComplete;
      };
      return { editor, form, change, saved };
    };

    it("turns the arrows off and on without losing their options", async () => {
      const range = {
        presets: ["today"],
        navigation: { step: "1d", show_range: false },
      };
      const { form, change, saved } = await open({
        type: "custom:echarts-card",
        series: [{ entity: "sensor.a" }],
        range_selector: range,
      });
      const turn = (navigation: boolean) => {
        const { data } = form();
        return change({
          ...data,
          range_selector: { ...data.range_selector, navigation },
        });
      };
      expect(form().data.range_selector).toMatchObject({
        navigation: true,
        step: "1d",
      });
      await turn(false);
      expect(form().data.range_selector).toMatchObject({
        navigation: false,
        step: "1d",
      });
      await turn(true);
      expect(saved.map((config) => config.range_selector)).toEqual(
        [false, true].map((navigation) => ({
          presets: ["today"],
          navigation,
          step: "1d",
          show_range: false,
        })),
      );
      expect(normalizeConfig(saved[1]).range).toEqual(
        normalizeConfig({ series: [], range_selector: range }).range,
      );
    });

    it("keeps its form while nothing in it has to change", async () => {
      const { form, change } = await open({
        type: "custom:echarts-card",
        series: [{ entity: "sensor.a" }],
      });
      const { schema } = form();
      await change({ ...form().data, title: "A" });
      expect(form().schema).toBe(schema);
      expect(
        form().computeLabel({ name: "max", label_key: "editor.steps_ahead" }),
      ).toBe("Steps past now");
      await change({ ...form().data, header: { mode: "compact" } });
      expect(form().schema).not.toBe(schema);
    });

    it("leaves what is being typed as it is, and writes what it means", async () => {
      const { editor, form, change, saved } = await open({
        type: "custom:echarts-card",
        series: [{ entity: "sensor.a" }],
      });
      for (const typed of ["8", "8,", "8, 4"]) {
        const series = [
          {
            entity: "sensor.a",
            look_section: { stroke_dash: typed },
            values_section: { percentiles: null },
          },
        ];
        await change({ ...form().data, series });
        expect(form().data.series).toBe(series);
      }
      expect(saved.map((config) => (config.series as Node[])[0]?.stroke_dash)).toEqual([
        8,
        8,
        [8, 4],
      ]);
      editor.setConfig({ type: "custom:echarts-card", series: [{ entity: "b.c" }] });
      await editor.updateComplete;
      expect(form().data.series).toEqual([{ entity: "b.c" }]);
    });

    it("leaves lists as written where Home Assistant shows them as YAML", async () => {
      const config = {
        type: "custom:echarts-card",
        series: [{ entity: "sensor.a", compare: "1d", stroke_dash: [8, 4] }],
        range_selector: { presets: ["today"], navigation: { step: "1d" } },
        show: { zoom: true },
      };
      const range = { presets: ["today"], navigation: true, step: "1d" };
      const old = await open(config, "2025.6.3");
      expect(old.form().data.series).toBe(config.series);
      expect(old.form().data.range_selector).toEqual(range);
      expect(old.form().data.show).toEqual({ zoom: "on" });
      const series = [...config.series, { entity: "sensor.b", statistics: true }];
      await old.change({ ...old.form().data, series });
      expect(old.saved).toEqual([{ ...config, series }]);
      for (const version of ["2025.7.0", "2025.12.1", "2026.6.0"]) {
        const recent = await open(config, version);
        expect(recent.form().data.series).not.toEqual(config.series);
      }
    });

    it("offers statistics without an entity for the series", async () => {
      const callWS = vi.fn(() =>
        Promise.resolve([{ statistic_id: "opower:energy", name: "Electricity" }]),
      );
      const config = {
        type: "custom:echarts-card",
        series: [{ entity: "opower:energy" }],
      };
      const { editor, form } = await open(config, undefined, callWS);
      const entity = () => {
        const series = form().schema.find((node) => node.name === "series");
        return fieldsOf(series?.selector).entity?.selector;
      };
      await vi.waitFor(() => {
        expect(entity()).toEqual({
          entity: {
            extra_options: [
              {
                id: "opower:energy",
                primary: "Electricity",
                secondary: "opower:energy",
                icon_path: expect.any(String) as string,
                sorting_label: "Electricity_opower:energy",
                search_labels: {
                  entityName: "Electricity",
                  friendlyName: "Electricity",
                  entityId: "opower:energy",
                },
              },
            ],
          },
        });
      });
      const { schema } = form();
      editor.hass = { ...fakeHass([], callWS) };
      editor.setConfig({ ...config, title: "A" });
      await editor.updateComplete;
      expect(form().schema).toBe(schema);
      expect(callWS).toHaveBeenCalledTimes(1);
    });

    it("works without the recorder", async () => {
      const callWS = vi.fn(() => Promise.reject(new Error("Unknown command")));
      const config = { type: "custom:echarts-card", series: [{ entity: "sensor.a" }] };
      const { editor, form } = await open(config, undefined, callWS);
      await editor.updateComplete;
      expect(callWS).toHaveBeenCalledTimes(1);
      expect(form().data).toEqual(config);
    });

    it("opens for a configuration with mistakes", async () => {
      const { form } = await open({ type: "custom:echarts-card", graph_span: "x" });
      expect(form().data).toEqual({ type: "custom:echarts-card", graph_span: "x" });
    });
  });

  it("reads Home Assistant's color names", () => {
    const element = document.createElement("div");
    expect(resolveColor(element, "red")).toBe("#f44336");
    expect(resolveColor(element, "deep-orange")).toBe("#ff6f22");
    expect(resolveColor(element, "#123456")).toBe("#123456");
  });
});
