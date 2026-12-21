import type { Condition } from "../data/forecast";
import type { Json } from "./common";

const SUN = "#F59E0B";
const MOON = "#8B9DC3";
const CLOUD = "#94A3B8";
const RAIN = "#3B82F6";
const SNOW = "#38BDF8";

type Part = [path: string, color: string, line?: number];

const cloud = (up = 0): Part => [
  `M7 ${18 - up}a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.6 1.6A3.8 3.8 0 0 1 17.5 ${18 - up}z`,
  CLOUD,
];
const DISC: Part = ["M12 7a5 5 0 1 0 .01 0z", SUN];
const RAYS: Part = [
  "M12 1.5v2.5M12 20v2.5M1.5 12H4M20 12h2.5M4.6 4.6l1.7 1.7M17.7 17.7l1.7 1.7M4.6 19.4l1.7-1.7M17.7 6.3l1.7-1.7",
  SUN,
  2,
];
const BEHIND: Part = ["M16 3a5 5 0 1 0 .01 0z", SUN];
const DROPS: Part = ["M8.5 17l-1 3.5M13 17l-1 3.5M17.5 17l-1 3.5", RAIN, 1.8];
const POURING: Part = [
  "M7 17l-1.7 5.5M10.5 17l-1.7 5.5M14 17l-1.7 5.5M17.5 17l-1.7 5.5",
  RAIN,
  2,
];
const FLAKES: Part = [
  "M7.5 18v.01M12.5 18v.01M17 18v.01M10 21.5v.01M15 21.5v.01",
  SNOW,
  2.6,
];
const SLEET: Part = ["M8.5 17l-1 3.5M17 17l-1 3.5", RAIN, 1.8];
const FLAKE: Part = ["M12.5 18v.01M11.5 21.5v.01", SNOW, 2.6];
const STONES: Part = ["M8 18.5v.01M12.5 20.5v.01M17 18.5v.01", SNOW, 3.6];
const BOLT: Part = ["M13.5 12l-4 6h3l-1.5 5 5-7h-3l2-4z", SUN];
const MIST: Part = ["M4 8h16M6 12h14M4 16h14", CLOUD, 2.2];
const WIND: Part = [
  "M3 9h11a2.8 2.8 0 1 0-2.8-2.8M3 13h15a2.8 2.8 0 1 1-2.8 2.8M3 17h8",
  CLOUD,
  2,
];
const WARNING: Part = ["M12 4L2.5 20h19zM12 10v4.5M12 17.2v.01", SUN, 2];

const ICONS: Readonly<Record<string, Part[]>> = {
  sunny: [DISC, RAYS],
  "clear-night": [["M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z", MOON]],
  partlycloudy: [BEHIND, cloud()],
  cloudy: [cloud()],
  fog: [MIST],
  rainy: [cloud(3), DROPS],
  pouring: [cloud(3), POURING],
  snowy: [cloud(3), FLAKES],
  "snowy-rainy": [cloud(3), SLEET, FLAKE],
  hail: [cloud(3), STONES],
  lightning: [cloud(3), BOLT],
  "lightning-rainy": [cloud(3), SLEET, BOLT],
  windy: [WIND],
  "windy-variant": [WIND],
  exceptional: [WARNING],
};

const BOX = 24;
const SIZE = 20;
const APART = 32;
const STEPS = [1, 2, 3, 4, 6, 8, 12, 24];

export const ICON_ROW = 26;
export const UNIT_ROW = 24;

interface Params {
  dataIndex: number;
  coordSys: { x: number; y: number; width: number };
}

interface Api {
  coord(value: number[]): number[];
}

export const weatherItem = (
  id: string,
  name: string | undefined,
  yAxisIndex: number,
  conditions: readonly Condition[],
  above: number,
): Json => ({
  id: `${id}-weather`,
  name,
  type: "custom",
  yAxisIndex,
  data: conditions.map(([at]) => [at, null]),
  z: 5,
  silent: true,
  animation: false,
  tooltip: { show: false },
  legendHoverLink: false,
  renderItem: ({ dataIndex, coordSys: plot }: Params, api: Api) => {
    const [at, condition] = conditions[dataIndex] ?? [0, ""];
    const parts = ICONS[condition];
    const x = api.coord([at, 0])[0] ?? Number.NaN;
    if (!parts || !(x >= plot.x - 1 && x <= plot.x + plot.width + 1)) return null;
    const from = conditions[0]?.[0] ?? 0;
    const to = conditions.at(-1)?.[0] ?? 0;
    const width = (api.coord([to, 0])[0] ?? 0) - (api.coord([from, 0])[0] ?? 0);
    const step = width / Math.max(1, conditions.length - 1);
    const every = STEPS.find((count) => count * step >= APART) ?? STEPS.at(-1) ?? 1;
    if (conditions.length > 1 && dataIndex % every !== 0) return null;
    const scale = SIZE / BOX;
    return {
      type: "group",
      x: x - SIZE / 2,
      y: plot.y - above - SIZE - 2,
      scaleX: scale,
      scaleY: scale,
      children: parts.map(([pathData, color, line]) => ({
        type: "path",
        shape: { pathData },
        style: line
          ? {
              fill: "none",
              stroke: color,
              lineWidth: line,
              lineCap: "round",
              lineJoin: "round",
            }
          : { fill: color },
      })),
    };
  },
});
