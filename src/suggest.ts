import { calendarDuration } from "./duration";
import { formatter } from "./format";
import type { HomeAssistant } from "./ha";
import { localizer } from "./localize";

interface Suggestion {
  label?: string;
  config: Record<string, unknown>;
}

const TYPE = "custom:echarts-card";

const NUMBERS = new Set(["counter", "input_number", "number"]);

const STATES = new Set([
  "alarm_control_panel",
  "binary_sensor",
  "climate",
  "cover",
  "device_tracker",
  "fan",
  "humidifier",
  "input_boolean",
  "input_select",
  "lawn_mower",
  "light",
  "lock",
  "media_player",
  "person",
  "select",
  "siren",
  "sun",
  "switch",
  "vacuum",
  "valve",
  "water_heater",
]);

const DATES = new Set<unknown>(["date", "timestamp"]);

export const suggestionsFor = (
  hass: HomeAssistant,
  entityId: string,
): Suggestion | Suggestion[] | null => {
  const entity = hass.states[entityId];
  if (!entity) return null;
  const domain = entityId.split(".")[0] ?? "";
  const { attributes, state } = entity;
  const t = localizer(hass.locale?.language ?? hass.language);
  const fmt = formatter(hass);

  const over = (graph_span: string, config: Record<string, unknown>): Suggestion => {
    const length = fmt.length(calendarDuration(graph_span)) ?? graph_span;
    return {
      label: t("range.last").replace("{length}", length),
      config: { type: TYPE, graph_span, ...config },
    };
  };
  const timeline = (series: Record<string, unknown> = {}): Suggestion => ({
    config: {
      type: TYPE,
      chart_type: "timeline",
      graph_span: "24h",
      series: [{ entity: entityId, ...series }],
    },
  });

  if (domain === "weather") {
    return {
      config: {
        type: TYPE,
        series: [
          { entity: entityId, forecast: "hourly", show: { weather_icons: true } },
        ],
      },
    };
  }
  if (domain === "climate" && "hvac_action" in attributes) {
    return timeline({ attribute: "hvac_action" });
  }
  if (STATES.has(domain)) return timeline();

  const { state_class: stateClass, device_class: deviceClass } = attributes;
  const numeric =
    NUMBERS.has(domain) ||
    attributes.unit_of_measurement !== undefined ||
    stateClass !== undefined ||
    (state.trim() !== "" && Number.isFinite(Number(state)));
  if (domain !== "sensor" && !NUMBERS.has(domain)) return null;
  if (!numeric) return DATES.has(deviceClass) ? null : timeline();

  if (stateClass === "total" || stateClass === "total_increasing") {
    const series = [
      {
        entity: entityId,
        type: "column",
        statistics: { type: "change", period: "day" },
      },
    ];
    return ["7d", "30d"].map((length) =>
      over(length, { span: { end: "day" }, series }),
    );
  }
  const series = [{ entity: entityId, type: "area" }];
  return ["24h", "7d"].map((length) => over(length, { series }));
};
