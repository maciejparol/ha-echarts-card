import { normalizeConfig } from "../config";
import { CARD_OPTIONS, CARD_REF, SCHEMA, SERIES_OPTIONS } from "./schema";
import { hasPlaceholder, Validator, type Issue, type Path } from "./validate";

const validator = new Validator(SCHEMA);

export const pathText = (path: Path): string =>
  path
    .map((step, index) =>
      typeof step === "number" ? `[${step}]` : index === 0 ? step : `.${step}`,
    )
    .join("");

export const problemText = (path: string, message: string): string => {
  if (!path) return message;
  return `${path}${/^(?:is|needs|should) /.test(message) ? " " : ": "}${message}`;
};

const firstLine = (text: string): string => text.split("\n")[0]?.trim() ?? text;

const named = (text: string, names: readonly string[]): string | undefined =>
  names
    .filter((name) => new RegExp(`(?:^|[^a-z_.])${name}(?:[^a-z_]|$)`).test(text))
    .sort((a, b) => b.length - a.length)[0];

const whereSaid = (message: string, config: Record<string, unknown>): Path => {
  const [own = message] = message.split(": ");
  const series = Array.isArray(config.series) ? (config.series as unknown[]) : [];
  const index = series.findIndex((item) => {
    const given = item as { entity?: unknown; formula?: unknown } | null;
    const entity = given?.entity ?? given?.formula;
    return typeof entity === "string" && own.includes(` of ${entity}`);
  });
  if (index < 0) {
    const option = named(own, CARD_OPTIONS);
    return option ? [option] : [];
  }
  const option = named(own, SERIES_OPTIONS);
  if (!option) return ["series", index];
  const item = series[index] as Record<string, unknown>;
  const shared = config.all_series_config as Record<string, unknown> | undefined;
  if (item[option] === undefined && shared?.[option] !== undefined) {
    return ["all_series_config", option];
  }
  return ["series", index, option];
};

const axisIssues = (config: Record<string, unknown>): Issue[] => {
  const normalized = normalizeConfig(config);
  if (normalized.yaxis.length === 0) return [];
  const ids = normalized.yaxis.map((axis) => axis.id);
  const raw = config.series as Record<string, unknown>[];
  return normalized.series.flatMap((series) => {
    if (series.role || !series.yaxisId || ids.includes(series.yaxisId)) return [];
    const own = raw[series.index]?.yaxis_id !== undefined;
    const known = ids.filter((id) => id !== undefined).join(", ");
    return [
      {
        path: own
          ? ["series", series.index, "yaxis_id"]
          : ["all_series_config", "yaxis_id"],
        message: `${JSON.stringify(series.yaxisId)} is not the id of any yaxis${known ? `; use one of: ${known}` : ""}`,
      },
    ];
  });
};

export const checkCard = (config: Record<string, unknown>): Issue[] => {
  const issues = validator.validate(config, CARD_REF);
  if (issues.length > 0 || hasPlaceholder(config)) return issues;
  try {
    return axisIssues(config);
  } catch (error) {
    const message = firstLine(error instanceof Error ? error.message : String(error));
    return [{ path: whereSaid(message, config), message }];
  }
};

export const problemsOf = (config: Record<string, unknown>): string[] => [
  ...new Set(
    checkCard(config).map(({ path, message }) => problemText(pathText(path), message)),
  ),
];
