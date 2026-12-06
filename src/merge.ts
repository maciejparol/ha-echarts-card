type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const EVAL = "EVAL:";

export const evaluate = (value: unknown): unknown => {
  if (typeof value === "string" && value.startsWith(EVAL)) {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const make = new Function(`return (${value.slice(EVAL.length)});`) as () => unknown;
    return make();
  }
  if (Array.isArray(value)) return (value as unknown[]).map(evaluate);
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, evaluate(item)]),
    );
  }
  return value;
};

export const deepMerge = (base: unknown, extra: unknown): unknown => {
  if (extra === undefined) return base;
  if (isObject(base) && isObject(extra)) {
    const result: Json = { ...base };
    for (const [key, value] of Object.entries(extra)) {
      result[key] = deepMerge(base[key], value);
    }
    return result;
  }
  if (Array.isArray(base) && Array.isArray(extra)) {
    const from = base as unknown[];
    const over = extra as unknown[];
    const length = Math.max(from.length, over.length);
    return Array.from({ length }, (_, index): unknown =>
      index < over.length ? deepMerge(from[index], over[index]) : from[index],
    );
  }
  return extra;
};
