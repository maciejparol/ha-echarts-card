// Colors and fonts of the Home Assistant theme, which a canvas cannot read itself.
import { color as zcolor } from "echarts/core";

/** Vivid colors that read well on light and dark themes. */
export const PALETTE = [
  "#3B82F6",
  "#F59E0B",
  "#10B981",
  "#EF4444",
  "#8B5CF6",
  "#06B6D4",
  "#EC4899",
  "#84CC16",
  "#F97316",
  "#14B8A6",
];

export interface Theme {
  dark: boolean;
  text: string;
  secondary: string;
  divider: string;
  background: string;
  primary: string;
  font: string;
  palette: string[];
}

const FALLBACK = {
  light: {
    text: "#212121",
    secondary: "#727272",
    divider: "#e0e0e0",
    background: "#ffffff",
  },
  dark: {
    text: "#e1e1e1",
    secondary: "#9b9b9b",
    divider: "#3a3a3a",
    background: "#1c1c1c",
  },
};

const CSS_VAR = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/;

/** Resolves CSS variables, such as var(--red-color), to the color they hold. */
export const resolveColor = (element: Element, value: string): string => {
  const match = CSS_VAR.exec(value.trim());
  if (!match) return value;
  const [, name = "", fallback] = match;
  const resolved = getComputedStyle(element).getPropertyValue(name).trim();
  return resolved || (fallback ? resolveColor(element, fallback) : value);
};

/** A color with another opacity; colors it cannot read are returned as they are. */
export const alpha = (value: string, opacity: number): string => {
  const parsed = zcolor.parse(value) as number[] | undefined;
  if (!parsed || parsed.length < 3) return value;
  const [red, green, blue, own = 1] = parsed;
  return `rgba(${red ?? 0},${green ?? 0},${blue ?? 0},${Math.max(0, Math.min(1, own * opacity))})`;
};

/** A vertical gradient from a color to transparent, for areas and columns. */
export const fade = (value: string, from: number, to: number) => ({
  type: "linear",
  x: 0,
  y: 0,
  x2: 0,
  y2: 1,
  colorStops: [
    { offset: 0, color: alpha(value, from) },
    { offset: 1, color: alpha(value, to) },
  ],
});

/** Reads the theme from the card's CSS variables. */
export const readTheme = (
  element: Element,
  dark: boolean,
  colors?: string[],
): Theme => {
  const style = getComputedStyle(element);
  const read = (names: string[], fallback: string): string => {
    for (const name of names) {
      const value = style.getPropertyValue(name).trim();
      if (value) return value;
    }
    return fallback;
  };
  const base = dark ? FALLBACK.dark : FALLBACK.light;
  return {
    dark,
    text: read(["--primary-text-color"], base.text),
    secondary: read(["--secondary-text-color"], base.secondary),
    divider: read(["--divider-color"], base.divider),
    background: read(
      ["--ha-card-background", "--card-background-color"],
      base.background,
    ),
    primary: read(["--primary-color"], "#03a9f4"),
    font: read(
      [
        "--ha-font-family-body",
        "--mdc-typography-font-family",
        "--paper-font-common-base_-_font-family",
      ],
      "Roboto, system-ui, sans-serif",
    ),
    palette: (colors?.length ? colors : PALETTE).map((value) =>
      resolveColor(element, value),
    ),
  };
};

/** The color of a series: its own, or the next of the palette. */
export const seriesColor = (
  theme: Theme,
  element: Element,
  index: number,
  own?: string,
): string =>
  own
    ? resolveColor(element, own)
    : (theme.palette[index % theme.palette.length] ?? "#3B82F6");

/** Text that reads on a color: dark on light colors, light on dark ones. */
export const readableOn = (value: string, theme: Theme): string => {
  const parsed = zcolor.parse(value) as number[] | undefined;
  if (!parsed || parsed.length < 3) return theme.text;
  const [red = 0, green = 0, blue = 0, opacity = 1] = parsed;
  if (opacity < 0.5) return theme.text;
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  return luminance > 0.62 ? "#111827" : "#ffffff";
};
