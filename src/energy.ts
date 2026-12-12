import type { HomeAssistant } from "./ha";
import type { Span } from "./span";
import { addUnits, startOf } from "./span";
import type { StatPeriod } from "./types";

interface EnergyData {
  start: Date;
  end?: Date;
}

interface EnergyCollection {
  subscribe(callback: (data: EnergyData) => void): () => void;
}

export const DEFAULT_COLLECTION = "energy";

const isCollection = (found: unknown): found is EnergyCollection =>
  typeof (found as Partial<EnergyCollection> | undefined)?.subscribe === "function";

export const energyCollection = (
  hass: HomeAssistant,
  key: string,
): EnergyCollection | undefined => {
  const connection = (hass as { connection?: Record<string, unknown> }).connection;
  const keys =
    key === DEFAULT_COLLECTION && hass.panelUrl
      ? [`${key}_${hass.panelUrl}`, key]
      : [key];
  return keys.map((name) => connection?.[`_${name}`]).find(isCollection);
};

export const energySpan = (data: EnergyData, now: number): Span => {
  const start = data.start.getTime();
  const last = data.end?.getTime();
  const end =
    last === undefined
      ? addUnits(startOf(now, "day"), "day", 1)
      : last % 1000 === 999
        ? last + 1
        : last;
  return { start, end };
};

export const periodFor = (span: Span): StatPeriod => {
  const days = (span.end - span.start) / 86_400_000;
  if (days > 35) return "month";
  if (days > 2) return "day";
  return "hour";
};
