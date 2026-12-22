import type { EnergyFlow, FlowKind } from "../data/flow";
import { entityName } from "../ha";
import { textWidth } from "../labels";
import { alpha } from "../theme";
import {
  baseOption,
  formatSeriesValue,
  legendOption,
  liveOption,
  thresholdColor,
  tooltipRow,
  tooltipStyle,
  tooltipTitle,
  visible,
  type BuildContext,
  type Json,
} from "./common";

interface Slice {
  index: number;
  name: string;
  value: number;
  color: string;
}

const slices = (context: BuildContext): Slice[] =>
  visible(context).flatMap((series) => {
    const value = context.data[series.index]?.value ?? null;
    if (value === null) return [];
    return [
      {
        index: series.index,
        name: context.names[series.index] ?? series.entity,
        value,
        color: context.colors[series.index] ?? context.theme.primary,
      },
    ];
  });

export const shared = (context: BuildContext, items: { index: number }[]) => {
  const units = new Set(items.map((item) => context.units[item.index]));
  const first = items[0]?.index ?? 0;
  return units.size === 1 ? first : undefined;
};

export const niceCeil = (value: number): number => {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((factor) => factor * power >= value) ?? 10;
  return step * power;
};

export const buildPie = (context: BuildContext): Json => {
  const { config, theme, fmt, t } = context;
  const items = slices(context);
  const donut = config.chartType === "donut";
  const rose = config.chartType === "rose";
  const total = items.reduce((sum, item) => sum + Math.max(item.value, 0), 0);
  const common = shared(context, items);
  const series = config.series;
  const showLegend = config.show.legend ?? true;

  return {
    ...baseOption(context),
    title: donut
      ? {
          text:
            common === undefined
              ? fmt.number(total)
              : formatSeriesValue(context, common, total),
          subtext: t("total"),
          left: "center",
          top: "middle",
          itemGap: 4,
          textStyle: { color: theme.text, fontSize: 24, fontWeight: 700 },
          subtextStyle: { color: theme.secondary, fontSize: 12 },
        }
      : undefined,
    legend: {
      ...legendOption(
        context,
        items.map((item) => item.name),
      ),
      show: showLegend,
    },
    tooltip: {
      ...tooltipStyle(theme),
      trigger: "item",
      formatter: (params: { dataIndex?: number; percent?: number }) => {
        const item = items[params.dataIndex ?? -1];
        if (!item) return "";
        return (
          tooltipRow(
            item.color,
            item.name,
            formatSeriesValue(context, item.index, item.value),
          ) +
          tooltipRow(
            alpha(item.color, 0.4),
            "",
            fmt.percent((params.percent ?? 0) / 100),
          )
        );
      },
    },
    series: [
      {
        id: "pie",
        type: "pie",
        center: ["50%", showLegend ? "54%" : "50%"],
        radius: donut ? ["58%", "80%"] : rose ? ["16%", "80%"] : [0, "74%"],
        roseType: rose ? "radius" : undefined,
        padAngle: donut ? 2.5 : 0,
        minAngle: 2,
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: donut ? 10 : 6,
          borderColor: theme.background,
          borderWidth: donut ? 0 : 2,
        },
        label: {
          show: !donut,
          color: theme.secondary,
          fontSize: 11,
          formatter: (params: { name?: string; percent?: number }) =>
            `${params.name ?? ""}\n${fmt.percent((params.percent ?? 0) / 100)}`,
        },
        labelLine: {
          length: 8,
          length2: 10,
          smooth: true,
          lineStyle: { color: alpha(theme.secondary, 0.5) },
        },
        emphasis: {
          scale: true,
          scaleSize: 8,
          itemStyle: { shadowBlur: 24, shadowColor: "rgba(0,0,0,0.25)" },
        },
        animationType: "scale",
        animationEasing: "elasticOut",
        data: items.map((item) => ({
          name: item.name,
          value: Math.max(item.value, 0),
          entity: series[item.index]?.entity,
          itemStyle: {
            color: config.effects.gradient
              ? {
                  type: "linear",
                  x: 0,
                  y: 0,
                  x2: 1,
                  y2: 1,
                  colorStops: [
                    { offset: 0, color: item.color },
                    { offset: 1, color: alpha(item.color, 0.72) },
                  ],
                }
              : item.color,
          },
        })),
      },
    ],
  };
};

const trackBands = (
  context: BuildContext,
  index: number,
  min: number,
  max: number,
): [number, string][] => {
  const series = context.config.series[index];
  const track = alpha(context.theme.divider, 0.55);
  if (!series?.thresholds.length || max <= min) return [[1, track]];
  const bands: [number, string][] = [];
  series.thresholds.forEach((threshold, position, all) => {
    const next = all[position + 1];
    const end = next ? (next.value - min) / (max - min) : 1;
    if (end > 0) {
      bands.push([
        Math.min(Math.max(end, 0), 1),
        alpha(context.resolve(threshold.color), 0.25),
      ]);
    }
  });
  return bands.length ? bands : [[1, track]];
};

