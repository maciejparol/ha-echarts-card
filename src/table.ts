import type { BuildContext } from "./options/common";
import type { Point } from "./types";

export const TABLE_ROWS = 500;

export interface Column {
  name: string;
  unit: string | undefined;
  index: number;
  color: string;
}

export interface Row {
  at: number;
  values: (number | null | undefined)[];
}

export interface Table {
  columns: Column[];
  rows: Row[];
}

export const tableOf = (context: BuildContext): Table => {
  const { config, data, names, units, colors, t } = context;
  const sources = config.series.flatMap((series): [Column, readonly Point[]][] => {
    const computed = data[series.index];
    if (!computed || !series.show.in_chart || series.role === "mark_area") return [];
    const name = names[series.index] ?? series.entity;
    const column = (title: string): Column => ({
      name: title,
      unit: units[series.index],
      index: series.index,
      color: colors[series.index] ?? "",
    });
    if (computed.upper) {
      return [
        [column(`${name} ${t("min")}`), computed.points],
        [column(`${name} ${t("max")}`), computed.upper],
      ];
    }
    const points = computed.extended ? computed.points.slice(0, -1) : computed.points;
    return [[column(computed.boxes ? `${name} ${t("median")}` : name), points]];
  });

  const rows = new Map<number, (number | null | undefined)[]>();
  sources.forEach(([, points], column) => {
    for (const [at, value] of points) {
      const row =
        rows.get(at) ?? Array.from({ length: sources.length }, () => undefined);
      row[column] = value;
      rows.set(at, row);
    }
  });
  return {
    columns: sources.map(([column]) => column),
    rows: [...rows]
      .sort(([a], [b]) => a - b)
      .map(([at, values]): Row => ({ at, values })),
  };
};

const FORMULA = /^[=+\-@\t\r]/;
const QUOTED = /[",\r\n]/;

const cell = (text: string): string => {
  const safe = FORMULA.test(text) ? `'${text}` : text;
  return QUOTED.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

const number = (value: number | null | undefined): string =>
  value === null || value === undefined ? "" : String(Number(value.toPrecision(12)));

export const toCsv = (table: Table, time: string): string => {
  const header = [
    time,
    ...table.columns.map((column) =>
      column.unit ? `${column.name} (${column.unit})` : column.name,
    ),
  ].map(cell);
  const lines = table.rows.map((row) => [
    new Date(row.at).toISOString(),
    ...row.values.map(number),
  ]);
  return `\uFEFF${[header, ...lines].map((line) => `${line.join(",")}\r\n`).join("")}`;
};

export const csvName = (title: string | undefined, at: number): string => {
  const base = (title ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  const day = new Date(at);
  const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  return `${base || "chart"}-${date}.csv`;
};

export const download = (name: string, text: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
};
