const CARD = { type: "custom:echarts-card" };

export const POWER = "sensor.test_power";
export const PEAK = "sensor.test_peak";
export const LIGHT = "binary_sensor.test_light";
export const ENERGY = "test:energy";

export const DASHBOARD = "echarts-test";

export const CHARTS = [
  { ...CARD, title: "History", graph_span: "1h", series: [{ entity: POWER }] },
  {
    ...CARD,
    title: "Band",
    graph_span: "2d",
    series: [{ entity: POWER, type: "band" }],
  },
  {
    ...CARD,
    title: "Older than the history",
    graph_span: "3d",
    series: [{ entity: POWER, type: "area" }],
  },
  {
    ...CARD,
    title: "Without an entity",
    graph_span: "2d",
    series: [{ entity: ENERGY, type: "column" }],
  },
  {
    ...CARD,
    title: "Heatmap",
    chart_type: "heatmap",
    graph_span: "3d",
    series: [{ entity: POWER }],
  },
  {
    ...CARD,
    title: "Timeline",
    chart_type: "timeline",
    graph_span: "1h",
    series: [{ entity: LIGHT }],
  },
  {
    ...CARD,
    title: "Gauge",
    chart_type: "gauge",
    series: [{ entity: POWER, max: 1000 }],
  },
  {
    ...CARD,
    title: "Gauge up to an entity",
    chart_type: "gauge",
    series: [{ entity: POWER, max: { entity: PEAK, transform: "return x * 1.2;" } }],
  },
  {
    ...CARD,
    title: "Energy flow",
    chart_type: "sankey",
    energy_dashboard: true,
    graph_span: "2d",
  },
];

const LIVE = {
  ...CARD,
  title: "Live",
  graph_span: "1h",
  series: [{ entity: POWER, name: "Power" }],
};

const WRONG = {
  ...CARD,
  title: "Mistyped",
  grahp_span: "1h",
  series: [{ entity: POWER }],
};

const PICKED = {
  ...CARD,
  title: "Picked",
  energy_date_selection: true,
  series: [{ entity: ENERGY, type: "column", aggregate: "sum" }],
};

export const CONFIG = {
  title: "Test",
  views: [
    { title: "Charts", path: "charts", cards: CHARTS },
    { title: "Live", path: "live", cards: [LIVE] },
    { title: "Editor", path: "editor", cards: [WRONG] },
    {
      title: "Energy",
      path: "energy",
      cards: [{ type: "energy-date-selection" }, PICKED],
    },
  ],
};
