const CHARACTER = 7;

let measure: CanvasRenderingContext2D | null | undefined;

export const textWidth = (text: string, font: string): number => {
  measure ??=
    typeof document === "undefined"
      ? null
      : document.createElement("canvas").getContext("2d");
  if (!measure) return text.length * CHARACTER;
  measure.font = font;
  return measure.measureText(text).width;
};

export interface FitLabel {
  span: number;
  width: number;
}

export const fitLabels = (
  option: Record<string, unknown>,
  toPixel: (value: number) => number | undefined,
): Record<string, unknown>[] => {
  const patch: Record<string, unknown>[] = [];
  const list = Array.isArray(option.series) ? (option.series as unknown[]) : [];
  for (const series of list) {
    if (!series || typeof series !== "object") continue;
    const { id, fitLabel, label } = series as {
      id?: unknown;
      fitLabel?: FitLabel;
      label?: { show?: boolean };
    };
    if (typeof id !== "string" || !fitLabel || !label) continue;
    const from = toPixel(0);
    const to = toPixel(fitLabel.span);
    if (from === undefined || to === undefined) continue;
    const show = Math.abs(to - from) >= fitLabel.width;
    if (label.show !== show) {
      label.show = show;
      patch.push({ id, label: { show } });
    }
  }
  return patch;
};

const LINE_LABEL = 16;

export const fitLineLabels = (
  option: Record<string, unknown>,
  hasRoom: (axis: number, value: number, above: number) => boolean | undefined,
): Record<string, unknown>[] => {
  const patch: Record<string, unknown>[] = [];
  const list = Array.isArray(option.series) ? (option.series as unknown[]) : [];
  for (const series of list) {
    if (!series || typeof series !== "object") continue;
    const { id, fitLine, yAxisIndex, markLine } = series as {
      id?: unknown;
      fitLine?: number;
      yAxisIndex?: number;
      markLine?: { label?: { position?: string } };
    };
    const label = markLine?.label;
    if (typeof id !== "string" || fitLine === undefined || !label) continue;
    const room = hasRoom(yAxisIndex ?? 0, fitLine, LINE_LABEL);
    if (room === undefined) continue;
    const position = room ? "insideEndTop" : "insideEndBottom";
    if (label.position !== position) {
      label.position = position;
      patch.push({ id, markLine: { label: { position } } });
    }
  }
  return patch;
};
