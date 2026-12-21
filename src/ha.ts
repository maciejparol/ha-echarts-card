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
  device_id?: string;
  hidden?: boolean;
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
    first_weekday?: string;
  };
  config: {
    time_zone: string;
    version?: string;
    unit_system?: { temperature?: string };
  };
  panelUrl?: string;
  themes?: { darkMode?: boolean; theme?: string };
  callWS(message: Record<string, unknown>): Promise<unknown>;
  formatEntityState?: (stateObj: HassEntity, state?: string) => string;
  formatEntityName?: (stateObj: HassEntity, name: NamePart[]) => string;
}

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
const FROM_SUNDAY = /^(?:en(?:-US|-CA|-AU)?|he|hi|ja|ko|pt(?:-BR)?|th|zh.*)$/i;

type WeekLocale = Intl.Locale & {
  getWeekInfo?: () => { firstDay: number };
  weekInfo?: { firstDay: number };
};

const weekdays = new Map<string, number>();

const weekdayOf = (language: string): number => {
  const known = weekdays.get(language);
  if (known !== undefined) return known;
  let first = FROM_SUNDAY.test(language) ? 0 : 1;
  try {
    const locale = new Intl.Locale(language) as WeekLocale;
    first = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? first;
  } catch {
    first = 1;
  }
  weekdays.set(language, first % 7);
  return first % 7;
};

export const firstWeekday = (hass: HomeAssistant | undefined): number => {
  const chosen = WEEKDAYS.indexOf(hass?.locale?.first_weekday ?? "");
  if (chosen >= 0) return chosen;
  return weekdayOf(hass?.locale?.language ?? hass?.language ?? "en-GB");
};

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
