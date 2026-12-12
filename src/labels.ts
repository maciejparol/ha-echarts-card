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

export interface FitLine {
  value: number;
  width: number;
}

export interface FitNow {
  at: number;
  from: number;
  to: number;
  width: number;
}

export interface LinePlot {
  hasRoom: (axis: number, value: number, above: number) => boolean | undefined;
  toPixel: (time: number) => number | undefined;
}

export const LINE_FONT = 10;
export const LINE_LABEL = 16;
export const LINE_GAP = 5;
export const NOW_LABEL = 18;

const nowOf = (list: readonly unknown[]): FitNow | undefined => {
  for (const series of list) {
    const now = (series as { fitNow?: FitNow } | null)?.fitNow;
    if (now) return now;
  }
  return undefined;
};

const sideOf = (width: number, now: FitNow, plot: LinePlot): "Start" | "End" => {
  const at = plot.toPixel(now.at);
  const left = plot.toPixel(now.from);
  const right = plot.toPixel(now.to);
  if (at === undefined || left === undefined || right === undefined) return "End";
  const room = width + 2 * LINE_GAP;
  const covered = at > right - room && at - NOW_LABEL < right;
  return covered && at - NOW_LABEL > left + room ? "Start" : "End";
};

export const fitLineLabels = (
  option: Record<string, unknown>,
  plot: LinePlot,
): Record<string, unknown>[] => {
  const patch: Record<string, unknown>[] = [];
  const list = Array.isArray(option.series) ? (option.series as unknown[]) : [];
  const now = nowOf(list);
  for (const series of list) {
    if (!series || typeof series !== "object") continue;
    const {
      id,
      fitLine,
      yAxisIndex = 0,
      markLine,
    } = series as {
      id?: unknown;
      fitLine?: FitLine;
      yAxisIndex?: number;
      markLine?: { label?: { position?: string } };
    };
    const label = markLine?.label;
    if (typeof id !== "string" || !fitLine || !label) continue;
    const { value, width } = fitLine;
    const room = plot.hasRoom(yAxisIndex, value, LINE_LABEL);
    if (room === undefined) continue;
    const beside =
      now && !plot.hasRoom(yAxisIndex, value, LINE_LABEL + LINE_GAP + now.width);
    const side = beside ? sideOf(width, now, plot) : "End";
    const position = `inside${side}${room ? "Top" : "Bottom"}`;
    if (label.position !== position) {
      label.position = position;
      patch.push({ id, markLine: { label: { position } } });
    }
  }
  return patch;
};
