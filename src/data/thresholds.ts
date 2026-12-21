import type { HomeAssistant } from "../ha";
import type { Config, Series, Threshold, YAxisConfig } from "../types";
import { toNumber } from "./history";

const resolved = (series: Series, hass: HomeAssistant): Threshold[] =>
  (series.limits ?? [])
    .flatMap(({ value: fixed, entity: id, attribute, transform, color, name }) => {
      const entity = id === undefined ? undefined : hass.states[id];
      const state =
        attribute === undefined ? entity?.state : entity?.attributes[attribute];
      const number = fixed ?? toNumber(state);
      const value =
        number !== null && fixed === undefined && transform
          ? toNumber(transform(number, hass, entity))
          : number;
      if (value === null) return [];
      return [name === undefined ? { value, color } : { value, color, name }];
    })
    .sort((a, b) => a.value - b.value);

const BOUND = /^\s*(~?)\s*([a-z_][a-z0-9_]*\.[a-z0-9_]+)\s*$/;

type AxisEnd = YAxisConfig["min"];

const sourceOf = (end: AxisEnd): { soft: string; entity: string } | undefined => {
  const [, soft, entity] = (typeof end === "string" ? BOUND.exec(end) : null) ?? [];
  return soft === undefined || entity === undefined ? undefined : { soft, entity };
};

export const isEntityBound = (end: AxisEnd): boolean => sourceOf(end) !== undefined;

const boundOf = (end: AxisEnd, hass: HomeAssistant): AxisEnd => {
  const source = sourceOf(end);
  if (!source) return end;
  const value = toNumber(hass.states[source.entity]?.state);
  if (value === null) return undefined;
  return source.soft ? `~${value}` : value;
};

export const limitEntities = (config: Config): string[] => [
  ...config.series.flatMap(({ limits }) =>
    (limits ?? []).flatMap(({ entity }) => (entity === undefined ? [] : [entity])),
  ),
  ...config.yaxis.flatMap(({ min, max }) =>
    [min, max].flatMap((end) => sourceOf(end)?.entity ?? []),
  ),
];

export const withLimits = (config: Config, hass: HomeAssistant): Config =>
  limitEntities(config).length > 0
    ? {
        ...config,
        yaxis: config.yaxis.map((axis) => ({
          ...axis,
          min: boundOf(axis.min, hass),
          max: boundOf(axis.max, hass),
        })),
        series: config.series.map((series) =>
          series.limits ? { ...series, thresholds: resolved(series, hass) } : series,
        ),
      }
    : config;
