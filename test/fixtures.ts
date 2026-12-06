import { vi } from "vitest";
import { normalizeConfig } from "../src/config";
import type { Computed } from "../src/data/series";
import { formatter } from "../src/format";
import type { HassEntity, HomeAssistant } from "../src/ha";
import { localizer } from "../src/localize";
import type { BuildContext } from "../src/options";
import { PALETTE, type Theme } from "../src/theme";

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
/** Saturday, 5 December 2026, noon, in the time zone the tests run in. */
export const NOW = new Date(2026, 11, 5, 12, 0, 0).getTime();

export const entity = (
  entityId: string,
  state: string,
  attributes: Record<string, unknown> = {},
  at = NOW,
): HassEntity => ({
  entity_id: entityId,
  state,
  attributes,
  last_changed: new Date(at).toISOString(),
  last_updated: new Date(at).toISOString(),
});

export const fakeHass = (
  states: HassEntity[] = [],
  callWS: (message: Record<string, unknown>) => Promise<unknown> = vi.fn(() =>
    Promise.resolve({}),
  ),
): HomeAssistant => ({
  states: Object.fromEntries(states.map((state) => [state.entity_id, state])),
  entities: {},
  language: "en",
  locale: {
    language: "en",
    number_format: "language",
    time_format: "24",
    time_zone: "local",
  },
  config: { time_zone: "Europe/Warsaw" },
  themes: { darkMode: false },
  callWS,
});

export const THEME: Theme = {
  dark: false,
  text: "#111111",
  secondary: "#666666",
  divider: "#dddddd",
  background: "#ffffff",
  primary: "#03a9f4",
  font: "Roboto",
  palette: PALETTE,
};

/** A build context for a configuration and its computed data. */
export const buildContext = (
  raw: Record<string, unknown>,
  data: Computed[],
  hass: HomeAssistant = fakeHass(),
): BuildContext => {
  const config = normalizeConfig({ type: "custom:echarts-card", ...raw });
  return {
    config,
    data,
    colors: config.series.map(
      (_, index) => PALETTE[index % PALETTE.length] ?? "#000000",
    ),
    names: config.series.map((series) => series.name ?? series.entity),
    units: config.series.map((series) => series.unit),
    decimals: config.series.map(() => undefined),
    theme: THEME,
    fmt: formatter(hass),
    t: localizer("en"),
    hass,
    span: { start: NOW - DAY, end: NOW },
    now: NOW,
    resolve: (color) => color,
    still: false,
    tools: { table: vi.fn(), csv: vi.fn() },
  };
};

export const computed = (
  points: Computed["points"],
  extra: Partial<Computed> = {},
): Computed => {
  const values = points.flatMap(([, value]) => (value === null ? [] : [value]));
  return {
    points,
    value: values[values.length - 1] ?? null,
    first: values[0] ?? null,
    ...extra,
  };
};
