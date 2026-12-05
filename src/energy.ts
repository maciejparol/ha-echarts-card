import type { HomeAssistant } from "./ha";
import type { Span } from "./span";
import { addUnits, startOf } from "./span";
import type { StatPeriod } from "./types";

interface EnergyData {
  start: Date;
  end?: Date;
}

export interface EnergyCollection {
  subscribe(callback: (data: EnergyData) => void): () => void;
}

export const energyCollection = (
  hass: HomeAssistant,
  key: string,
): EnergyCollection | undefined => {
  const connection = (hass as { connection?: Record<string, unknown> }).connection;
  const found = connection?.[`_${key}`] as Partial<EnergyCollection> | undefined;
  return typeof found?.subscribe === "function"
    ? (found as EnergyCollection)
    : undefined;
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
