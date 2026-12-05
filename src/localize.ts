// The card's own texts; the rest comes from Home Assistant and Intl.

const en = {
  description:
    "Beautiful, interactive charts built on Apache ECharts: history, statistics, gauges, donuts, heatmaps, state timelines and energy flows.",
  loading: "Loading…",
  no_data: "No data in this period",
  now: "now",
  total: "Total",
  min: "min",
  max: "max",
  range: "range",
  duration: "Duration",
  trend: "Trend",
  slope: "Slope",
  median: "Median",
  mean: "Mean",
  other: "Other",
  moving_average: "Moving average",
  change: "Change",
  "editor.title": "Title",
  "editor.chart_type": "Chart type",
  "editor.graph_span": "Time span (e.g. 24h, 7d)",
  "editor.height": "Height",
  "editor.series": "Series",
  "editor.entity": "Entity",
  "editor.name": "Name",
  "editor.type": "Series type",
  "editor.color": "Color",
  "editor.unit": "Unit",
  "editor.aggregate": "Value",
  "editor.update_interval": "Refresh every (e.g. 5min)",
  "editor.echarts_options": "Raw ECharts options",
};

export type Key = keyof typeof en;

const pl: Record<Key, string> = {
  description:
    "Piękne, interaktywne wykresy na Apache ECharts: historia, statystyki, wskaźniki, wykresy kołowe, mapy ciepła, osie czasu stanów i przepływy energii.",
  loading: "Wczytywanie…",
  no_data: "Brak danych w tym okresie",
  now: "teraz",
  total: "Razem",
  min: "min.",
  max: "maks.",
  range: "zakres",
  duration: "Czas trwania",
  trend: "Trend",
  slope: "Nachylenie",
  median: "Mediana",
  mean: "Średnia",
  other: "Pozostałe",
  moving_average: "Średnia krocząca",
  change: "Zmiana",
  "editor.title": "Tytuł",
  "editor.chart_type": "Rodzaj wykresu",
  "editor.graph_span": "Zakres czasu (np. 24h, 7d)",
  "editor.height": "Wysokość",
  "editor.series": "Serie",
  "editor.entity": "Encja",
  "editor.name": "Nazwa",
  "editor.type": "Rodzaj serii",
  "editor.color": "Kolor",
  "editor.unit": "Jednostka",
  "editor.aggregate": "Wartość",
  "editor.update_interval": "Odświeżaj co (np. 5min)",
  "editor.echarts_options": "Surowe opcje ECharts",
};

const TEXTS: Readonly<Record<string, Record<Key, string>>> = { en, pl };

export type Localize = (key: Key) => string;

export const localizer = (language: string | undefined): Localize => {
  const texts = TEXTS[(language ?? "en").split("-")[0]?.toLowerCase() ?? "en"] ?? en;
  return (key) => texts[key];
};