export const buildGauge = (context: BuildContext): Json => {
  const { config, theme, fmt, names, colors } = context;
  const shown = visible(context);
  const glow = config.effects.glow;

  if (shown.length === 1 && shown[0]) {
    const series = shown[0];
    const index = series.index;
    const value = context.data[index]?.value ?? null;
    const min = series.min ?? 0;
    const max = series.max ?? 100;
    const own = colors[index] ?? theme.primary;
    const color = thresholdColor(context, series, value, own);
    const decimals = context.decimals[index];
    return {
      ...liveOption(context),
      tooltip: { show: false },
      series: [
        {
          id: series.id,
          type: "gauge",
          startAngle: 215,
          endAngle: -35,
          min,
          max,
          radius: "94%",
          center: ["50%", "58%"],
          progress: {
            show: true,
            roundCap: true,
            width: 16,
            itemStyle: {
              color: {
                type: "linear",
                x: 0,
                y: 0,
                x2: 1,
                y2: 0,
                colorStops: [
                  { offset: 0, color: alpha(color, 0.55) },
                  { offset: 1, color },
                ],
              },
              shadowBlur: glow ? 18 : 0,
              shadowColor: alpha(color, 0.6),
            },
          },
          axisLine: {
            roundCap: true,
            lineStyle: { width: 16, color: trackBands(context, index, min, max) },
          },
          pointer: { show: false },
          anchor: { show: false },
          axisTick: { show: false },
          splitLine: { show: false, length: 0, distance: 0 },
          axisLabel: {
            show: true,
            distance: -2,
            lineHeight: 26,
            color: theme.secondary,
            fontSize: 10,
            formatter: (tick: number) =>
              tick === min || tick === max ? `\n${fmt.compact(tick, decimals)}` : "",
          },
          splitNumber: 1,
          title: {
            show: true,
            offsetCenter: [0, "38%"],
            color: theme.secondary,
            fontSize: 13,
          },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, "2%"],
            formatter: (shownValue: number) =>
              value === null
                ? "{value|—}"
                : `{value|${fmt.number(shownValue, decimals)}}{unit|${context.units[index] ?? ""}}`,
            rich: {
              value: { fontSize: 34, fontWeight: 700, color: theme.text },
              unit: { fontSize: 14, color: theme.secondary, padding: [0, 0, 8, 4] },
            },
          },
          data: [{ value: value ?? min, name: names[index] ?? series.entity }],
        },
      ],
    };
  }

  const width = 12;
  const step = Math.min(17, 70 / Math.max(shown.length, 1));
  return {
    ...liveOption(context),
    legend: {
      ...legendOption(
        context,
        shown.map((series) => names[series.index] ?? series.entity),
      ),
      orient: "vertical",
      left: "62%",
      top: "middle",
      icon: "circle",
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 12,
      selectedMode: false,
      formatter: (name: string) => {
        const series = shown.find((item) => names[item.index] === name);
        if (!series) return name;
        const value = context.data[series.index]?.value ?? null;
        return `{name|${name}}\n{value|${formatSeriesValue(context, series.index, value)}}`;
      },
      textStyle: {
        rich: {
          name: { color: theme.secondary, fontSize: 11, lineHeight: 16 },
          value: { color: theme.text, fontSize: 15, fontWeight: 700, lineHeight: 20 },
        },
      },
    },
    tooltip: {
      ...tooltipStyle(theme),
      trigger: "item",
      formatter: (params: { seriesId?: string }) => {
        const series = shown.find((item) => item.id === params.seriesId);
        if (!series) return "";
        const value = context.data[series.index]?.value ?? null;
        return tooltipRow(
          colors[series.index] ?? theme.primary,
          names[series.index] ?? series.entity,
          formatSeriesValue(context, series.index, value),
        );
      },
    },
    series: shown.map((series, position) => {
      const index = series.index;
      const value = context.data[index]?.value ?? null;
      const own = colors[index] ?? theme.primary;
      const color = thresholdColor(context, series, value, own);
      return {
        id: series.id,
        name: names[index] ?? series.entity,
        type: "gauge",
        startAngle: 90,
        endAngle: -270,
        min: series.min ?? 0,
        max: series.max ?? 100,
        center: ["32%", "50%"],
        radius: `${92 - position * step}%`,
        itemStyle: { color },
        progress: {
          show: true,
          roundCap: true,
          width,
          overlap: false,
          itemStyle: {
            color,
            shadowBlur: glow ? 12 : 0,
            shadowColor: alpha(color, 0.6),
          },
        },
        axisLine: { lineStyle: { width, color: [[1, alpha(color, 0.14)]] } },
        pointer: { show: false },
        anchor: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        title: { show: false },
        detail: { show: false },
        data: [{ value: value ?? 0, name: names[index] ?? series.entity }],
      };
    }),
  };
};

