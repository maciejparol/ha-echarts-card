export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
}

interface EntityRegistryDisplayEntry {
  entity_id: string;
  display_precision?: number;
}

export interface NamePart {
  type: string;
  text?: string | number;
}

export type EntityName = string | NamePart[];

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
  config: { time_zone: string; version?: string };
  panelUrl?: string;
  themes?: { darkMode?: boolean; theme?: string };
  callWS(message: Record<string, unknown>): Promise<unknown>;
  formatEntityState?: (stateObj: HassEntity, state?: string) => string;
  formatEntityName?: (stateObj: HassEntity, name: NamePart[]) => string;
}

export interface LovelaceCardConfig {
  type: string;
  [key: string]: unknown;
}

export const isStatistic = (id: unknown): boolean =>
  typeof id === "string" && id.includes(":");

export const entityName = (
  hass: HomeAssistant,
  entityId: string | undefined,
  name?: EntityName,
): string | undefined => {
  if (typeof name === "string") return name;
  if (name?.every((part) => part.type === "text")) {
    return name.map((part) => part.text ?? "").join(" ");
  }
  const entity = entityId === undefined ? undefined : hass.states[entityId];
  if (!entity) return undefined;
  const composed = name && hass.formatEntityName?.(entity, name);
  if (composed) return composed;
  const friendly = entity.attributes.friendly_name;
  return typeof friendly === "string" ? friendly : undefined;
};

export const moreInfo = (element: HTMLElement, entityId: string): void => {
  element.dispatchEvent(
    new CustomEvent("hass-more-info", {
      detail: { entityId },
      bubbles: true,
      composed: true,
    }),
  );
};
