import {
  isAlias,
  isMap,
  isScalar,
  isSeq,
  LineCounter,
  parseAllDocuments,
  Scalar,
  visit,
  type Document,
  type Node,
  type Pair,
  type YAMLMap,
} from "yaml";
import { normalizeConfig } from "../config";
import { CARD_OPTIONS, CARD_REF, CARD_TYPE, SCHEMA, SERIES_OPTIONS } from "./schema";
import {
  hasPlaceholder,
  Unresolved,
  Validator,
  type Issue,
  type Path,
} from "./validate";

export interface Problem {
  line: number;
  column: number;
  card: string;
  path: string;
  message: string;
}

export interface Checked {
  cards: number;
  problems: Problem[];
}

const validator = new Validator(SCHEMA);

export const pathText = (path: Path): string =>
  path
    .map((step, index) =>
      typeof step === "number" ? `[${step}]` : index === 0 ? step : `.${step}`,
    )
    .join("");

const isCard = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  typeof (value as { type?: unknown }).type === "string" &&
  (value as { type: string }).type.trim() === CARD_TYPE;

interface Found {
  path: Path;
  config: Record<string, unknown>;
  parent: unknown;
}

const findCards = (
  value: unknown,
  path: Path,
  parent: unknown,
  found: Found[],
  seen: Set<unknown>,
): void => {
  if (typeof value !== "object" || value === null) return;
  if (isCard(value)) {
    found.push({ path, config: value, parent });
    return;
  }
  if (seen.has(value)) return;
  seen.add(value);
  const entries: [string | number, unknown][] = Array.isArray(value)
    ? value.map((item, index) => [index, item])
    : Object.entries(value);
  for (const [key, item] of entries)
    findCards(item, [...path, key], value, found, seen);
};

const FILLERS = new Set(["custom:auto-entities"]);

interface Filled {
  config: Record<string, unknown>;
  key?: string;
  by?: string;
}

const filled = (card: Found): Filled => {
  const parent = card.parent as Record<string, unknown> | null;
  const type = typeof parent?.type === "string" ? parent.type.trim() : undefined;
  if (!parent || !type || !FILLERS.has(type) || parent.card !== card.config) {
    return { config: card.config };
  }
  const key = typeof parent.card_param === "string" ? parent.card_param : "entities";
  if (card.config[key] !== undefined) return { config: card.config };
  return {
    config: { ...card.config, [key]: new Unresolved(type, null) },
    key,
    by: type,
  };
};

const fillIssue = (issue: Issue, fill: Filled): Issue =>
  fill.by && issue.atKey && issue.path.length === 1 && issue.path[0] === fill.key
    ? {
        path: [],
        message: `${fill.by} gives this card its entities as ${fill.key}; set its card_param to series`,
      }
    : issue;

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

const unwrap = (node: unknown, doc: Document): unknown =>
  isAlias(node) ? node.resolve(doc) : node;

const isMerge = (pair: Pair): boolean => isScalar(pair.key) && pair.key.source === "<<";

const mergedInto = (pair: Pair): unknown[] =>
  isSeq(pair.value) ? pair.value.items : [pair.value];

const pairAt = (map: YAMLMap, step: string, doc: Document): Pair | undefined => {
  const own = map.items.find(
    (item) => isScalar(item.key) && String(item.key.value) === step,
  );
  if (own) return own;
  for (const source of map.items.filter(isMerge).flatMap(mergedInto)) {
    const node = unwrap(source, doc);
    const pair = isMap(node) ? pairAt(node, step, doc) : undefined;
    if (pair) return pair;
  }
  return undefined;
};

const nodeAt = (doc: Document, path: Path, atKey: boolean): Node | null => {
  let node = unwrap(doc.contents, doc) as Node | null;
  for (const [index, step] of path.entries()) {
    const last = index === path.length - 1;
    if (isMap(node)) {
      const pair = pairAt(node, String(step), doc);
      if (!pair) return node;
      if (last && atKey) return pair.key as Node;
      const next = unwrap(pair.value, doc) as Node | null;
      if (!next) return pair.key as Node;
      node = next;
    } else if (isSeq(node) && typeof step === "number") {
      const next = unwrap(node.items[step], doc) as Node | null;
      if (!next) return node;
      node = next;
    } else {
      return node;
    }
  }
  return node;
};

const isCustomTag = (tag: string | undefined): tag is string =>
  tag?.startsWith("!") ?? false;

const keepTags = (doc: Document): void => {
  visit(doc, {
    Scalar(_, node) {
      if (isCustomTag(node.tag)) node.value = new Unresolved(node.tag, node.value);
    },
    Map(_, node) {
      if (!isCustomTag(node.tag)) return undefined;
      const scalar = new Scalar(new Unresolved(node.tag, null));
      scalar.range = node.range;
      return scalar;
    },
    Seq(_, node) {
      if (!isCustomTag(node.tag)) return undefined;
      const scalar = new Scalar(new Unresolved(node.tag, null));
      scalar.range = node.range;
      return scalar;
    },
  });
};

const mergedFrom = (doc: Document): Set<unknown> => {
  const sources = new Set<unknown>();
  visit(doc, {
    Pair(_, pair) {
      if (!isMerge(pair)) return;
      for (const value of mergedInto(pair)) {
        if (isAlias(value)) sources.add(value.resolve(doc));
      }
    },
  });
  return sources;
};

export const checkText = (text: string): Checked => {
  const lineCounter = new LineCounter();
  const docs = parseAllDocuments(text, {
    lineCounter,
    version: "1.1",
    merge: true,
    prettyErrors: false,
  });
  const at = (offset: number | undefined) => lineCounter.linePos(offset ?? 0);
  const problems: Problem[] = [];
  let cards = 0;
  for (const doc of Array.isArray(docs) ? docs : []) {
    if (doc.errors.length > 0) {
      for (const error of doc.errors) {
        const { line, col } = at(error.pos[0]);
        problems.push({
          line,
          column: col,
          card: "",
          path: "",
          message: error.message,
        });
      }
      continue;
    }
    keepTags(doc);
    const fragments = mergedFrom(doc);
    const found: Found[] = [];
    findCards(doc.toJS({ maxAliasCount: -1 }), [], null, found, new Set());
    const nodes = found.map((card) => nodeAt(doc, card.path, false));
    const checked = new Set<Node | null>();
    const told = new Set<string>();
    for (const [index, card] of found.entries()) {
      const node = nodes[index] ?? null;
      const fill = filled(card);
      const first = nodes.indexOf(node) === index;
      const reused = fragments.has(node) || nodes.includes(node, index + 1);
      if (first && reused && fill.config.series === undefined) continue;
      checked.add(node);
      for (const issue of checkCard(fill.config).map((item) => fillIssue(item, fill))) {
        const node = nodeAt(doc, [...card.path, ...issue.path], issue.atKey ?? false);
        const { line, col } = at(node?.range?.[0]);
        const path = pathText(issue.path);
        const key = [line, col, path, issue.message].join("|");
        if (told.has(key)) continue;
        told.add(key);
        problems.push({
          line,
          column: col,
          card: pathText(card.path),
          path,
          message: issue.message,
        });
      }
    }
    cards += checked.size;
  }
  return { cards, problems };
};