export const buildRadar = (context: BuildContext): Json => {
  const { config, theme, names, colors, fmt } = context;
  const shown = visible(context);
  const values = shown.map((series) => context.data[series.index]?.value ?? 0);
  const top = niceCeil(Math.max(...values, 0) * 1.1);
  const color = colors[shown[0]?.index ?? 0] ?? theme.primary;
  return {
    ...baseOption(context),
    tooltip: {
      ...tooltipStyle(theme),
      trigger: "item",
      formatter: () =>
        tooltipTitle(config.title ?? "") +
        shown
          .map((series) =>
            tooltipRow(
              colors[series.index] ?? theme.primary,
              names[series.index] ?? series.entity,
              formatSeriesValue(
                context,
                series.index,
                context.data[series.index]?.value ?? null,
              ),
            ),
          )
          .join(""),
    },
    radar: {
      shape: "polygon",
      radius: "66%",
      center: ["50%", "54%"],
      splitNumber: 4,
      indicator: shown.map((series) => ({
        name: names[series.index] ?? series.entity,
        min: series.min ?? 0,
        max: series.max ?? top,
      })),
      axisName: {
        color: theme.secondary,
        fontSize: 11,
        formatter: (name: string) => {
          const series = shown.find((item) => names[item.index] === name);
          const value = series ? (context.data[series.index]?.value ?? null) : null;
          return series
            ? `{name|${name}}\n{value|${formatSeriesValue(context, series.index, value)}}`
            : name;
        },
        rich: {
          name: { color: theme.secondary, fontSize: 11, align: "center" },
          value: { color: theme.text, fontSize: 13, fontWeight: 700, align: "center" },
        },
      },
      axisLine: { lineStyle: { color: alpha(theme.divider, 0.9) } },
      splitLine: { lineStyle: { color: alpha(theme.divider, 0.9) } },
      splitArea: {
        areaStyle: { color: [alpha(color, 0.02), alpha(color, 0.06)] },
      },
    },
    series: [
      {
        id: "radar",
        type: "radar",
        symbol: "circle",
        symbolSize: 6,
        data: [
          {
            name: config.title ?? "",
            value: values,
            lineStyle: {
              color,
              width: 2,
              shadowBlur: config.effects.glow ? 12 : 0,
              shadowColor: alpha(color, 0.6),
            },
            itemStyle: { color, borderColor: theme.background, borderWidth: 2 },
            areaStyle: {
              color: {
                type: "radial",
                x: 0.5,
                y: 0.5,
                r: 0.6,
                colorStops: [
                  { offset: 0, color: alpha(color, 0.1) },
                  { offset: 1, color: alpha(color, 0.45) },
                ],
              },
            },
            label: {
              show: false,
              formatter: (params: { value?: number }) => fmt.number(params.value ?? 0),
            },
          },
        ],
      },
    ],
  };
};

const NODE_NAME = 11;
const NODE_VALUE = 13;
const NODE_LABEL = 120;
const NODE_MARGIN = 14;

export const flows = ({ config, data }: Pick<BuildContext, "config" | "data">) =>
  config.series.flatMap((series) => {
    const { index, source, show } = series;
    const size = Math.abs(data[index]?.value ?? 0);
    if (!source || !show.in_chart || size === 0 || size < config.minFlow) return [];
    return [{ series, source, size }];
  });

interface Diagram {
  nodes: { id: string; name: string; color: string; entity?: string }[];
  links: { source: string; target: string; value: number }[];
  format: (value: number) => string;
}

const seriesDiagram = (context: BuildContext): Diagram => {
  const { theme, names, colors, fmt } = context;
  const shown = visible(context);
  const unitOf = shared(context, shown);
  const nodes = new Map<string, { color: string; entity?: string }>();
  let extra = shown.length;
  const nodeFor = (name: string, color?: string, entity?: string) => {
    const known = nodes.get(name);
    if (known) {
      if (entity) known.entity ??= entity;
      return;
    }
    const fallback = theme.palette[extra % theme.palette.length] ?? theme.primary;
    if (!color) extra += 1;
    nodes.set(name, { color: color ?? fallback, entity });
  };
  for (const series of shown) {
    const name = names[series.index] ?? series.entity;
    nodeFor(name, colors[series.index], series.entity);
  }
  for (const series of shown) if (series.source) nodeFor(series.source);
  return {
    nodes: [...nodes].map(([name, node]) => ({ id: name, name, ...node })),
    links: flows(context).map(({ series, source, size }) => ({
      source,
      target: names[series.index] ?? series.entity,
      value: size,
    })),
    format: (value) =>
      unitOf === undefined
        ? fmt.number(value)
        : formatSeriesValue(context, unitOf, value),
  };
};

