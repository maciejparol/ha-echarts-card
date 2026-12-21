import type { HomeAssistant } from "../ha";
import type { Config, Series, Threshold } from "../types";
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

export const limitEntities = (config: Config): string[] =>
  config.series.flatMap(({ limits }) =>
    (limits ?? []).flatMap(({ entity }) => (entity === undefined ? [] : [entity])),
  );

export const withLimits = (config: Config, hass: HomeAssistant): Config =>
  config.series.some(({ limits }) => limits)
    ? {
        ...config,
        series: config.series.map((series) =>
          series.limits ? { ...series, thresholds: resolved(series, hass) } : series,
        ),
      }
    : config;
