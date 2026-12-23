import type { ExternalStatistic } from "./data/history";
import { SECTIONS } from "./form";
import type { EditorKey as Key, EditorLocalize as Localize } from "./editor-localize";
import {
  MULTIPLE,
  PICKS,
  TEMPLATES,
  type Choices,
  type Names,
  type Template,
} from "./templates";
import {
  ALIGNS,
  CHART_TYPES,
  CURVES,
  EXTREMAS,
  FILLS,
  FORECASTS,
  FUNCS,
  HEADER_MODES,
  HEADER_SIZES,
  LEVELS,
  LINE_ENDS,
  RANGE_ALIGNS,
  RANGE_POSITIONS,
  RANGE_TYPES,
  SERIES_TYPES,
  SPAN_UNITS,
  STACK_TYPES,
  STAT_PERIODS,
  STAT_TYPES,
  STATS,
  type ChartType,
  type Config,
} from "./types";

type Schema = Record<string, unknown>;

interface Labelled {
  name?: string;
  label_key?: Key;
  helper_key?: Key;
}

type Field = [
  name: string,
  selector: Schema,
  more?: { label?: string; help?: string; required?: boolean; on?: boolean },
];

export interface Defaults {
  header: boolean;
  states: boolean;
  colorize: boolean;
  trend: boolean;
  legend: boolean;
  inHeader: boolean;
  sankey: boolean;
}

const text = { text: {} };
const texts = { text: { multiple: true } };
const code = { text: { multiline: true } };
const yaml = { object: {} };
const toggle = { boolean: {} };
const color = { ui_color: { include_state: false } };
const action = { ui_action: {} };
const number = (min: number, max: number, step: number) => ({
  number: { min, max, step, mode: "box" },
});
const amount = { number: { step: "any", mode: "box" } };
const whole = { number: { min: 0, step: 1, mode: "box" } };

const expandable = (
  name: string,
  icon: string,
  schema: Schema[],
  flatten = false,
  title?: Key,
): Schema => ({ type: "expandable", name, icon, flatten, schema, label_key: title });

const grid = (schema: Schema[]): Schema => ({ type: "grid", name: "", schema });

const on = (yes = true) => (yes ? { default: true } : {});

const ONE_NEEDS_NO_LEGEND = new Set<ChartType>(["line", "xy", "histogram"]);

export const defaultsOf = (config: Config | undefined): Defaults => ({
  header: config?.header.show ?? true,
  states: config?.header.showStates ?? true,
  colorize: config?.header.colorize ?? true,
  trend: config?.header.showTrend ?? true,
  legend:
    !config ||
    !ONE_NEEDS_NO_LEGEND.has(config.chartType) ||
    config.series.filter((series) => series.show.in_legend).length > 1,
  inHeader: !config || config.chartType === "line",
  sankey: !config || config.chartType === "sankey",
});

const BARS = "M4 20v-9h4v9zm6 0V4h4v16zm6 0v-6h4v6z";

const entityOrStatistic = (statistics: readonly ExternalStatistic[]): Schema => ({
  entity:
    statistics.length > 0
      ? {
          extra_options: statistics.map(({ id, name }) => ({
            id,
            primary: name,
            secondary: id,
            icon_path: BARS,
            sorting_label: `${name}_${id}`,
            search_labels: { entityName: name, friendlyName: name, entityId: id },
          })),
        }
      : {},
});

const inSections = (
  options: Record<string, Schema>,
  label: (key: string) => string,
): Record<string, Schema> =>
  Object.fromEntries(
    Object.entries(options).flatMap(([name, field]): [string, Schema][] => {
      const found = Object.entries(SECTIONS).find(([, inside]) =>
        inside.includes(name),
      );
      if (!found) return [[name, field]];
      const [section, inside] = found;
      if (inside[0] !== name) return [];
      const fields = Object.fromEntries(inside.map((key) => [key, options[key]]));
      return [[section, { label: label(section), selector: { object: { fields } } }]];
    }),
  );

const labelled = (t: Localize) => ({
  computeLabel: ({ name, label_key: key }: Labelled): string =>
    key ? t(key) : name ? t(`editor.${name}` as Key) : "",
  computeHelper: ({ helper_key: key }: Labelled): string | undefined =>
    key ? t(key) : undefined,
});

export const templateNames = (t: Localize): Names => ({
  cost: t("editor.template_cost"),
  balance: t("editor.template_balance"),
  good: t("editor.template_good"),
  fair: t("editor.template_fair"),
  poor: t("editor.template_poor"),
  heating: t("editor.template_heating"),
  target: t("editor.template_target"),
});

