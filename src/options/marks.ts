import { toNumber } from "../data/history";
import { entityName } from "../ha";
import {
  LINE_FONT,
  LINE_GAP,
  LINE_LABEL,
  NOW_LABEL,
  textWidth,
  type FitLine,
} from "../labels";
import { alpha } from "../theme";
import type { MarkLine, Series } from "../types";
import { tooltipRow, type BuildContext, type Json } from "./common";
import { ACTIVE } from "./grid";

interface Interval {
  from: number;
  to: number;
  state: string;
}

const matches = (marks: Series["marks"], state: string): boolean => {
  if (marks?.states) return marks.states.includes(state);
  if (marks?.above !== undefined || marks?.below !== undefined) {
    const value = toNumber(state);
    return (
      value !== null &&
      (marks.above === undefined || value > marks.above) &&
      (marks.below === undefined || value < marks.below)
    );
  }
  return ACTIVE.has(state);
};

export interface LinePlace {
  axis: number;
  value: number;
  unit: string | undefined;
}

export const markAreas = (context: BuildContext): Series[] =>
  context.config.series.filter((series) => series.role === "mark_area");

export const intervals = (context: BuildContext, series: Series): Interval[] => {
  const { span, now } = context;
  const states = context.data[series.index]?.states ?? [];
  const until = Math.min(now, span.end);
  const result: Interval[] = [];
  states.forEach((state, index) => {
    if (!matches(series.marks, state.s)) return;
    const from = Math.max(state.t, span.start);
    const to = Math.min(states[index + 1]?.t ?? until, span.end);
    if (to <= from) return;
    const last = result[result.length - 1];
    if (last?.to === from && last.state === state.s) last.to = to;
    else result.push({ from, to, state: state.s });
  });
  return result;
};

export const areaItems = (context: BuildContext): Json[] =>
  markAreas(context).map((series) => {
    const color = context.colors[series.index] ?? context.theme.primary;
    return {
      id: series.id,
      name: context.names[series.index],
      type: "line",
      data: [],
      yAxisIndex: 0,
      z: 0,
      silent: true,
      itemStyle: { color },
      lineStyle: { color },
      tooltip: { show: false },
      markArea: {
        silent: true,
        itemStyle: { color: alpha(color, context.theme.dark ? 0.16 : 0.11) },
        data: intervals(context, series).map((interval) => [
          { xAxis: interval.from },
          { xAxis: interval.to },
        ]),
      },
    };
  });

export const areaRows = (context: BuildContext, at: number): string[] =>
  markAreas(context).flatMap((series) => {
    const found = intervals(context, series).find(
      (interval) => interval.from <= at && at < interval.to,
    );
    if (!found) return [];
    const entity = context.hass.states[series.entity];
    const name = context.names[series.index] ?? series.entity;
    const label =
      entity && context.hass.formatEntityState && !series.attribute
        ? context.hass.formatEntityState(entity, found.state)
        : found.state;
    const single = series.marks?.states?.length === 1;
    return [
      tooltipRow(
        alpha(context.colors[series.index] ?? context.theme.primary, 0.5),
        name,
        single || label.toLowerCase() === name.toLowerCase() ? "" : label,
      ),
    ];
  });

const lineValue = (context: BuildContext, line: MarkLine): number | null => {
  if (line.value !== undefined) return line.value;
  const entity = line.entity ? context.hass.states[line.entity] : undefined;
  if (!entity) return null;
  return toNumber(
    line.attribute === undefined ? entity.state : entity.attributes[line.attribute],
  );
};

interface LineApi {
  coord(value: number[]): number[];
}

interface LineParams {
  coordSys: { x: number; y: number; width: number; height: number };
}

const untilNow = (
  context: BuildContext,
  { value, width }: FitLine,
  text: string,
  color: string,
): Json => {
  const { now, theme, t } = context;
  const nowWidth = textWidth(t("now"), `${LINE_FONT}px ${theme.font}`);
  return {
    type: "custom",
    z: 5,
    animation: false,
    renderItem: ({ coordSys: plot }: LineParams, api: LineApi) => {
      const [at = 0, y = 0] = api.coord([now, value]);
      const edge = plot.x + plot.width;
      const end = Math.min(at, edge);
      if (end <= plot.x || y < plot.y - 1 || y > plot.y + plot.height + 1) return null;
      const above = y - LINE_LABEL >= plot.y;
      const clear = at > edge || y - LINE_LABEL - LINE_GAP - nowWidth >= plot.y;
      const first = plot.x + LINE_GAP;
      const before = end - (clear ? LINE_GAP : NOW_LABEL) - width;
      const after = end + LINE_GAP;
      const fits = after + width <= edge;
      return {
        type: "group",
        children: [
          {
            type: "line",
            shape: { x1: plot.x, y1: y, x2: end, y2: y },
            style: { stroke: color, lineWidth: 1.5, lineDash: [6, 4] },
          },
          {
            type: "text",
            x: before >= first ? before : fits ? after : first,
            y: above ? y - LINE_GAP : y + LINE_GAP,
            style: {
              text,
              fill: color,
              font: `600 ${LINE_FONT}px ${theme.font}`,
              verticalAlign: above ? "bottom" : "top",
            },
          },
        ],
      };
    },
  };
};

export const lineItems = (
  context: BuildContext,
  place: (line: MarkLine, value: number, unit: string | undefined) => LinePlace,
): Json[] => {
  const { theme, fmt, hass, now, span } = context;
  return context.config.markLines.flatMap((line, position): Json[] => {
    const stops = line.extendTo === "now" && now < span.end;
    if (stops && now <= span.start) return [];
    const state = lineValue(context, line);
    if (state === null) return [];
    const entity = line.entity ? hass.states[line.entity] : undefined;
    const own = entity?.attributes.unit_of_measurement;
    const { axis, value, unit } = place(
      line,
      state,
      line.attribute === undefined && typeof own === "string" ? own : undefined,
    );
    const name = entityName(hass, line.entity, line.name) ?? "";
    const color = line.color ? context.resolve(line.color) : theme.secondary;
    const text = `${name}  ${fmt.value(value, unit)}`.trim();
    const fitLine: FitLine = {
      value,
      width: Math.ceil(textWidth(text, `600 ${LINE_FONT}px ${theme.font}`)),
    };
    const common = {
      id: `mark-line-${position}`,
      data: [[null, value]],
      yAxisIndex: axis,
      silent: true,
      tooltip: { show: false },
    };
    if (stops) return [{ ...common, ...untilNow(context, fitLine, text, color) }];
    return [
      {
        ...common,
        type: "line",
        symbol: "none",
        fitLine,
        markLine: {
          silent: true,
          symbol: ["none", "none"],
          animation: false,
          data: [{ yAxis: value }],
          lineStyle: { color, type: [6, 4], width: 1.5 },
          label: {
            position: "insideEndTop",
            color,
            fontSize: LINE_FONT,
            fontWeight: 600,
            formatter: () => text,
          },
        },
      },
    ];
  });
};
