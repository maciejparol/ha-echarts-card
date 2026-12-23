import { CHART_ALIASES } from "./types";

export type Json = Record<string, unknown>;

export const SECTIONS: Readonly<Record<string, readonly string[]>> = {
  look_section: [
    "yaxis_id",
    "stack",
    "curve",
    "stroke_width",
    "stroke_dash",
    "opacity",
    "float_precision",
    "min",
    "max",
    "extend_to",
    "state_colors",
  ],
  values_section: [
    "aggregate",
    "offset",
    "moving_average",
    "trendline",
    "percentiles",
    "invert",
    "transform",
  ],
  source_section: ["source", "data_attribute", "data_keys", "data_generator"],
  actions_section: ["tap_action", "hold_action", "double_tap_action"],
};

type Views = Record<string, (value: unknown) => unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const viewed = (value: unknown, views: Views): unknown => {
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      item === undefined ? item : (views[key]?.(item) ?? item),
    ]),
  );
};

const each =
  (view: (value: unknown) => unknown) =>
  (value: unknown): unknown =>
    Array.isArray(value) ? value.map(view) : value;

const instead =
  (from: unknown, to: unknown) =>
  (value: unknown): unknown =>
    value === from ? to : value;

const filled =
  (defaults: Json) =>
  (value: unknown): unknown =>
    value === true || (isObject(value) && Object.keys(value).length === 0)
      ? defaults
      : value;

const onOrOff = (value: unknown): unknown =>
  typeof value === "boolean" ? (value ? "on" : "off") : value;

const listAsText = (value: unknown): unknown =>
  Array.isArray(value) ? value.join(", ") : value;

const asList = (value: unknown): unknown => [value].flat();

const partsAsText = (value: unknown): unknown =>
  typeof value === "object" && value !== null ? JSON.stringify(value) : value;

const SERIES: Views = {
  name: partsAsText,
  curve: instead("monotoneCubic", "smooth"),
  stroke_dash: listAsText,
  percentiles: listAsText,
  compare: (value) =>
    [value].flat().map((item) => (isObject(item) ? item : { offset: item })),
  upper: (value) => (isObject(value) ? value : { entity: value }),
  statistics: filled({ align: "start" }),
  group_by: (value) => viewed(filled({ duration: "1h" })(value), { fill: String }),
  extend_to: instead(false, "off"),
  show: (value) =>
    viewed(value, { extremas: onOrOff, header_stats: asList, chart_stats: asList }),
};

const ENDS = ["min", "max"].map((name) => ({ name, source: `${name}_entity` }));

const endsApart = (series: Json): Json => {
  const apart = { ...series };
  for (const { name, source } of ENDS) {
    const end = apart[name];
    if (isObject(end)) apart[source] = end;
    else if (typeof end === "string" && end.includes(".") && !Number.isFinite(+end)) {
      apart[source] = { entity: end.trim() };
    } else continue;
    apart[name] = undefined;
  }
  return apart;
};

const endsTogether = (value: unknown, before: unknown): unknown => {
  if (!isObject(value)) return value;
  const joined = { ...value };
  for (const { name, source } of ENDS) {
    const from = joined[source];
    if (!(source in joined)) continue;
    Reflect.deleteProperty(joined, source);
    const typed = joined[name] !== undefined && joined[name] !== "";
    const had = isObject(before) && isObject(before[source]);
    if (isObject(from) && from.entity && !(typed && had)) joined[name] = from;
  }
  return joined;
};

const seriesView = (value: unknown): unknown => {
  if (!isObject(value)) return value;
  const { stack_group: group, ...rest } = value;
  const stack = rest.stack ?? group;
  return viewed(endsApart(stack === undefined ? rest : { ...rest, stack }), SERIES);
};

const SECTIONED = new Set(Object.values(SECTIONS).flat());

const intoSections = (value: unknown): unknown => {
  if (!isObject(value)) return value;
  const given = Object.entries(value).filter(([, item]) => item !== undefined);
  return Object.fromEntries([
    ...given.filter(([name]) => !SECTIONED.has(name)),
    ...Object.entries(SECTIONS)
      .map(([section, names]): [string, Json] => [
        section,
        Object.fromEntries(given.filter(([name]) => names.includes(name))),
      ])
      .filter(([, inside]) => Object.keys(inside).length > 0),
  ]);
};

const outOfSections = (value: unknown): unknown => {
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, item]) => {
      if (!(name in SECTIONS)) return [[name, item]];
      return isObject(item) ? Object.entries(item) : [];
    }),
  );
};

