import type { JsonType, Schema } from "./schema";

export type Path = (string | number)[];

export interface Issue {
  path: Path;
  message: string;
  atKey?: boolean;
}

export class Unresolved {
  constructor(
    readonly tag: string,
    readonly source: unknown,
  ) {}
}

const TEMPLATE = /^\s*(?:\[\[[^\]]+\]\]|\$\{[\s\S]*\})\s*$/;

export const isPlaceholder = (value: unknown): boolean =>
  value instanceof Unresolved || (typeof value === "string" && TEMPLATE.test(value));

export const hasPlaceholder = (value: unknown): boolean =>
  isPlaceholder(value) ||
  (typeof value === "object" &&
    value !== null &&
    Object.values(value).some((item) => hasPlaceholder(item)));

export const typeOf = (value: unknown): JsonType => {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  if (typeof value === "string") return "string";
  if (typeof value === "boolean") return "boolean";
  return "object";
};

const fits = (expected: JsonType, actual: JsonType): boolean =>
  expected === actual || (expected === "number" && actual === "integer");

const TYPE_WORDS: Record<JsonType, string> = {
  string: "text",
  number: "a number",
  integer: "a whole number",
  boolean: "true or false",
  object: "a mapping",
  array: "a list",
  null: "empty",
};

export const shown = (value: unknown): string => {
  if (Array.isArray(value)) return "a list";
  if (value !== null && typeof value === "object") return "a mapping";
  return JSON.stringify(value);
};

const listed = (values: readonly unknown[]): string =>
  values.map((value) => (typeof value === "string" ? value : String(value))).join(", ");

const distance = (a: string, b: string): number => {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
};

const plain = (word: string): string => word.toLowerCase().replace(/[-_\s]/g, "");

const within = (short: string, long: string): boolean => {
  let at = 0;
  for (const letter of long) if (letter === short[at]) at += 1;
  return at === short.length;
};

export const closest = (
  word: string,
  options: readonly string[],
): string | undefined => {
  const wanted = plain(word);
  const exact = options.find((option) => plain(option) === wanted);
  if (exact) return exact;
  let best: string | undefined;
  let score = Math.max(1, Math.floor(wanted.length / 3)) + 1;
  for (const option of options) {
    const away = distance(wanted, plain(option));
    if (away < score) {
      best = option;
      score = away;
    }
  }
  return (
    best ??
    options.find((option) => wanted.length >= 4 && plain(option).startsWith(wanted)) ??
    options.find((option) => {
      const short = plain(option);
      return (
        short.length >= 3 &&
        wanted.startsWith(short.slice(0, 1)) &&
        within(short, wanted)
      );
    })
  );
};

const suggestion = (word: unknown, options: readonly unknown[]): string | undefined => {
  if (typeof word !== "string") return undefined;
  const names = options.filter(
    (option): option is string => typeof option === "string",
  );
  return closest(word, names);
};

const applies = (value: Record<string, unknown>, condition?: Schema): boolean =>
  (condition?.anyOf?.some((one) => applies(value, one)) ?? true) &&
  (condition?.required ?? []).every((key) => value[key] !== undefined) &&
  Object.entries(condition?.properties ?? {}).every(
    ([key, property]) => value[key] === undefined || value[key] === property.const,
  );

export class Validator {
  constructor(private readonly root: Schema) {}

  private resolve(schema: Schema): Schema {
    const name = schema.$ref?.replace("#/definitions/", "");
    if (name === undefined) return schema;
    const target = this.root.definitions?.[name];
    if (!target) throw new Error(`No definition for ${schema.$ref ?? ""}`);
    return this.resolve(target);
  }

  types(schema: Schema): Set<JsonType> {
    const resolved = this.resolve(schema);
    const own = resolved.type === undefined ? [] : [resolved.type].flat();
    const fromEnum = (resolved.enum ?? []).map(typeOf);
    const nested = [...(resolved.anyOf ?? []), ...(resolved.allOf ?? [])].flatMap(
      (branch) => [...this.types(branch)],
    );
    const known = [
      ...own,
      ...fromEnum,
      ...(resolved.const === undefined ? [] : [typeOf(resolved.const)]),
      ...nested,
    ];
    return new Set(known.includes("number") ? [...known, "integer" as const] : known);
  }

  validate(value: unknown, schema: Schema, path: Path = []): Issue[] {
    if (isPlaceholder(value)) return [];
    const resolved = this.resolve(schema);
    return [
      ...(resolved.allOf ?? []).flatMap((part) => this.validate(value, part, path)),
      ...(resolved.anyOf ? this.any(value, resolved, path) : []),
      ...this.own(value, resolved, path),
    ];
  }

