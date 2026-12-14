import type { Key, Localize } from "./localize";
import {
  CHART_TYPES,
  CURVES,
  EXTREMAS,
  FUNCS,
  HEADER_MODES,
  HEADER_SIZES,
  LINE_ENDS,
  RANGE_ALIGNS,
  RANGE_POSITIONS,
  RANGE_TYPES,
  SERIES_TYPES,
  SPAN_UNITS,
  STACK_TYPES,
} from "./types";

type Schema = Record<string, unknown>;

interface Labelled {
  name?: string;
  label_key?: Key;
}

const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value }));

const select = (values: readonly string[]) => ({
  select: { mode: "dropdown", options: options(values) },
});

const text = { text: {} };
const toggle = { boolean: {} };
const color = { ui_color: { include_state: false } };
const action = { ui_action: {} };
const number = (min: number, max: number, step: number) => ({
  number: { min, max, step, mode: "box" },
});

const expandable = (
  name: string,
  icon: string,
  schema: Schema[],
  flatten = false,
  title?: Key,
): Schema => ({ type: "expandable", name, icon, flatten, schema, label_key: title });

const grid = (schema: Schema[]): Schema => ({ type: "grid", name: "", schema });

export const configForm = (t: Localize) => {
  const label = (key: string) => t(`editor.${key}` as Key);
  const fields = (entries: [name: string, selector: Schema, required?: boolean][]) =>
    Object.fromEntries(
      entries.map(([name, selector, required]) => [
        name,
        { label: label(name), selector, required },
      ]),
    );

  const series = fields([
    ["entity", { entity: {} }, true],
    ["name", text],
    ["type", select(SERIES_TYPES)],
    ["color", color],
    ["unit", text],
    ["attribute", text],
    ["yaxis_id", text],
    ["stack", text],
    ["curve", select(CURVES)],
    ["stroke_width", number(0, 12, 0.5)],
    ["stroke_dash", number(0, 40, 1)],
    ["opacity", number(0, 1, 0.05)],
    ["aggregate", select(FUNCS)],
    ["float_precision", number(0, 6, 1)],
    ["offset", text],
    ["compare", text],
    ["moving_average", text],
    ["trendline", toggle],
    ["min", { number: { mode: "box" } }],
    ["max", { number: { mode: "box" } }],
    ["invert", toggle],
    [
      "show",
      {
        object: {
          fields: fields([
            ["in_header", toggle],
            ["in_legend", toggle],
            ["in_chart", toggle],
            ["legend_value", toggle],
            ["extremas", select(EXTREMAS)],
            ["datalabels", toggle],
            ["pulse", toggle],
          ]),
        },
      },
    ],
    ["tap_action", action],
    ["hold_action", action],
    ["double_tap_action", action],
  ]);

  const schema: Schema[] = [
    { name: "title", selector: text },
    grid([
      { name: "chart_type", selector: select(CHART_TYPES) },
      { name: "graph_span", selector: text },
      {
        name: "height",
        selector: {
          number: {
            min: 80,
            max: 1200,
            step: 10,
            mode: "box",
            unit_of_measurement: "px",
          },
        },
      },
      { name: "update_interval", selector: text },
    ]),
    {
      name: "series",
      selector: { object: { multiple: true, label_field: "entity", fields: series } },
    },
    expandable("span", "mdi:calendar-range", [
      grid([
        { name: "start", selector: select(SPAN_UNITS) },
        { name: "end", selector: select(SPAN_UNITS) },
      ]),
      { name: "offset", label_key: "editor.window_offset", selector: text },
    ]),
    expandable("range_selector", "mdi:calendar-cursor", [
      { name: "presets", selector: { object: {} } },
      grid([
        { name: "type", label_key: "editor.range_type", selector: select(RANGE_TYPES) },
        { name: "position", selector: select(RANGE_POSITIONS) },
        { name: "align", selector: select(RANGE_ALIGNS) },
        { name: "default", selector: text },
        { name: "navigation", selector: toggle },
        { name: "adapt_period", selector: toggle },
      ]),
    ]),
    expandable("header", "mdi:page-layout-header", [
      grid([
        { name: "show", label_key: "editor.header_show", selector: toggle },
        { name: "show_states", selector: toggle },
        { name: "colorize_states", selector: toggle },
        { name: "show_trend", selector: toggle },
        { name: "standard_format", selector: toggle },
        {
          name: "mode",
          label_key: "editor.header_mode",
          selector: select(HEADER_MODES),
        },
        {
          name: "size",
          label_key: "editor.header_size",
          selector: select(HEADER_SIZES),
        },
      ]),
      { name: "title", label_key: "editor.header_title", selector: text },
    ]),
    expandable(
      "show",
      "mdi:chart-box-outline",
      [
        {
          name: "zoom",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "off", label: label("zoom_off") },
                { value: "on", label: label("zoom_on") },
                { value: "slider", label: label("zoom_slider") },
              ],
            },
          },
        },
        grid([
          { name: "legend", selector: toggle },
          { name: "now_marker", selector: toggle },
          { name: "toolbox", selector: toggle },
          { name: "grid_lines", selector: toggle },
          { name: "stack_total", selector: toggle },
        ]),
      ],
      false,
      "editor.display",
    ),
    expandable("effects", "mdi:shimmer", [
      grid([
        { name: "glow", selector: toggle },
        { name: "gradient", selector: toggle },
        { name: "pulse", selector: toggle },
        { name: "animation", selector: toggle },
      ]),
    ]),
    expandable(
      "yaxis_section",
      "mdi:axis-arrow",
      [
        {
          name: "yaxis",
          selector: {
            object: {
              multiple: true,
              label_field: "id",
              fields: {
                ...fields([
                  ["id", text],
                  ["name", text],
                  ["unit", text],
                ]),
                min: { label: `${label("min")} (${label("bound")})`, selector: text },
                max: { label: `${label("max")} (${label("bound")})`, selector: text },
                ...fields([
                  ["decimals", number(0, 6, 1)],
                  ["opposite", toggle],
                  ["log", toggle],
                ]),
                show: { label: label("axis_show"), selector: toggle },
              },
            },
          },
        },
      ],
      true,
    ),
    expandable(
      "marks",
      "mdi:texture-box",
      [
        {
          name: "mark_areas",
          selector: {
            object: {
              multiple: true,
              label_field: "entity",
              fields: fields([
                ["entity", { entity: {} }, true],
                ["attribute", text],
                ["state", text],
                ["above", { number: { mode: "box" } }],
                ["below", { number: { mode: "box" } }],
                ["name", text],
                ["color", color],
              ]),
            },
          },
        },
        {
          name: "mark_lines",
          selector: {
            object: {
              multiple: true,
              label_field: "name",
              fields: fields([
                ["value", { number: { mode: "box" } }],
                ["entity", { entity: {} }],
                ["attribute", text],
                ["name", text],
                ["color", color],
                ["yaxis_id", text],
                ["extend_to", select(LINE_ENDS)],
              ]),
            },
          },
        },
      ],
      true,
    ),
    expandable(
      "interactions",
      "mdi:gesture-tap",
      [
        { name: "tap_action", selector: action },
        { name: "hold_action", selector: action },
        { name: "double_tap_action", selector: action },
        { name: "group", selector: text },
        grid([
          { name: "energy_date_selection", selector: toggle },
          { name: "collection_key", selector: text },
        ]),
      ],
      true,
    ),
    expandable(
      "advanced",
      "mdi:cog-outline",
      [
        grid([
          { name: "renderer", selector: select(["canvas", "svg"]) },
          { name: "stack_type", selector: select(STACK_TYPES) },
          { name: "hours_12", selector: toggle },
          {
            name: "bin_size",
            selector: { number: { min: 0, step: 0.1, mode: "box" } },
          },
          {
            name: "min_flow",
            selector: { number: { min: 0, step: "any", mode: "box" } },
          },
        ]),
        { name: "all_series_config", selector: { object: {} } },
        { name: "echarts_options", selector: { object: {} } },
      ],
      true,
    ),
  ];

  return {
    schema,
    computeLabel: (item: Labelled) =>
      item.label_key ? t(item.label_key) : item.name ? label(item.name) : "",
  };
};
