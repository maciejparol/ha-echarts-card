import { CARD_TYPE, SCHEMA, type Schema } from "./schema";
import { Validator } from "./validate";

export const REPOSITORY = "https://github.com/maciejparol/ha-echarts-card";
export const SITE = "https://maciejparol.github.io/ha-echarts-card";
export const SCHEMA_FILE = "echarts-card.schema.json";
export const CHECK_FILE = "bin/echarts-card-check.mjs";

interface Section {
  level: number;
  title: string;
  body: string;
}

export const sectionsOf = (markdown: string): Section[] => {
  const sections: Section[] = [];
  let fenced = false;
  for (const line of markdown.split("\n")) {
    if (/^(?:```|~~~)/.test(line)) fenced = !fenced;
    const heading = fenced ? null : /^(#{1,6})\s+(.+)$/.exec(line);
    const current = sections.at(-1);
    if (heading?.[1] && heading[2]) {
      sections.push({ level: heading[1].length, title: heading[2].trim(), body: "" });
    } else if (current) {
      current.body += `${line}\n`;
    }
  }
  return sections;
};

const sectionOf = (sections: Section[], title: string): Section[] => {
  const start = sections.findIndex((section) => section.title === title);
  const first = sections[start];
  if (!first) throw new Error(`The README has no section "${title}"`);
  const end = sections.findIndex(
    (section, index) => index > start && section.level <= first.level,
  );
  return sections.slice(start, end < 0 ? undefined : end);
};

const cellsOf = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());

const isRule = (cells: string[]): boolean =>
  cells.every((cell) => /^:?-+:?$/.test(cell));

export const tablesOf = (body: string): string[][][] => {
  const tables: string[][][] = [];
  let open = false;
  for (const line of body.split("\n")) {
    if (!line.startsWith("|")) {
      open = false;
      continue;
    }
    const cells = cellsOf(line);
    if (isRule(cells)) continue;
    const table = open ? tables.at(-1) : undefined;
    if (table) table.push(cells);
    else tables.push([cells]);
    open = true;
  }
  return tables;
};

export interface OptionRow {
  names: string[];
  fallback: string;
  description: string;
}

export const optionRows = (table: string[][]): OptionRow[] => {
  const [header = [], ...rows] = table;
  const column = (name: string) => header.indexOf(name);
  const option = column("Option");
  const fallback = column("Default");
  const description = column("Description");
  return rows.map((row) => {
    const names: string[] = [];
    for (const [, name = ""] of (row[option] ?? "").matchAll(/`([^`]+)`/g)) {
      const previous = names.at(-1);
      names.push(
        name.startsWith(".") && previous
          ? previous.replace(/\.[^.]+$/, "") + name
          : name,
      );
    }
    return {
      names,
      fallback: fallback < 0 ? "" : (row[fallback] ?? ""),
      description: row[description] ?? "",
    };
  });
};

export const absolute = (markdown: string): string =>
  markdown
    .replace(/\]\(#/g, `](${REPOSITORY}#`)
    .replace(/\]\((?!https?:|#)([^)]+)\)/g, `](${REPOSITORY}/blob/main/$1)`);

export const plainText = (markdown: string): string =>
  markdown
    .replaceAll("\\|", "|")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replaceAll("`", "");

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

class Described {
  readonly schema: Schema = clone(SCHEMA);
  private readonly validator = new Validator(this.schema);

  definition(name: string): Schema {
    const found = this.schema.definitions?.[name];
    if (!found) throw new Error(`The schema has no definition ${name}`);
    return found;
  }

  private follow(node: Schema): Schema {
    if (node.$ref) return this.definition(node.$ref.replace("#/definitions/", ""));
    const [only] = node.allOf ?? [];
    return only && !node.properties ? this.follow(only) : node;
  }

  at(base: Schema, dotted: string): Schema {
    let node = base;
    for (const step of dotted.split(".")) {
      const name = step.replace(/\[\]$/, "");
      const next = this.follow(node).properties?.[name];
      if (!next)
        throw new Error(`The README describes ${dotted}, which is not an option`);
      node = step.endsWith("[]") && next.items ? next.items : next;
    }
    return node;
  }

  private literal(cell: string, node: Schema): unknown {
    const match = /^`([^`]+)`$/.exec(cell);
    if (!match?.[1]) return undefined;
    const raw = match[1];
    const value =
      raw === "true"
        ? true
        : raw === "false"
          ? false
          : /^-?\d+(?:\.\d+)?$/.test(raw)
            ? Number(raw)
            : raw;
    if (this.validator.validate(value, node).length > 0) return undefined;
    if (typeof value !== "string") return value;
    return node.enum || node.title === "duration" ? value : undefined;
  }

  describe(base: Schema, row: OptionRow): void {
    for (const name of row.names) {
      const node = this.at(base, name);
      const required = row.fallback === "**required**";
      const fallback = required
        ? "Required."
        : row.fallback && `Default: ${row.fallback}.`;
      const parts = [row.description, fallback].filter(Boolean);
      node.description = plainText(parts.join(" "));
      node.markdownDescription = absolute(parts.join("\n\n")).replaceAll("\\|", "|");
      const value = required ? undefined : this.literal(row.fallback, node);
      if (value !== undefined) node.default = value;
    }
  }
}

const TABLES: readonly [string, string][] = [
  ["Card", "card"],
  ["Series", "series_options"],
  ["Y-axes", "yaxis"],
  ["Marked periods and reference lines", "card"],
];

export const describedSchema = (readme: string): Described => {
  const described = new Described();
  const sections = sectionsOf(readme);
  for (const [title, definition] of TABLES) {
    const [section] = sectionOf(sections, title);
    const [table] = tablesOf(section?.body ?? "");
    if (!table) throw new Error(`The README section "${title}" has no table`);
    const base = described.definition(definition);
    for (const row of optionRows(table)) described.describe(base, row);
  }
  const card = described.definition("card");
  const type = card.properties?.type;
  if (type) {
    type.description = `Always ${CARD_TYPE}.`;
    type.markdownDescription = `Always \`${CARD_TYPE}\`.`;
  }
  return described;
};

export const jsonSchema = (readme: string): Schema => {
  const { schema } = describedSchema(readme);
  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    $id: `${SITE}/${SCHEMA_FILE}`,
    title: "ECharts Card",
    description: `The options of ${CARD_TYPE}. Checks every card of that type in a dashboard, and nothing else.`,
    definitions: {
      ...schema.definitions,
      anything: {
        if: {
          type: "object",
          required: ["type"],
          properties: { type: { const: CARD_TYPE } },
        },
        then: { $ref: "#/definitions/card" },
        else: {
          additionalProperties: { $ref: "#/definitions/anything" },
          items: { $ref: "#/definitions/anything" },
        },
      },
    },
    allOf: [{ $ref: "#/definitions/anything" }],
  };
};

const TYPE_NAMES: Record<string, string> = {
  string: "text",
  number: "number",
  integer: "whole number",
  boolean: "true or false",
  object: "mapping",
  array: "list",
  null: "empty",
};

const NAMES: Record<string, string> = {
  card: "card",
  series: "series",
  series_options: "series options",
  yaxis: "axes",
  mark_area: "areas",
  mark_line: "lines",
  preset: "preset",
};

const plural = (kind: string): string =>
  kind.includes(" ") ? "items" : kind.endsWith("s") ? kind : `${kind}s`;

const kindOf = (node: Schema): string => {
  if (node.$ref) {
    const name = node.$ref.replace("#/definitions/", "");
    return NAMES[name] ?? name;
  }
  if (node.const !== undefined) {
    return typeof node.const === "string" ? node.const : JSON.stringify(node.const);
  }
  if (node.title) return node.title;
  if (node.enum) return `one of ${[...new Set(node.enum.map(String))].join(", ")}`;
  if (node.allOf?.[0]) return kindOf(node.allOf[0]);
  if (node.anyOf) {
    return [...new Set(node.anyOf.map((branch) => kindOf(branch)))].join(" or ");
  }
  const types = node.type === undefined ? [] : [node.type].flat();
  if (types.includes("string")) return "text";
  if (types.includes("array") && node.items) {
    const items = node.items;
    return `list of ${items.$ref ? kindOf(items) : plural(kindOf(items))}`;
  }
  return types.map((type) => TYPE_NAMES[type] ?? type).join(" or ");
};

const compact = (cells: string[]): string => `| ${cells.join(" | ")} |`;

const renderTable = (
  table: string[][],
  base: Schema | undefined,
  described: Described,
): string => {
  const [header = [], ...rows] = table;
  const typed = base !== undefined && header[0] === "Option";
  const head = typed ? [header[0] ?? "", "Type", ...header.slice(1)] : header;
  const body = rows.map((row) => {
    if (!typed) return row;
    const names = optionRows([header, row])[0]?.names ?? [];
    const kinds = names.map((name) => kindOf(described.at(base, name)));
    const kind = [...new Set(kinds)].join(", ");
    return [row[0] ?? "", kind, ...row.slice(1)];
  });
  return [compact(head), compact(head.map(() => "---")), ...body.map(compact)]
    .map(absolute)
    .join("\n");
};

const renderSections = (
  sections: Section[],
  described: Described,
  bases: Readonly<Record<string, Schema>>,
): string =>
  sections
    .map((section) => {
      const tables = tablesOf(section.body);
      let index = 0;
      const lines: string[] = [];
      let inTable = false;
      for (const line of section.body.split("\n")) {
        if (line.startsWith("|")) {
          if (!inTable) {
            const table = tables[index++];
            if (table) lines.push(renderTable(table, bases[section.title], described));
          }
          inTable = true;
          continue;
        }
        inTable = false;
        lines.push(absolute(line));
      }
      const text = lines
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      return `${"#".repeat(section.level)} ${section.title}\n\n${text}`;
    })
    .join("\n\n");

const RULES = [
  `A card is \`type: ${CARD_TYPE}\` with a list of \`series\`, each with an \`entity\`.`,
  "`chart_type` picks the chart; the default, `line`, draws values over time.",
  "Durations are written as `90s`, `30min`, `6h`, `2d`, `1w`, `1month` or `1y`, or combined, as in `1h30min`.",
  "The recorder keeps about 10 days of history: line charts start with long-term statistics before that by themselves, if the entity has a `state_class`. Use `statistics: { type: change }` for the energy used per hour, day or month.",
  "`all_series_config` sets options for every series; a series' own options win.",
  "What the card has no option for goes in `echarts_options`, with ECharts' option names.",
  "A configuration from apexcharts-card mostly works once its `type` is changed; `apex_config` becomes `echarts_options`.",
  `\`${CHECK_FILE}\` in the repository checks every card in YAML files, and the JSON schema below describes every option.`,
];

const SUMMARY = `A Home Assistant dashboard card that draws history and long-term statistics with Apache ECharts: lines, areas, columns, bands, donuts, gauges, radars, heatmaps, calendars, state timelines, sankeys, histograms, wind roses, treemaps and sunbursts. It is configured in YAML as \`type: ${CARD_TYPE}\`.`;

export const llmsIndex = (): string =>
  `# ECharts Card for Home Assistant

> ${SUMMARY}

Things to know when writing a configuration:

${RULES.map((rule) => `- ${rule}`).join("\n")}

## Docs

- [Full reference](${SITE}/llms-full.txt): every option with its type, default and meaning, every chart type, and recipes
- [README](${REPOSITORY}/blob/main/README.md): installation, the configuration reference and recipes, for people
- [JSON schema](${SITE}/${SCHEMA_FILE}): every option as JSON Schema, draft-07

## Optional

- [Live demo](${SITE}/): every chart type, with its YAML
- [Releases](${REPOSITORY}/releases): what changed in each version
`;

const FULL_SECTIONS = [
  "Quick start",
  "Chart types",
  "Where the data comes from",
  "Configuration reference",
  "Moving from apexcharts-card",
  "Recipes",
];

export const llmsFull = (readme: string): string => {
  const described = describedSchema(readme);
  const sections = sectionsOf(readme);
  const bases: Record<string, Schema> = Object.fromEntries(
    TABLES.map(([title, definition]) => [title, described.definition(definition)]),
  );
  const chosen = FULL_SECTIONS.flatMap((title) => sectionOf(sections, title));
  return `# ECharts Card for Home Assistant: full reference

> ${SUMMARY}

Things to know when writing a configuration:

${RULES.map((rule) => `- ${rule}`).join("\n")}

${renderSections(chosen, described, bases)}
`;
};
