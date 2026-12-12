const FAMILIES: readonly Readonly<Record<string, number>>[] = [
  { mW: 1e-3, W: 1, kW: 1e3, MW: 1e6, GW: 1e9, TW: 1e12 },
  {
    Wh: 1,
    kWh: 1e3,
    MWh: 1e6,
    GWh: 1e9,
    TWh: 1e12,
    J: 1 / 3600,
    kJ: 1 / 3.6,
    MJ: 1e3 / 3.6,
    GJ: 1e6 / 3.6,
  },
  { mVA: 1e-3, VA: 1, kVA: 1e3 },
  { mvar: 1e-3, var: 1, kvar: 1e3 },
  { mV: 1e-3, V: 1, kV: 1e3, MV: 1e6 },
  { mA: 1e-3, A: 1 },
  { Hz: 1, kHz: 1e3, MHz: 1e6, GHz: 1e9 },
  {
    Pa: 1,
    hPa: 100,
    mbar: 100,
    kPa: 1e3,
    bar: 1e5,
    psi: 6894.757,
    mmHg: 133.322,
    inHg: 3386.389,
  },
  {
    mm: 1e-3,
    cm: 1e-2,
    m: 1,
    km: 1e3,
    in: 0.0254,
    ft: 0.3048,
    yd: 0.9144,
    mi: 1609.344,
  },
  { "m/s": 1, "km/h": 1 / 3.6, mph: 0.44704, kn: 1852 / 3600, "ft/s": 0.3048 },
  { mL: 1e-3, L: 1, "m³": 1e3, "ft³": 28.316847, gal: 3.785412 },
  {
    "L/h": 1,
    "L/min": 60,
    "L/s": 3600,
    "m³/h": 1e3,
    "ft³/min": 1699.0108,
    "gal/min": 227.12471,
  },
  { mg: 1e-3, g: 1, kg: 1e3, oz: 28.349523, lb: 453.59237 },
  { ms: 1e-3, s: 1, min: 60, h: 3600, d: 86_400 },
  { K: 1, "°C": 1, "°F": 5 / 9 },
];

const OFFSETS = new Map([
  ["°C", 273.15],
  ["°F", (459.67 * 5) / 9],
]);

const UNITS = new Map(
  FAMILIES.flatMap((units, family) =>
    Object.entries(units).map(([unit, scale]) => [
      unit,
      { family, scale, offset: OFFSETS.get(unit) ?? 0 },
    ]),
  ),
);

export const convert = (
  value: number,
  from: string | undefined,
  to: string | undefined,
): number | undefined => {
  if (from === to) return value;
  const own = UNITS.get(from ?? "");
  const other = UNITS.get(to ?? "");
  if (!own || own.family !== other?.family) return undefined;
  return (value * own.scale + own.offset - other.offset) / other.scale;
};
