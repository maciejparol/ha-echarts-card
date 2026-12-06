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