  private any(value: unknown, schema: Schema, path: Path): Issue[] {
    const branches = schema.anyOf ?? [];
    const results = branches.map((branch) => this.validate(value, branch, path));
    if (results.some((result) => result.length === 0)) return [];
    const actual = typeOf(value);
    const typed = results.filter((_, index) => {
      const branch = branches[index];
      return branch !== undefined && this.types(branch).has(actual);
    });
    const [only] = typed;
    if (typed.length === 1 && only) {
      const deeper = only.some((issue) => issue.path.length > path.length);
      if (deeper || !schema.errorMessage) return only;
    }
    if (schema.errorMessage) {
      const scalar = actual !== "object" && actual !== "array";
      const message = scalar
        ? `${shown(value)}: ${schema.errorMessage}`
        : schema.errorMessage;
      return [{ path, message }];
    }
    const words = [...new Set(branches.flatMap((branch) => this.words(branch)))];
    return [{ path, message: `should be ${words.join(" or ")}, not ${shown(value)}` }];
  }

  private words(schema: Schema): string[] {
    const resolved = this.resolve(schema);
    if (resolved.enum) return [listed(resolved.enum)];
    if (resolved.title) {
      return [`${/^[aeiou]/i.test(resolved.title) ? "an" : "a"} ${resolved.title}`];
    }
    if (resolved.anyOf) return resolved.anyOf.flatMap((branch) => this.words(branch));
    const types = resolved.type === undefined ? [] : [resolved.type].flat();
    return types.map((type) => TYPE_WORDS[type]);
  }

  private own(value: unknown, schema: Schema, path: Path): Issue[] {
    const actual = typeOf(value);
    if (schema.type !== undefined) {
      const expected = [schema.type].flat();
      if (!expected.some((type) => fits(type, actual))) {
        const words = expected.map((type) => TYPE_WORDS[type]).join(" or ");
        const scalar = actual !== "object" && actual !== "array";
        const message = schema.errorMessage
          ? `${scalar ? `${shown(value)}: ` : ""}${schema.errorMessage}`
          : `should be ${words}, not ${shown(value)}`;
        return [{ path, message }];
      }
    }
    if (schema.const !== undefined && value !== schema.const) {
      return [{ path, message: `should be ${shown(schema.const)}` }];
    }
    if (schema.enum && !schema.enum.includes(value)) {
      const hint = suggestion(value, schema.enum);
      const message = hint
        ? `${shown(value)} is not valid. Did you mean ${hint}?`
        : `${shown(value)} is not one of: ${listed(schema.enum)}.`;
      return [{ path, message: schema.errorMessage ?? message }];
    }
    if (typeof value === "string" && schema.pattern) {
      if (!new RegExp(schema.pattern, "u").test(value)) {
        const message = schema.patternErrorMessage ?? "is not valid";
        return [{ path, message: `${shown(value)}: ${message}` }];
      }
    }
    if (typeof value === "number") return this.range(value, schema, path);
    if (Array.isArray(value) && value.length < (schema.minItems ?? 0)) {
      return [{ path, message: "should not be empty" }];
    }
    if (Array.isArray(value) && schema.items) {
      const items = schema.items;
      return value.flatMap((item, index) =>
        this.validate(item, items, [...path, index]),
      );
    }
    if (actual === "object")
      return this.fields(value as Record<string, unknown>, schema, path);
    return [];
  }

  private range(value: number, schema: Schema, path: Path): Issue[] {
    if (schema.minimum !== undefined && value < schema.minimum) {
      return [{ path, message: `should be at least ${schema.minimum}, not ${value}` }];
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      return [{ path, message: `should be at most ${schema.maximum}, not ${value}` }];
    }
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
      return [
        {
          path,
          message: `should be more than ${schema.exclusiveMinimum}, not ${value}`,
        },
      ];
    }
    return [];
  }

  private fields(value: Record<string, unknown>, schema: Schema, path: Path): Issue[] {
    const properties = schema.properties ?? {};
    const issues: Issue[] = [
      ...(schema.required ?? []),
      ...((applies(value, schema.if) ? schema.then : schema.else)?.required ?? []),
    ]
      .filter((key) => value[key] === undefined)
      .map((key) => ({ path, message: `needs ${key}` }));
    for (const [key, item] of Object.entries(value)) {
      const where = [...path, key];
      const property = properties[key];
      if (property?.deprecationMessage) {
        issues.push({ path: where, message: property.deprecationMessage, atKey: true });
      } else if (property) {
        issues.push(...this.validate(item, property, where));
      } else if (schema.additionalProperties === false) {
        const hint = suggestion(key, Object.keys(properties));
        const message = hint
          ? `is not an option. Did you mean ${hint}?`
          : "is not an option";
        issues.push({ path: where, message, atKey: true });
      } else if (typeof schema.additionalProperties === "object") {
        issues.push(...this.validate(item, schema.additionalProperties, where));
      }
    }
    return issues;
  }
}
