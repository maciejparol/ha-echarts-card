import type { HomeAssistant } from "../ha";
import type { Config, End, Series, Threshold, YAxisConfig } from "../types";
import { toNumber } from "./history";

const readEnd = (
  { entity: id, attribute, transform }: End,
  hass: HomeAssistant,
): number | null => {
  const entity = hass.states[id];
  const number = toNumber(
    attribute === undefined ? entity?.state : entity?.attributes[attribute],
  );
  return number !== null && transform
    ? toNumber(transform(number, hass, entity))
    : number;
};

const resolved = (series: Series, hass: HomeAssistant): Threshold[] =>
  (series.limits ?? [])
    .flatMap(({ value: fixed, entity: id, attribute, transform, color, name }) => {
      const value =
        fixed ??
        (id === undefined ? null : readEnd({ entity: id, attribute, transform }, hass));
      if (value === null) return [];
      return [name === undefined ? { value, color } : { value, color, name }];
    })
    .sort((a, b) => a.value - b.value);

const withEnds = (series: Series, hass: HomeAssistant): Series => {
  const { min, max } = series.ends ?? {};
  return {
    ...series,
    ...(min ? { min: readEnd(min, hass) ?? undefined } : {}),
    ...(max ? { max: readEnd(max, hass) ?? undefined } : {}),
  };
};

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
  ...config.series.flatMap(({ limits = [], ends }) =>
    [...limits, ends?.min, ends?.max].flatMap((source) => source?.entity ?? []),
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
        series: config.series.map((series) => ({
          ...(series.ends ? withEnds(series, hass) : series),
          ...(series.limits ? { thresholds: resolved(series, hass) } : {}),
        })),
      }
    : config;
