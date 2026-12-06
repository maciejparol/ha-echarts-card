// What every chart shares: the theme, the tooltip's look and the legend.
import type { Computed } from "../data/series";
import { escapeHtml, type Formatter } from "../format";
import type { HomeAssistant } from "../ha";
import type { Localize } from "../localize";
import type { Span } from "../span";
import { alpha, type Theme } from "../theme";
import type { Config, Series } from "../types";

export type Json = Record<string, unknown>;

/** Everything an option builder needs, prepared by the card. */
export interface BuildContext {
  config: Config;
  data: Computed[];
  /** Per series: the resolved color, name, unit and decimals. */
  colors: string[];
  names: string[];
  units: (string | undefined)[];
  decimals: (number | undefined)[];
  theme: Theme;
  fmt: Formatter;
  t: Localize;
  hass: HomeAssistant;
  span: Span;
  now: number;
  /** Resolves CSS variables in colors from the configuration. */
  resolve: (color: string) => string;
  still: boolean;
  tools: { table: () => void; csv: () => void };
}

/** The series shown in the chart, with their index among all series. */
export const visible = (context: BuildContext): Series[] =>
  context.config.series.filter((series) => series.show.in_chart);

export const formatSeriesValue = (
  context: BuildContext,
  index: number,
  value: number | null,
): string => context.fmt.value(value, context.units[index], context.decimals[index]);

export const baseOption = (context: BuildContext): Json => {
  const { theme, config } = context;
  const animation = config.effects.animation && !context.still;
  return {
    backgroundColor: "transparent",
    color: context.colors,
    textStyle: { fontFamily: theme.font, color: theme.secondary },
    animation,
    animationDuration: 900,
    animationEasing: "cubicOut",
    animationDurationUpdate: 450,
    animationEasingUpdate: "cubicInOut",
    aria: { enabled: true, decal: { show: false } },
  };
};

export const tooltipStyle = (theme: Theme): Json => ({
  backgroundColor: alpha(theme.background, 0.82),
  borderColor: alpha(theme.divider, 0.8),
  borderWidth: 1,
  padding: [10, 12],
  textStyle: { color: theme.text, fontFamily: theme.font, fontSize: 12 },
  extraCssText: [
    "backdrop-filter: blur(14px) saturate(140%)",
    "-webkit-backdrop-filter: blur(14px) saturate(140%)",
    "border-radius: 14px",
    `box-shadow: 0 10px 30px ${theme.dark ? "rgba(0,0,0,.45)" : "rgba(15,23,42,.14)"}`,
  ].join(";"),
  confine: true,
  transitionDuration: 0.2,
});

/** A row of a tooltip: a color dot, a name, and a value on the right. */
export const tooltipRow = (color: string, name: string, value: string): string =>
  `<div style="display:flex;align-items:center;gap:8px;line-height:22px">` +
  `<span style="width:8px;height:8px;border-radius:50%;background:${color};box-shadow:0 0 8px ${alpha(color, 0.8)}"></span>` +
  `<span style="flex:1;opacity:.8">${escapeHtml(name)}</span>` +
  `<b style="margin-left:16px;font-variant-numeric:tabular-nums">${escapeHtml(value)}</b></div>`;

export const tooltipTitle = (text: string): string =>
  `<div style="font-weight:600;margin-bottom:4px;opacity:.9">${escapeHtml(text)}</div>`;

export const legendOption = (
  context: BuildContext,
  names: (string | Json)[],
  extra: Json = {},
): Json => ({
  type: "scroll",
  data: names,
  top: 0,
  left: "center",
  icon: "roundRect",
  itemWidth: 12,
  itemHeight: 6,
  itemGap: 14,
  textStyle: { color: context.theme.secondary, fontSize: 12 },
  inactiveColor: alpha(context.theme.secondary, 0.35),
  pageIconColor: context.theme.secondary,
  pageTextStyle: { color: context.theme.secondary },
  ...extra,
});

/** The color a value takes from color thresholds. */
export const thresholdColor = (
  context: BuildContext,
  series: Series,
  value: number | null,
  own: string,
): string => {
  if (value === null) return own;
  let color: string | undefined;
  for (const threshold of series.thresholds) {
    if (value >= threshold.value) color = threshold.color;
  }
  const chosen = color ?? series.thresholds[0]?.color;
  return chosen ? context.resolve(chosen) : own;
};

/** Pieces of a visual map that colors by thresholds: each from its value up. */
export const thresholdPieces = (context: BuildContext, series: Series): Json[] =>
  series.thresholds.map((threshold, index, all) => {
    const next = all[index + 1];
    const piece: Json = { color: context.resolve(threshold.color) };
    if (index > 0) piece.gte = threshold.value;
    if (next) piece.lt = next.value;
    return piece;
  });
