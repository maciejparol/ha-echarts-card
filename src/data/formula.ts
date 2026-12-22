import { lengthOf, type Duration } from "../duration";
import type { Expression } from "../expression";
import { move, shift } from "../span";
import type { Config, Point, Series } from "../types";
import { ADDITIVE, groupBy, reduce, summarize, valuesOf } from "./aggregate";
import {
  clip,
  computeSeries,
  firstValue,
  lastValue,
  SINGLE_VALUE,
  within,
  type ComputeContext,
  type Computed,
  type Source,
} from "./series";
import { valueAt } from "./stats";

const DAY = 86_400_000;

type Context = Omit<ComputeContext, "original" | "upTo">;

interface Grid {
  duration: Duration;
  adds: boolean;
}

interface Operand {
  points: readonly Point[];
  value: number | null;
  grid?: Grid;
  edge: number;
  step?: number;
}

interface Result {
  computed: Computed;
  operand: Operand;
  through?: number;
}

const NOTHING: Computed = { points: [], value: null, first: null };

const gridOf = (series: Series, source: Source): Grid | undefined => {
  if (series.groupBy) {
    const { duration, func } = series.groupBy;
    return { duration, adds: ADDITIVE.has(func) };
  }
  return source.kind === "points" ? source.grid : undefined;
};

const operandOf = (
  series: Series,
  source: Source,
  computed: Computed,
  { start, end, now }: Context,
): Operand => {
  const points = computed.extended ? computed.points.slice(0, -1) : computed.points;
  const operand = { points, value: computed.value, grid: gridOf(series, source) };
  if (source.kind === "history") {
    const ahead = start - shift(start, series.offset);
    const known = series.extendTo === "end" ? end : now + ahead;
    return { ...operand, edge: Math.min(known, source.until ?? end, end) };
  }
  if (source.kind === "state") return { ...operand, edge: end };
  const last = points[points.length - 1]?.[0] ?? start;
  const before = points[points.length - 2]?.[0];
  const step = computed.step ?? (before === undefined ? undefined : last - before);
  return {
    ...operand,
    edge: step === undefined ? end : Math.min(last + step, end),
    step: computed.step,
  };
};

const meanOver = ({ points, edge }: Operand, from: number, to: number) => {
  const until = Math.min(to, edge);
  if (until <= from) return null;
  const inside = clip(points, from, until).filter(([at]) => at < until);
  return summarize(inside, "time_avg", until);
};

const bucketValue = (operand: Operand, from: number, to: number): number | null => {
  if (!operand.grid) return meanOver(operand, from, to);
  const inside = within(operand.points, from, to);
  return reduce(valuesOf(inside), operand.grid.adds ? "sum" : "avg");
};

const withoutTail = (points: Point[]): Point[] =>
  points.slice(0, points.findLastIndex(([, value]) => value !== null) + 1);

const onGrid = (
  expression: Expression,
  operands: ReadonlyMap<string, Operand>,
  base: Operand,
  duration: Duration,
): Point[] =>
  withoutTail(
    base.points.map(([at], index): Point => {
      const next = base.points[index + 1]?.[0] ?? Infinity;
      const to = Math.min(move(at, duration, 1), next);
      const values = new Map(
        [...operands].map(([name, operand]) => [name, bucketValue(operand, at, to)]),
      );
      return [at, expression.valueOf(values)];
    }),
  );

const reader = ({ points, edge }: Operand) => {
  let next = 0;
  return (at: number): number | null => {
    while ((points[next]?.[0] ?? Infinity) <= at) next += 1;
    return at > edge ? null : (points[next - 1]?.[1] ?? null);
  };
};

const atEveryChange = (
  expression: Expression,
  operands: ReadonlyMap<string, Operand>,
  start: number,
  target: number | undefined,
): { points: Point[]; extended: boolean } => {
  const times = new Set<number>();
  for (const { points } of operands.values()) {
    for (const [at] of points) times.add(Math.max(at, start));
  }
  const edges = [...operands.values()].map(({ edge }) => edge);
  const last = target === undefined ? undefined : Math.min(target, ...edges);
  const extended = last !== undefined && last > Math.max(...times);
  if (extended) times.add(last);
  const readers = [...operands].map(([name, operand]) => ({
    name,
    read: reader(operand),
  }));
  const points = [...times]
    .sort((a, b) => a - b)
    .map((at): Point => [
      at,
      expression.valueOf(new Map(readers.map(({ name, read }) => [name, read(at)]))),
    ]);
  const kept = withoutTail(points);
  return { points: kept, extended: extended && kept.length === points.length };
};

const largest = (
  operands: readonly Operand[],
): (Operand & { grid: Grid }) | undefined =>
  operands
    .filter((operand): operand is Operand & { grid: Grid } => Boolean(operand.grid))
    .reduce<(Operand & { grid: Grid }) | undefined>(
      (most, operand) =>
        most && lengthOf(most.grid.duration) >= lengthOf(operand.grid.duration)
          ? most
          : operand,
      undefined,
    );

