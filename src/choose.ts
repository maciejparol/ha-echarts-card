export const SERIES_ACTIONS = [
  "toggle-series",
  "isolate-series",
  "show-series",
  "hide-series",
] as const;
export type SeriesAction = (typeof SERIES_ACTIONS)[number];

export const isSeriesAction = (action: unknown): action is SeriesAction =>
  (SERIES_ACTIONS as readonly unknown[]).includes(action);

export interface SeriesPick {
  entity?: string;
  attribute?: string;
  index?: number;
}

export interface Chooser {
  readonly groupName: string | undefined;
  choices(): {
    pick: Required<Pick<SeriesPick, "index">> & SeriesPick;
    shown: boolean;
  }[];
  choose(shown: ReadonlyMap<number, boolean>): void;
}

const matches = (pick: SeriesPick, item: SeriesPick): boolean =>
  pick.index === undefined
    ? pick.entity === item.entity &&
      (pick.attribute === undefined || pick.attribute === item.attribute)
    : pick.index === item.index;

export const chooseSeries = (
  charts: Iterable<Chooser>,
  action: SeriesAction,
  picks: readonly SeriesPick[] | undefined,
): void => {
  const found = [...charts].map((chart) => {
    const items = chart.choices();
    const picked = items.filter(({ pick }) =>
      picks
        ? picks.some((one) => matches(one, pick))
        : action === "show-series" || action === "hide-series",
    );
    return { chart, items, picked };
  });
  const touched = found.filter(({ picked }) => picked.length > 0);
  if (touched.length === 0) return;
  const set = (
    { chart }: (typeof found)[number],
    items: (typeof found)[number]["items"],
    shown: (index: number) => boolean,
  ) => {
    chart.choose(
      new Map(
        items.map(({ pick }): [number, boolean] => [pick.index, shown(pick.index)]),
      ),
    );
  };
  if (action === "isolate-series") {
    const alone = touched.every(({ items, picked }) =>
      items.every((item) => item.shown === picked.includes(item)),
    );
    for (const one of touched) {
      const kept = new Set(one.picked.map(({ pick }) => pick.index));
      set(one, one.items, (index) => alone || kept.has(index));
    }
    return;
  }
  const show =
    action === "show-series" ||
    (action === "toggle-series" &&
      !touched.some(({ picked }) => picked.some(({ shown }) => shown)));
  for (const one of touched) set(one, one.picked, () => show);
};

const charts = new Set<Chooser>();

const picksOf = (value: unknown): SeriesPick[] | undefined => {
  if (value === undefined || value === null) return undefined;
  const list = [value].flat() as (SeriesPick | null)[];
  return list.map((item) => {
    if (typeof item !== "object" || item === null) {
      throw new Error("each of series needs an entity or an index");
    }
    const { entity, attribute, index } = item;
    if (typeof entity !== "string" && typeof index !== "number") {
      throw new Error("each of series needs an entity or an index");
    }
    return { entity, attribute, index };
  });
};

const onCustom = (event: Event): void => {
  const detail = (event as CustomEvent<{ echarts_card?: unknown } | null>).detail;
  const asked = detail?.echarts_card;
  if (!asked || typeof asked !== "object") return;
  const { action, group, series } = asked as Record<string, unknown>;
  try {
    if (!isSeriesAction(action)) {
      throw new Error(`action must be one of: ${SERIES_ACTIONS.join(", ")}`);
    }
    const picks = picksOf(series);
    if (!picks && action !== "show-series") throw new Error(`${action} needs series`);
    const name =
      typeof group === "string" || typeof group === "number"
        ? String(group)
        : undefined;
    chooseSeries(
      [...charts].filter((chart) => name === undefined || chart.groupName === name),
      action,
      picks,
    );
  } catch (error) {
    console.warn(
      `echarts_card: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
};

export const listen = (chart: Chooser): void => {
  if (charts.size === 0) window.addEventListener("ll-custom", onCustom);
  charts.add(chart);
};

export const unlisten = (chart: Chooser): void => {
  charts.delete(chart);
  if (charts.size === 0) window.removeEventListener("ll-custom", onCustom);
};
