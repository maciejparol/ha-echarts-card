import type { HomeAssistant } from "./ha";

export const stubConfig = (hass: HomeAssistant): Record<string, unknown> => {
  const entity = Object.values(hass.states).find(
    (state) =>
      state?.entity_id.startsWith("sensor.") &&
      typeof state.attributes.unit_of_measurement === "string" &&
      Number.isFinite(Number(state.state)),
  );
  return {
    graph_span: "24h",
    series: [{ entity: entity?.entity_id ?? "sensor.example", type: "area" }],
  };
};