export const byValue = (
  series: Pick<Series, "aggregate" | "groupBy">,
  chartType: Config["chartType"],
): boolean => SINGLE_VALUE.has(chartType) && !series.aggregate && !series.groupBy;

const computeFormula = (
  series: Series,
  expression: Expression,
  operands: ReadonlyMap<string, Operand>,
  context: Context,
  original: Result | undefined,
): Result => {
  const { start, end, now, chartType } = context;
  const signed = (value: number | null) =>
    value !== null && series.invert ? -value : value;

  if (byValue(series, chartType)) {
    const values = new Map([...operands].map(([name, { value }]) => [name, value]));
    const value = signed(expression.valueOf(values));
    const points: Point[] = value === null ? [] : [[now, value]];
    return {
      computed: { points, value, first: null },
      operand: { points, value, edge: end },
    };
  }

  const list = [...operands.values()];
  const base = largest(list);
  const drawnOn =
    (series.type === "line" || series.type === "area") && series.extendTo !== false;
  const target = series.extendTo === "end" ? end : Math.min(now, end);
  const { points: found, extended } = base
    ? {
        points: onGrid(expression, operands, base, base.grid.duration),
        extended: false,
      }
    : atEveryChange(expression, operands, start, drawnOn ? target : undefined);
  const whole = found.map(([at, value]): Point => [at, signed(value)]);

  const finish = (points: Point[]): Computed => {
    const drawn = series.groupBy
      ? groupBy(points, { ...series.groupBy, start, end, now })
      : points;
    const value = series.aggregate
      ? summarize(drawn, series.aggregate, Math.min(now, end))
      : (valueAt(drawn, now) ?? lastValue(drawn));
    return { points: drawn, value, first: firstValue(drawn) };
  };

  const steps = list.flatMap(({ step }) => (step === undefined ? [] : [step]));
  const computed: Computed = {
    ...finish(whole),
    ...(extended && !series.groupBy ? { extended } : {}),
    ...(!base && !series.groupBy && steps.length ? { step: Math.min(...steps) } : {}),
  };
  if (original) {
    computed.soFar = soFar(original, computed, base?.grid, context, () =>
      finish(whole.filter(([at]) => at <= (original.through ?? now))),
    );
  }

  const adds = new Set(
    [...operands].flatMap(([name, { grid }]) => (grid?.adds ? [name] : [])),
  );
  const own = series.groupBy
    ? { duration: series.groupBy.duration, adds: ADDITIVE.has(series.groupBy.func) }
    : base && { duration: base.grid.duration, adds: expression.addsUp(adds) };
  return {
    computed,
    operand: {
      points: computed.extended ? computed.points.slice(0, -1) : computed.points,
      value: computed.value,
      grid: own,
      edge: Math.min(...list.map(({ edge }) => edge)),
      step: computed.step,
    },
    ...(base ? { through: whole.findLast(([, value]) => value !== null)?.[0] } : {}),
  };
};

const soFar = (
  original: Result,
  whole: Computed,
  grid: Grid | undefined,
  { start, end, now }: Context,
  cut: () => Computed,
): number | null => {
  if (original.computed.value === null || now < start) return null;
  if (now >= end) return whole.value;
  if (grid && lengthOf(grid.duration) >= DAY) return null;
  return cut().value;
};

export const computeAll = (
  config: Config,
  sources: readonly (Source | undefined)[],
  context: Context,
  failed?: (index: number, error: unknown) => void,
): Computed[] => {
  const done = new Map<number, Result | undefined>();
  const resultOf = (index: number): Result | undefined => {
    if (done.has(index)) return done.get(index);
    const result = attempt(index);
    done.set(index, result);
    return result;
  };
  const attempt = (index: number): Result | undefined => {
    if (!failed) return compute(index);
    try {
      return compute(index);
    } catch (error) {
      failed(index, error);
      return undefined;
    }
  };
  const compute = (index: number): Result | undefined => {
    const series = config.series[index];
    const source = sources[index];
    if (!series || !source) return undefined;
    const original =
      series.compareOf === undefined ? undefined : resultOf(series.compareOf);
    if (series.formula) {
      const { expression, operands } = series.formula;
      const given = new Map<string, Operand>();
      for (const [name, at] of operands) {
        const operand = resultOf(at)?.operand;
        if (!operand) return undefined;
        given.set(name, operand);
      }
      return computeFormula(series, expression, given, context, original);
    }
    const computed = computeSeries(series, source, {
      ...context,
      original: original?.computed,
    });
    return { computed, operand: operandOf(series, source, computed, context) };
  };
  return config.series.map(({ index }) => resultOf(index)?.computed ?? NOTHING);
};