const ENERGY_COLORS: Readonly<Record<Exclude<FlowKind, "device">, string>> = {
  grid: "var(--energy-grid-consumption-color, #488fc2)",
  solar: "var(--energy-solar-color, #ff9800)",
  battery: "var(--energy-battery-out-color, #4db6ac)",
  home: "var(--primary-color, #03a9f4)",
  grid_return: "var(--energy-grid-return-color, #8353d1)",
  battery_charge: "var(--energy-battery-in-color, #f06292)",
  other: "var(--secondary-text-color, #727272)",
  untracked: "var(--disabled-color, #9e9e9e)",
};

const AFTER_SOURCES = 2;

const energyDiagram = (context: BuildContext, flow: EnergyFlow): Diagram => {
  const { theme, fmt, t, hass, config, resolve } = context;
  let device = AFTER_SOURCES;
  return {
    nodes: flow.nodes.map(({ id, kind, name, entity }) => ({
      id,
      name:
        name ?? (kind === "device" ? (entityName(hass, id) ?? id) : t(`flow.${kind}`)),
      color:
        kind === "device"
          ? (theme.palette[device++ % theme.palette.length] ?? theme.primary)
          : resolve(ENERGY_COLORS[kind]),
      entity,
    })),
    links: flow.links.filter(({ value }) => value >= config.minFlow),
    format: (value) => fmt.value(value, "kWh"),
  };
};

export const buildSankey = (context: BuildContext): Json => {
  const { theme } = context;
  const { nodes, links, format } = context.config.energyDashboard
    ? energyDiagram(context, context.energyFlow ?? { nodes: [], links: [] })
    : seriesDiagram(context);
  const used = new Set(links.flatMap(({ source, target }) => [source, target]));
  const nameOf = new Map(nodes.map(({ id, name }) => [id, name]));
  const called = (id: string | undefined) => nameOf.get(id ?? "") ?? id ?? "";

  const sources = new Set(links.map(({ source }) => source));
  const ends = new Map<string, number>();
  for (const { target, value } of links) {
    if (!sources.has(target)) ends.set(target, (ends.get(target) ?? 0) + value);
  }
  const widest = Math.max(
    0,
    ...[...ends].flatMap(([id, value]) => [
      textWidth(called(id), `${NODE_NAME}px ${theme.font}`),
      textWidth(format(value), `700 ${NODE_VALUE}px ${theme.font}`),
    ]),
  );

  return {
    ...baseOption(context),
    tooltip: {
      ...tooltipStyle(theme),
      trigger: "item",
      formatter: (params: {
        dataType?: string;
        name?: string;
        value?: number;
        data?: { source?: string; target?: string };
        color?: string;
      }) => {
        const label =
          params.dataType === "edge"
            ? `${called(params.data?.source)} → ${called(params.data?.target)}`
            : (params.name ?? "");
        const color = typeof params.color === "string" ? params.color : theme.primary;
        return tooltipRow(color, label, format(params.value ?? 0));
      },
    },
    series: [
      {
        id: "sankey",
        type: "sankey",
        left: 8,
        right: Math.min(Math.ceil(widest), NODE_LABEL) + NODE_MARGIN,
        top: 12,
        bottom: 12,
        nodeWidth: 14,
        nodeGap: 14,
        nodeAlign: "justify",
        layoutIterations: 64,
        draggable: false,
        emphasis: { focus: "adjacency" },
        data: nodes
          .filter(({ id }) => used.has(id))
          .map(({ id, name, entity, color }) => ({
            ...(id === name ? {} : { id }),
            name,
            entity,
            itemStyle: { color, borderWidth: 0 },
          })),
        links,
        lineStyle: { color: "gradient", curveness: 0.5, opacity: 0.35 },
        label: {
          color: theme.text,
          fontSize: 12,
          width: NODE_LABEL,
          overflow: "truncate",
          formatter: (params: { name?: string; value?: number }) =>
            `{name|${params.name ?? ""}}\n{value|${format(params.value ?? 0)}}`,
          rich: {
            name: { color: theme.secondary, fontSize: NODE_NAME, lineHeight: 15 },
            value: {
              color: theme.text,
              fontSize: NODE_VALUE,
              fontWeight: 700,
              lineHeight: 17,
            },
          },
        },
      },
    ],
  };
};
