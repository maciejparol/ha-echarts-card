// The slice of the Home Assistant frontend API the card uses.

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
}

export interface EntityRegistryDisplayEntry {
  entity_id: string;
  display_precision?: number;
}

export interface HomeAssistant {
  states: Record<string, HassEntity | undefined>;
  entities?: Record<string, EntityRegistryDisplayEntry | undefined>;
  language: string;
  locale?: {
    language: string;
    number_format?:
      | "language"
      | "system"
      | "comma_decimal"
      | "decimal_comma"
      | "space_comma"
      | "none";
    time_format?: "language" | "system" | "12" | "24";
    time_zone?: "local" | "server";
  };
  config: { time_zone: string };
  themes?: { darkMode?: boolean; theme?: string };
  callWS(message: Record<string, unknown>): Promise<unknown>;
  formatEntityState?: (stateObj: HassEntity, state?: string) => string;
}

export interface LovelaceCardConfig {
  type: string;
  [key: string]: unknown;
}

/** Ask the frontend to open the more-info dialog of an entity. */
export const moreInfo = (element: HTMLElement, entityId: string): void => {
  element.dispatchEvent(
    new CustomEvent("hass-more-info", {
      detail: { entityId },
      bubbles: true,
      composed: true,
    }),
  );
};
