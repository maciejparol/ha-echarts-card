import { canBend, shorten, type Arc } from "./arcs";
import { textWidth } from "./labels";

type Json = Record<string, unknown>;

interface Ring {
  name?: string;
  value?: number;
  label?: Json & { color?: string };
  emphasis?: Json;
  arc?: Arc;
  children?: Ring[];
}

interface Sunburst {
  type?: string;
  radius?: unknown;
  data?: Ring[];
  label?: {
    rotate?: unknown;
    fontSize?: number;
    fontWeight?: string | number;
    fontFamily?: string;
    minAngle?: number;
  };
}

interface Title {
  text?: string;
  textStyle?: { fontSize?: number };
}

const FITTED = new Set([
  "rotate",
  "fontSize",
  "fontWeight",
  "fontFamily",
  "minAngle",
  "overflow",
]);
const HIDDEN = { show: false };
const EDGE = 4;
const TRUNCATION_MARGIN = 1;
const SMALLEST_LABEL = 18;
const SMALLEST_TOTAL = 9;
const TOTAL_HEIGHT = 14;

const shareOf = (radius: unknown): number | undefined => {
  const percent =
    typeof radius === "string" ? /^([\d.]+)%$/.exec(radius)?.[1] : undefined;
  return percent === undefined ? undefined : Number(percent) / 100;
};

const levelsOf = (rings: readonly Ring[]): number =>
  Math.max(0, ...rings.map(({ children }) => 1 + levelsOf(children ?? [])));

const chord = (radius: number, height: number): number =>
  2 * Math.sqrt(Math.max(radius ** 2 - height ** 2, 0));

const fitTotal = (title: unknown, radius: number, font: string): unknown => {
  if (!title || typeof title !== "object" || Array.isArray(title)) return title;
  const { text, textStyle } = title as Title;
  const size = textStyle?.fontSize;
  if (!text || size === undefined) return title;
  const room = chord(radius, TOTAL_HEIGHT) - 2 * EDGE;
  const width = textWidth(text, `700 ${size}px ${font}`);
  if (width <= room) return title;
  const fontSize = Math.max(Math.floor((size * room) / width), SMALLEST_TOTAL);
  return { ...title, textStyle: { ...textStyle, fontSize } };
};

export const fitRings = <T extends Json>(
  option: T,
  width: number,
  height: number,
): T => {
  const list = Array.isArray(option.series) ? (option.series as unknown[]) : [];
  const series = list[0] as Sunburst | undefined;
  if (series?.type !== "sunburst" || !series.data?.length) return option;
  const { data, label } = series;
  const [inner, outer] = (Array.isArray(series.radius) ? series.radius : []).map(
    shareOf,
  );
  if (inner === undefined || outer === undefined) return option;
  const half = Math.min(width, height) / 2;
  const family = (option.textStyle as { fontFamily?: string } | undefined)?.fontFamily;
  const font = family ?? "sans-serif";
  const title = fitTotal(option.title, half * inner, font);
  const size = label?.fontSize;
  if (
    size === undefined ||
    label?.rotate !== "radial" ||
    Object.keys(label).some((key) => !FITTED.has(key))
  ) {
    return title === option.title ? option : { ...option, title };
  }
  const nameFont = `${label.fontWeight ?? "normal"} ${size}px ${label.fontFamily ?? font}`;
  const smallest = ((label.minAngle ?? 0) * Math.PI) / 180;
  const thick = (half * (outer - inner)) / levelsOf(data);
  const total = data.reduce((sum, { value = 0 }) => sum + value, 0);
  const across = thick - 2 * EDGE;

  const along = (from: number, angle: number): number => {
    const middle = from + thick / 2;
    const arc = chord(from + thick - EDGE / 2, middle + size / 2);
    const sides =
      angle >= Math.PI
        ? Infinity
        : 2 * (middle - size / 2) * Math.tan(angle / 2) - 2 * EDGE;
    return Math.min(arc, sides);
  };

  const fitted = (ring: Ring, level: number): Ring => {
    const from = half * inner + thick * level;
    const angle = total ? (2 * Math.PI * (ring.value ?? 0)) / total : 0;
    const name = ring.name ?? "";
    const curved = canBend(name);
    const bent = curved
      ? Math.min(angle, Math.PI) * (from + thick / 2) - 2 * EDGE
      : along(from, angle);
    const needed = textWidth(name, nameFont);
    const tangential = bent >= needed || bent > across;
    const room = tangential ? bent : across;
    const fits = room >= needed;
    const legible = fits || room >= SMALLEST_LABEL;
    const children = ring.children?.map((child) => fitted(child, level + 1));
    if (curved && tangential) {
      const shown = angle >= smallest && thick >= size && legible;
      const text = shown ? shorten(name, room, nameFont) : "";
      return {
        ...ring,
        label: { ...ring.label, ...HIDDEN },
        emphasis: { label: HIDDEN },
        arc: text ? { text, font: nameFont, color: ring.label?.color } : undefined,
        children,
      };
    }
    return {
      ...ring,
      ...(legible ? {} : { emphasis: { label: HIDDEN } }),
      label: {
        ...ring.label,
        rotate: tangential ? "tangential" : "radial",
        width: fits ? Math.ceil(needed) + TRUNCATION_MARGIN : Math.floor(room),
        ...(legible ? {} : HIDDEN),
      },
      children,
    };
  };

  return {
    ...option,
    title,
    series: [
      { ...series, data: data.map((ring) => fitted(ring, 0)) },
      ...list.slice(1),
    ],
  };
};
