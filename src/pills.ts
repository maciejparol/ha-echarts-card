export type Extreme = "max" | "min";

type Side = "top" | "bottom" | "left" | "right";
type Align = "left" | "center" | "right";
type Vertical = "top" | "middle" | "bottom";
type Place = readonly [Side, Align, Vertical];

export interface Pill {
  extreme: Extreme;
  width: number;
  height: number;
}

export interface PillLabel {
  position: Side;
  distance: number;
  align: Align;
  verticalAlign: Vertical;
}

export interface PillGeometry {
  toPixel: (
    seriesId: string,
    coord: readonly [number, number],
  ) => readonly [number, number] | undefined;
  inside: (x: number, y: number) => boolean;
}

interface PillDatum {
  coord: [number, number];
  pill: Pill;
  label?: PillLabel;
}

export const PILL_SYMBOL = 7;
const DISTANCE = 8;
const FONT = "600 11px";
const PADDING = 16;
const HEIGHT = 20;
const CHARACTER = 7;

const PLACES: Record<Extreme, readonly Place[]> = {
  max: [
    ["top", "center", "bottom"],
    ["top", "right", "bottom"],
    ["top", "left", "bottom"],
    ["right", "left", "middle"],
    ["left", "right", "middle"],
    ["right", "left", "top"],
    ["left", "right", "top"],
    ["bottom", "center", "top"],
    ["bottom", "right", "top"],
    ["bottom", "left", "top"],
  ],
  min: [
    ["bottom", "center", "top"],
    ["bottom", "right", "top"],
    ["bottom", "left", "top"],
    ["right", "left", "middle"],
    ["left", "right", "middle"],
    ["right", "left", "bottom"],
    ["left", "right", "bottom"],
    ["top", "center", "bottom"],
    ["top", "right", "bottom"],
    ["top", "left", "bottom"],
  ],
};

const labelOf = ([position, align, verticalAlign]: Place): PillLabel => ({
  position,
  distance: DISTANCE,
  align,
  verticalAlign,
});

export const pillLabel = (extreme: Extreme): PillLabel =>
  labelOf(PLACES[extreme][0] ?? ["top", "center", "bottom"]);

let measure: CanvasRenderingContext2D | null | undefined;

const textWidth = (text: string, font: string): number => {
  measure ??=
    typeof document === "undefined"
      ? null
      : document.createElement("canvas").getContext("2d");
  if (!measure) return text.length * CHARACTER;
  measure.font = `${FONT} ${font}`;
  return measure.measureText(text).width;
};

export const pillOf = (extreme: Extreme, text: string, font: string): Pill => ({
  extreme,
  width: Math.ceil(textWidth(text, font)) + PADDING,
  height: HEIGHT,
});

const box = (
  [x, y]: readonly [number, number],
  [side, align, vertical]: Place,
  { width, height }: Pill,
): [number, number, number, number] => {
  const gap = DISTANCE + PILL_SYMBOL / 2;
  const anchorX = side === "left" ? x - gap : side === "right" ? x + gap : x;
  const anchorY = side === "top" ? y - gap : side === "bottom" ? y + gap : y;
  const left =
    align === "left"
      ? anchorX
      : align === "right"
        ? anchorX - width
        : anchorX - width / 2;
  const top =
    vertical === "top"
      ? anchorY
      : vertical === "bottom"
        ? anchorY - height
        : anchorY - height / 2;
  return [left, top, left + width, top + height];
};

export const placePill = (
  pill: Pill,
  at: readonly [number, number],
  inside: (x: number, y: number) => boolean,
): PillLabel => {
  const fits = PLACES[pill.extreme].find((place) => {
    const [left, top, right, bottom] = box(at, place, pill);
    return (
      inside(left, top) &&
      inside(right, top) &&
      inside(left, bottom) &&
      inside(right, bottom)
    );
  });
  return fits ? labelOf(fits) : pillLabel(pill.extreme);
};

const pillsOf = (series: unknown): PillDatum[] | undefined => {
  if (!series || typeof series !== "object") return undefined;
  const data = (series as { markPoint?: { data?: unknown } }).markPoint?.data;
  if (!Array.isArray(data)) return undefined;
  const pills = data.filter(
    (datum): datum is PillDatum =>
      typeof datum === "object" &&
      datum !== null &&
      "pill" in datum &&
      "coord" in datum,
  );
  return pills.length ? pills : undefined;
};

export const fitPills = (
  option: Record<string, unknown>,
  geometry: PillGeometry,
): Record<string, unknown>[] => {
  const patch: Record<string, unknown>[] = [];
  const list = Array.isArray(option.series) ? (option.series as unknown[]) : [];
  for (const series of list) {
    const pills = pillsOf(series);
    const id = (series as { id?: unknown }).id;
    if (!pills || typeof id !== "string") continue;
    let moved = false;
    for (const datum of pills) {
      const at = geometry.toPixel(id, datum.coord);
      if (!at) continue;
      const label = placePill(datum.pill, at, geometry.inside);
      if (
        datum.label?.position !== label.position ||
        datum.label.align !== label.align ||
        datum.label.verticalAlign !== label.verticalAlign
      ) {
        datum.label = label;
        moved = true;
      }
    }
    if (moved) {
      const markPoint = (series as { markPoint: Record<string, unknown> }).markPoint;
      patch.push({ id, markPoint: { data: markPoint.data } });
    }
  }
  return patch;
};
