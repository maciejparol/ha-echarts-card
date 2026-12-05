// Just enough YAML to show the examples' configurations.

const RESERVED = /^(true|false|null|yes|no|on|off|y|n)$/i;
const INDICATOR = /^[\s\-?:,[\]{}#&*!|>'"%@`~]/;

const text = (value: string): string =>
  value === "" ||
  INDICATOR.test(value) ||
  /:\s|\s#|:$|\s$|\n/.test(value) ||
  RESERVED.test(value) ||
  Number.isFinite(Number(value))
    ? JSON.stringify(value)
    : value;

const scalar = (value: unknown): string => {
  if (typeof value === "string") return text(value);
  if (Array.isArray(value)) return "[]";
  if (value && typeof value === "object") return "{}";
  const json = JSON.stringify(value) as string | undefined;
  return json ?? "null";
};

const nested = (value: unknown): value is object =>
  typeof value === "object" &&
  value !== null &&
  (Array.isArray(value) ? value.length > 0 : Object.keys(value).length > 0);

const lines = (value: unknown, indent: number): string[] => {
  const pad = " ".repeat(indent);
  if (Array.isArray(value)) {
    return (value as unknown[]).flatMap((item) => {
      if (!nested(item)) return [`${pad}- ${scalar(item)}`];
      const [first = "", ...rest] = lines(item, indent + 2);
      return [`${pad}- ${first.trimStart()}`, ...rest];
    });
  }
  return Object.entries(value as Record<string, unknown>).flatMap(([key, item]) =>
    nested(item)
      ? [`${pad}${text(key)}:`, ...lines(item, indent + 2)]
      : [`${pad}${text(key)}: ${scalar(item)}`],
  );
};

export const toYaml = (value: Record<string, unknown>): string =>
  lines(value, 0).join("\n");