export const templateForm = (
  t: Localize,
  offered: Partial<Record<Template, Choices>>,
  chosen: Template | undefined,
) => {
  const choices: Choices = (chosen && offered[chosen]) ?? {};
  return {
    schema: [
      {
        name: "template",
        helper_key: "editor.template_help",
        selector: {
          select: {
            mode: "dropdown",
            options: TEMPLATES.filter((name) => offered[name]).map((value) => ({
              value,
              label: t(`choice.template.${value}`),
            })),
          },
        },
      },
      ...PICKS.flatMap((name): Schema[] => {
        const ids = choices[name];
        if (!ids) return [];
        const multiple = MULTIPLE.some((other) => other === name);
        const label_key: Key | undefined =
          name === "entity" && chosen === "solar"
            ? "editor.template_consumption"
            : undefined;
        return [
          {
            name,
            label_key,
            selector: { entity: { include_entities: ids, multiple } },
          },
        ];
      }),
    ] as Schema[],
    ...labelled(t),
  };
};

export const configForm = (
  t: Localize,
  defaults = defaultsOf(undefined),
  statistics: readonly ExternalStatistic[] = [],
  sections = true,
) => {
  const label = (key: string) => t(`editor.${key}` as Key);
  const named = (key: string): string | undefined => t(`choice.${key}` as Key);
  const select = (values: readonly string[], list?: string) => ({
    select: {
      mode: "dropdown",
      options: values.map((value) => ({
        value,
        label: named(list ? `${list}.${value}` : value) ?? named(value),
      })),
    },
  });
  const several = (values: readonly string[]) => ({
    select: { ...select(values).select, multiple: true, custom_value: true },
  });
  const fields = (entries: Field[]) =>
    Object.fromEntries(
      entries.map(([name, selector, more]) => [
        name,
        {
          label: more?.label ?? label(name),
          ...(more?.help ? { description: more.help } : {}),
          selector,
          required: more?.required,
          ...on(more?.on ?? false),
        },
      ]),
    );
  const group = (entries: Field[]) => ({ object: { fields: fields(entries) } });

  const end = group([
    ["entity", { entity: {} }, { help: label("end_help"), required: true }],
    ["attribute", text],
    ["transform", code],
  ]);

  const options = fields([
    ["entity", entityOrStatistic(statistics)],
    ["formula", text, { help: label("formula_help") }],
    ["id", text, { label: label("series_id"), help: label("series_id_help") }],
    ["name", text],
    ["type", select(SERIES_TYPES)],
    ["color", color],
    ["unit", text],
    ["attribute", text],
    [
      "upper",
      group([
        [
          "entity",
          entityOrStatistic(statistics),
          { label: label("upper_entity"), help: label("upper_help") },
        ],
        ["attribute", text],
      ]),
    ],
    ["yaxis_id", text],
    ["stack", text],
    ["curve", select(CURVES)],
    ["stroke_width", number(0, 12, 0.5)],
    ["stroke_dash", text],
    ["opacity", number(0, 1, 0.05)],
    ["aggregate", select(FUNCS)],
    ["float_precision", number(0, 6, 1)],
    ["offset", text],
    [
      "compare",
      {
        object: {
          multiple: true,
          label_field: "offset",
          fields: fields([
            ["offset", text, { label: label("compare_offset"), required: true }],
            ["name", text],
            ["color", color],
          ]),
        },
      },
    ],
    [
      "group_by",
      group([
        ["func", select(FUNCS), { label: label("aggregate") }],
        ["duration", text],
        ["fill", select(FILLS, "fill")],
      ]),
    ],
    [
      "statistics",
      group([
        ["type", select(STAT_TYPES), { label: label("aggregate") }],
        ["period", select(STAT_PERIODS)],
        ["align", select(ALIGNS, "align"), { label: label("stat_align") }],
      ]),
    ],
    ["history_only", toggle, { help: label("history_only_help") }],
    ["moving_average", text],
    ["trendline", toggle],
    ["percentiles", text],
    ["min", amount],
    ["max", amount],
    ["invert", toggle],
    ["extend_to", select(["now", "end", "off"], "extend")],
    ["min_entity", end],
    ["max_entity", end],
    [
      "color_threshold",
      {
        object: {
          multiple: true,
          fields: fields([
            ["value", amount],
            ["entity", { entity: {} }, { help: label("threshold_entity_help") }],
            ["attribute", text],
            ["transform", code],
            ["color", color, { required: true }],
            ["name", text],
          ]),
        },
      },
    ],
    ["state_colors", yaml],
    ["source", texts],
    ["forecast", select(FORECASTS), { help: label("forecast_help") }],
    ["data_attribute", texts],
    [
      "data_keys",
      group([
        ["time", text],
        ["value", text],
      ]),
    ],
    ["transform", code],
    ["data_generator", code],
    [
      "show",
      group([
        ["in_header", toggle, { on: defaults.inHeader }],
        ["in_legend", toggle, { on: true }],
        ["in_tooltip", toggle, { on: true, help: label("in_tooltip_help") }],
        ["in_chart", toggle, { on: true }],
        ["hidden_by_default", toggle, { help: label("hidden_by_default_help") }],
        ["weather_icons", toggle, { help: label("weather_icons_help") }],
        ["legend_value", toggle],
        ["extremas", select(EXTREMAS, "extremas")],
        ["datalabels", toggle],
        ["pulse", toggle],
        ["header_stats", several(STATS)],
        ["chart_stats", several(LEVELS)],
      ]),
    ],
    ["tap_action", action],
    ["hold_action", action],
    ["double_tap_action", action],
    ["echarts", yaml, { label: label("echarts_options") }],
  ]);
  const series = sections ? inSections(options, label) : options;

  const schema: Schema[] = [
    { name: "title", selector: text },
    grid([
      { name: "chart_type", selector: select(CHART_TYPES, "chart") },
      { name: "graph_span", selector: text },
      { name: "height", selector: text },
      { name: "update_interval", selector: text },
    ]),
    ...(defaults.sankey
      ? [
          {
            name: "energy_dashboard",
            selector: toggle,
            helper_key: "editor.energy_dashboard_help",
          },
        ]
      : []),
    {
      name: "series",
      selector: {
        object: {
          multiple: true,
          label_field: "entity",
          description_field: "formula",
          fields: series,
        },
      },
    },
    expandable("span", "mdi:calendar-range", [
      grid([
        { name: "start", selector: select(SPAN_UNITS) },
        { name: "end", selector: select(SPAN_UNITS) },
      ]),
      { name: "offset", label_key: "editor.window_offset", selector: text },
    ]),
    expandable("range_selector", "mdi:calendar-cursor", [
      {
        name: "presets",
        selector: {
          object: {
            multiple: true,
            label_field: "name",
            description_field: "label",
            fields: fields([
              ["name", text, { label: label("preset_name"), required: true }],
              ["label", text],
              ["icon", { icon: {} }],
              ["range_label", text],
              ["config", yaml],
            ]),
          },
        },
      },
      grid([
        { name: "type", label_key: "editor.range_type", selector: select(RANGE_TYPES) },
        { name: "position", selector: select(RANGE_POSITIONS) },
        { name: "align", selector: select(RANGE_ALIGNS, "align") },
        { name: "default", selector: text },
        { name: "adapt_period", selector: toggle, ...on() },
        { name: "navigation", selector: toggle },
        { name: "step", selector: text },
        { name: "show_range", selector: toggle, ...on() },
        { name: "max", label_key: "editor.steps_ahead", selector: whole },
      ]),
      { name: "shared", selector: toggle, helper_key: "editor.shared_help" },
    ]),
    expandable("header", "mdi:page-layout-header", [
      grid([
        {
          name: "show",
          label_key: "editor.header_show",
          selector: toggle,
          ...on(defaults.header),
        },
        { name: "show_states", selector: toggle, ...on(defaults.states) },
        { name: "colorize_states", selector: toggle, ...on(defaults.colorize) },
        { name: "show_trend", selector: toggle, ...on(defaults.trend) },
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
          selector: select(["off", "on", "slider"], "zoom"),
        },
        grid([
          { name: "legend", selector: toggle, ...on(defaults.legend) },
          { name: "now_marker", selector: toggle },
          { name: "toolbox", selector: toggle },
          { name: "grid_lines", selector: toggle, ...on() },
          { name: "stack_total", selector: toggle, ...on() },
          { name: "background", selector: toggle, ...on() },
        ]),
      ],
      false,
      "editor.display",
    ),
    expandable("effects", "mdi:shimmer", [
      grid([
        { name: "glow", selector: toggle, ...on() },
        { name: "gradient", selector: toggle, ...on() },
        { name: "pulse", selector: toggle, ...on() },
        { name: "animation", selector: toggle, ...on() },
      ]),
      {
        name: "live_animation",
        selector: toggle,
        helper_key: "editor.live_animation_help",
      },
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
                show: { label: label("axis_show"), selector: toggle, ...on() },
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
                ["entity", { entity: {} }, { required: true }],
                ["attribute", text],
                ["state", texts],
                ["above", amount],
                ["below", amount],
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
                ["value", amount],
                ["entity", { entity: {} }],
                ["attribute", text],
                ["name", text],
                ["color", color],
                ["yaxis_id", text],
                ["extend_to", select(LINE_ENDS, "extend")],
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
          { name: "hours_12", selector: toggle },
          { name: "stacked", selector: toggle },
          { name: "stack_type", selector: select(STACK_TYPES) },
          {
            name: "bin_size",
            selector: { number: { min: 0, step: "any", mode: "box" } },
          },
          {
            name: "min_flow",
            selector: { number: { min: 0, step: "any", mode: "box" } },
          },
        ]),
        { name: "colors", selector: texts },
        { name: "all_series_config", selector: yaml },
        { name: "echarts_options", selector: yaml },
      ],
      true,
    ),
  ];

  return { schema, ...labelled(t) };
};