const flatRange = (value: unknown): unknown => {
  if (!isObject(value) || !isObject(value.navigation)) return value;
  return { ...value, ...value.navigation, navigation: true };
};

const presetView = (value: unknown): unknown =>
  typeof value === "string" ? { name: value } : value;

const unitView = instead("isoWeek", "week");

const CARD: Views = {
  chart_type: (value) =>
    typeof value === "string" ? CHART_ALIASES[value.toLowerCase()] : value,
  stack_type: instead("100%", "percent"),
  span: (value) => viewed(value, { start: unitView, end: unitView }),
  show: (value) => viewed(value, { zoom: onOrOff }),
  range_selector: flatRange,
  header: (value) => viewed(value, { show_trend: instead("window", true) }),
};

const LISTS: Views = {
  range_selector: (value) => viewed(flatRange(value), { presets: each(presetView) }),
  series: each(seriesView),
  mark_areas: each((item) => viewed(item, { name: partsAsText })),
  mark_lines: each((item) => viewed(item, { name: partsAsText })),
};

export interface Abilities {
  lists?: boolean;
  sections?: boolean;
}

export const toForm = (
  config: Json,
  { lists = true, sections = false }: Abilities = {},
): Json => {
  const shown = viewed(config, lists ? { ...CARD, ...LISTS } : CARD) as Json;
  return sections ? (viewed(shown, { series: each(intoSections) }) as Json) : shown;
};

const flat = (form: Json, before: Json): Json => {
  if (!Array.isArray(form.series)) return form;
  const known: unknown[] = Array.isArray(before.series) ? before.series : [];
  const series = form.series.map((item, index) =>
    endsTogether(outOfSections(item), outOfSections(known[index])),
  );
  return { ...form, series };
};

const numbers = (value: unknown): number[] | undefined => {
  if (typeof value !== "string") return undefined;
  const list = value
    .split(/[\s,;[\]]+/)
    .filter(Boolean)
    .map(Number);
  return list.length > 0 && list.every(Number.isFinite) ? list : undefined;
};

const partsOf = (value: unknown): unknown => {
  if (typeof value !== "string" || !/^\s*[[{]/.test(value)) return undefined;
  try {
    const parts = JSON.parse(value) as unknown;
    return [parts].flat().every(isObject) ? parts : undefined;
  } catch {
    return undefined;
  }
};

const WRITTEN: Views = {
  name: partsOf,
  stroke_dash: (value) => {
    const list = numbers(value);
    return list?.length === 1 ? list[0] : list;
  },
  percentiles: numbers,
  extend_to: instead("off", false),
  height: (value) =>
    typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value,
};

const AS_GIVEN = new Set([
  "echarts_options",
  "echarts",
  "all_series_config",
  "state_colors",
  "config",
  "tap_action",
  "hold_action",
  "double_tap_action",
]);

const TOGETHER = [
  ["navigation", "step", "show_range", "max"],
  ["stack", "stack_group"],
];

export const same = (a: unknown, b: unknown): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

const restored = (
  written: unknown,
  shown: unknown,
  next: unknown,
  key = "",
): unknown => {
  if (same(next, shown)) return written;
  if (AS_GIVEN.has(key)) return next;
  if (Array.isArray(next)) {
    const known = Array.isArray(written) && Array.isArray(shown);
    const from: unknown[] = known ? written : [];
    const before: unknown[] = known ? shown : [];
    return next.map((item: unknown, index) => {
      const found = before.findIndex((other) => same(other, item));
      const at = found < 0 ? index : found;
      return restored(from[at], before[at], item);
    });
  }
  if (isObject(next)) {
    const known = isObject(written) && isObject(shown);
    const from: Json = known ? written : {};
    const before: Json = known ? shown : {};
    const moved = new Set(
      TOGETHER.filter((keys) =>
        keys.some((name) => !same(next[name], before[name])),
      ).flat(),
    );
    return Object.fromEntries(
      Object.keys({ ...from, ...next })
        .map((name): [string, unknown] => [
          name,
          moved.has(name)
            ? restored(undefined, undefined, next[name], name)
            : restored(from[name], before[name], next[name], name),
        ])
        .filter(([, value]) => value !== undefined && value !== ""),
    );
  }
  return WRITTEN[key]?.(next) ?? next;
};

export const fromForm = (config: Json, shown: Json, next: Json): Json =>
  restored(config, flat(shown, {}), flat(next, shown)) as Json;
