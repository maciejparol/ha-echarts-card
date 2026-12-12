import {
  LitElement,
  html,
  nothing,
  type PropertyValues,
  type TemplateResult,
} from "lit";
import { styleMap } from "lit/directives/style-map.js";
import { normalizeConfig } from "./config";
import { fetchStatisticInfo, type StatisticInfo } from "./data/history";
import {
  SINGLE_VALUE,
  addState,
  computeSeries,
  extendHistory,
  loadSeries,
  stateTime,
  type Computed,
  type Source,
} from "./data/series";
import { isZero, NO_TIME } from "./duration";
import { createChart, type Chart, type ChartClick, type Option } from "./echarts";
import { Gesture, runAction, type ActionKind, type Actions } from "./actions";
import { configForm } from "./editor";
import { DEFAULT_COLLECTION, energyCollection, energySpan, periodFor } from "./energy";
import { formatter, type Formatter } from "./format";
import {
  entityName,
  isStatistic,
  type HomeAssistant,
  type LovelaceCardConfig,
} from "./ha";
import { localizer, type Localize } from "./localize";
import { buildOption, type BuildContext } from "./options";
import { formatSeriesValue, thresholdColor } from "./options/common";
import { computeSpan, type Span } from "./span";
import { cardStyles } from "./styles";
import { TABLE_ROWS, csvName, download, tableOf, toCsv } from "./table";
import { readTheme, resolveColor, seriesColor } from "./theme";
import type { Config, Series } from "./types";

export const CARD_TYPE = "echarts-card";
const TICK_MS = 60_000;
const ENERGY_TRIES = 20;
const ENERGY_RETRY_MS = 500;
const NEAR_VIEW = "300px";
const RENDER_THROTTLE_MS = 400;
const RELOAD_OVERLAP_MS = 60_000;
const COLUMNS = 2000;
const GENERATOR_THROTTLE_MS = 10_000;

const EMPTY: Computed = { points: [], value: null, first: null };

const errorText = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String(error.message);
  }
  return String(error);
};

const dataKey = (raw: LovelaceCardConfig): string =>
  JSON.stringify([
    raw.chart_type,
    raw.graph_span,
    raw.span,
    raw.series,
    raw.all_series_config,
    raw.mark_areas,
    raw.energy_date_selection,
    raw.collection_key,
  ]);

const namer = (config: Config | undefined, hass: HomeAssistant | undefined): unknown =>
  [...(config?.series ?? []), ...(config?.markLines ?? [])].some(
    ({ name }) => typeof name === "object",
  )
    ? hass?.formatEntityName
    : undefined;

interface Target {
  key: string;
  actions: Actions;
  fire: (kind: ActionKind) => void;
}

export class EChartsCard extends LitElement {
  static override styles = cardStyles;

  static override properties = {
    hass: { attribute: false },
    config: { state: true },
    computed: { state: true },
    loading: { state: true },
    error: { state: true },
    computeError: { state: true },
    buildError: { state: true },
    tableOpen: { state: true },
  };

  declare hass: HomeAssistant | undefined;
  declare config: Config | undefined;
  declare computed: Computed[];
  declare loading: boolean;
  declare error: string | undefined;
  declare computeError: string | undefined;
  declare buildError: string | undefined;
  declare tableOpen: boolean;

  private sources: (Source | undefined)[] = [];
  private loadedKey: string | undefined;
  private fetched: Span | undefined;
  private energyPeriod: Span | undefined;
  private energyKey: string | undefined;
  private energyPanel: string | undefined;
  private energyStop: (() => void) | undefined;
  private energyWait: number | undefined;
  private energyTries = 0;
  private readonly about = new Map<string, StatisticInfo>();
  private readonly gesture = new Gesture();
  private motion: MediaQueryList | undefined;
  private readonly onMotion = () => {
    this.buildChartOption();
    this.requestUpdate();
  };
  private fetchedAt = 0;
  private loadedAt = 0;
  private generation = 0;
  private generatorRun = 0;
  private seen = new Map<number, string>();
  private linesSeen = "";
  private span: Span | undefined;
  private context: BuildContext | undefined;
  private option: Option | undefined;
  private painted: Option | undefined;
  private fresh = true;
  private themes: unknown;
  private locale: unknown;
  private naming: unknown;
  private chart: Chart | undefined;
  private chartHost: HTMLElement | undefined;
  private width = 0;
  private resizer: ResizeObserver | undefined;
  private viewer: IntersectionObserver | undefined;
  private away = false;
  private tick: number | undefined;
  private renderTimer: number | undefined;
  private lastCompute = 0;

  constructor() {
    super();
    this.computed = [];
    this.loading = false;
    this.tableOpen = false;
  }

  static getConfigForm() {
    return configForm(localizer(document.documentElement.lang || navigator.language));
  }

  static getStubConfig(hass: HomeAssistant): Record<string, unknown> {
    const entity = Object.values(hass.states).find(
      (state) =>
        state?.entity_id.startsWith("sensor.") &&
        typeof state.attributes.unit_of_measurement === "string" &&
        Number.isFinite(Number(state.state)),
    );
    return {
      graph_span: "24h",
      series: [{ entity: entity?.entity_id ?? "sensor.example", type: "area" }],
    };
  }

  setConfig(raw: LovelaceCardConfig): void {
    const config = normalizeConfig(raw);
    const key = dataKey(raw);
    const renderer = this.config?.renderer;
    this.config = config;
    this.fresh = true;
    if (renderer !== config.renderer) this.destroyChart();
    this.chart?.setGroup(config.group);
    if (config.energy?.key !== this.energyKey) {
      this.stopEnergy();
      this.energyPeriod = undefined;
    }
    if (key === this.loadedKey) {
      this.scheduleCompute();
      return;
    }
    this.loadedKey = key;
    this.sources = [];
    this.fetched = undefined;
    this.computed = [];
    this.error = undefined;
    this.seen.clear();
    if (this.isConnected) void this.refresh();
    this.watchEnergy();
  }

  getCardSize(): number {
    const height = Number.parseInt(this.config?.height ?? "220", 10) || 220;
    return Math.max(2, Math.round(height / 50) + (this.config?.header.show ? 1 : 0));
  }

  getGridOptions() {
    return { columns: 12, min_columns: 3, min_rows: 2 };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.motion.addEventListener("change", this.onMotion);
    this.tick = window.setInterval(() => {
      this.onTick();
    }, TICK_MS);
    this.watchView();
    if (this.fetched) this.onTick();
    else void this.refresh();
    this.watchEnergy();
  }

  private watchView(): void {
    if (typeof IntersectionObserver === "undefined") return;
    this.viewer = new IntersectionObserver(
      (entries) => {
        this.away = entries.at(-1)?.isIntersecting === false;
        if (!this.away) this.requestUpdate();
      },
      { rootMargin: NEAR_VIEW },
    );
    this.viewer.observe(this);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.clearInterval(this.tick);
    this.motion?.removeEventListener("change", this.onMotion);
    this.viewer?.disconnect();
    this.away = false;
    this.stopEnergy();
    this.gesture.dispose();
    window.clearTimeout(this.renderTimer);
    this.renderTimer = undefined;
    this.destroyChart();
  }

  protected override shouldUpdate(changed: PropertyValues<this>): boolean {
    if (changed.size !== 1 || !changed.has("hass")) return true;
    const old = changed.get("hass");
    const hass = this.hass;
    if (!old || !hass || !this.config) return true;
    return (
      old.themes !== hass.themes ||
      old.locale !== hass.locale ||
      old.panelUrl !== hass.panelUrl ||
      namer(this.config, old) !== namer(this.config, hass) ||
      this.watched().some((entity) => old.states[entity] !== hass.states[entity])
    );
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("hass") && this.hass) {
      if (!this.fetched && !this.loading) void this.refresh();
      else this.liveUpdate(this.hass);
      this.watchEnergy();
    }
    const themes = this.hass?.themes;
    const locale = this.hass?.locale ?? this.hass?.language;
    const naming = namer(this.config, this.hass);
    if (
      changed.has("computed") ||
      changed.has("config") ||
      themes !== this.themes ||
      locale !== this.locale ||
      naming !== this.naming
    ) {
      this.themes = themes;
      this.locale = locale;
      this.naming = naming;
      this.buildChartOption();
    }
  }

  protected override updated(): void {
    this.ensureChart();
    if (this.away && this.painted && this.config?.group === undefined) return;
    if (this.chart && this.option && this.option !== this.painted) {
      this.chart.setOption(
        this.option,
        this.fresh ? { notMerge: true } : { replaceMerge: ["series", "visualMap"] },
      );
      this.painted = this.option;
      this.fresh = false;
    }
  }

  override render(): TemplateResult | typeof nothing {
    const config = this.config;
    if (!config) return nothing;
    const t = this.localize();
    const error = this.error ?? this.computeError ?? this.buildError;
    const empty =
      !this.loading && !error && this.fetched !== undefined && this.isEmpty();
    return html`<ha-card>
      ${this.renderHeader()}
      <div class="chart-wrap" style=${styleMap({ "--chart-height": config.height })}>
        <div
          class="chart"
          role="img"
          aria-label=${config.title ?? config.chartType}
        ></div>
        ${
          this.loading
            ? html`<div class="overlay" aria-label=${t("loading")}>
                <svg class="skeleton" viewBox="0 0 400 100" preserveAspectRatio="none">
                  <path
                    d="M0 70 C 50 20, 90 90, 140 55 S 230 15, 270 50 S 350 85, 400 30"
                  />
                </svg>
              </div>`
            : nothing
        }
        ${empty ? html`<div class="overlay">${t("no_data")}</div>` : nothing}
        ${error ? html`<div class="overlay error">${error}</div>` : nothing}
        ${this.tableOpen && this.context ? this.renderTable(this.context) : nothing}
      </div>
    </ha-card>`;
  }

  private renderTable(context: BuildContext): TemplateResult {
    const { fmt, t } = context;
    const table = tableOf(context);
    const rows = table.rows.slice(-TABLE_ROWS).reverse();
    const hidden = table.rows.length - rows.length;
    return html`<div
      class="data"
      role="dialog"
      aria-label=${t("tool.table")}
      @keydown=${(event: KeyboardEvent) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        this.tableOpen = false;
      }}
    >
      <div class="data-bar">
        <span class="data-title">${t("tool.table")}</span>
        <button
          type="button"
          class="data-button"
          @click=${() => {
            this.downloadCsv();
          }}
        >
          ${t("tool.csv")}
        </button>
        <button
          type="button"
          class="data-button close"
          aria-label=${t("table.close")}
          title=${t("table.close")}
          @click=${() => {
            this.tableOpen = false;
          }}
        >
          ✕
        </button>
      </div>
      <div class="data-scroll" tabindex="0">
        <table>
          <thead>
            <tr>
              <th scope="col">${t("table.time")}</th>
              ${table.columns.map(
                (column) =>
                  html`<th scope="col">
                    <span
                      class="dot"
                      style=${styleMap({ "--dot": column.color })}
                    ></span
                    >${column.name}
                  </th>`,
              )}
            </tr>
          </thead>
          <tbody>
            ${
              rows.length
                ? rows.map(
                    (row) =>
                      html`<tr>
                        <th scope="row">${fmt.dateTime(row.at)}</th>
                        ${row.values.map(
                          (value, column) =>
                            html`<td>
                              ${
                                value === undefined
                                  ? ""
                                  : formatSeriesValue(
                                      context,
                                      table.columns[column]?.index ?? 0,
                                      value,
                                    )
                              }
                            </td>`,
                        )}
                      </tr>`,
                  )
                : html`<tr>
                    <td class="data-empty" colspan=${table.columns.length + 1}>
                      ${t("no_data")}
                    </td>
                  </tr>`
            }
          </tbody>
        </table>
      </div>
      ${
        hidden > 0
          ? html`<div class="data-note">
              ${t("table.latest")
                .replace("{shown}", fmt.number(rows.length))
                .replace("{total}", fmt.number(table.rows.length))}
            </div>`
          : nothing
      }
    </div>`;
  }

  private openTable(): void {
    this.tableOpen = true;
    void this.updateComplete.then(() => {
      this.renderRoot.querySelector<HTMLElement>(".data .close")?.focus();
    });
  }

  private downloadCsv(): void {
    const context = this.context;
    if (!context) return;
    download(
      csvName(context.config.title, context.now),
      toCsv(tableOf(context), context.t("table.time")),
    );
  }

  private renderHeader(): TemplateResult | typeof nothing {
    const config = this.config;
    const context = this.context;
    if (!config?.header.show) return nothing;
    const shown = config.header.showStates
      ? config.series.filter((series) => series.show.in_header)
      : [];
    const states =
      shown.length && context
        ? html`<div class="states">
            ${shown.map((series) => this.renderState(series, context))}
          </div>`
        : nothing;
    const title = config.header.title;
    if (title && config.header.standard) {
      return html`${this.renderTitle(title, "card-header")}
        <div class="header below">${states}</div>`;
    }
    return html`<div class="header">
      ${title ? this.renderTitle(title, "title") : nothing} ${states}
    </div>`;
  }

  private renderTitle(title: string, look: "title" | "card-header"): TemplateResult {
    const config = this.config;
    if (!config || Object.keys(config.actions).length === 0) {
      return html`<div class=${look}>${title}</div>`;
    }
    const press = this.pressable(
      this.target("title", config.series[0]?.entity, config.actions),
    );
    return html`<div
      class="${look} action"
      role="button"
      tabindex="0"
      @pointerdown=${press.down}
      @pointermove=${press.move}
      @pointerup=${press.up}
      @pointercancel=${press.cancel}
      @pointerleave=${press.cancel}
      @contextmenu=${press.menu}
      @keydown=${press.key}
    >
      ${title}
    </div>`;
  }

  private renderState(series: Series, context: BuildContext): TemplateResult {
    const config = this.config;
    const index = series.index;
    const data = this.computed[index] ?? EMPTY;
    const fmt = context.fmt;
    const own = context.colors[index] ?? "var(--primary-color)";
    const color = series.thresholds.length
      ? thresholdColor(context, series, data.value, own)
      : own;
    const decimals = context.decimals[index];
    const delta =
      config?.header.showTrend && data.value !== null && data.first !== null
        ? data.value - data.first
        : 0;
    const press = this.pressable(
      this.target(`state-${series.id}`, series.entity, series.actions),
    );
    return html`<div
      class="state"
      role="button"
      tabindex="0"
      style=${styleMap({
        "--state-color": config?.header.colorize ? color : "var(--primary-text-color)",
        "--dot": color,
      })}
      @pointerdown=${press.down}
      @pointermove=${press.move}
      @pointerup=${press.up}
      @pointercancel=${press.cancel}
      @pointerleave=${press.cancel}
      @contextmenu=${press.menu}
      @keydown=${press.key}
    >
      <div class="value">
        ${data.value === null ? "—" : fmt.number(data.value, decimals)}
        <span class="unit">${context.units[index] ?? ""}</span>
        ${
          delta
            ? html`<span class="trend"
                >${delta > 0 ? "▲" : "▼"}
                ${fmt.value(Math.abs(delta), context.units[index], decimals)}</span
              >`
            : nothing
        }
      </div>
      <div class="name">
        <span class="dot"></span><span class="label">${context.names[index]}</span>
      </div>
    </div>`;
  }

  private localize(): Localize {
    return localizer(this.hass?.locale?.language ?? this.hass?.language);
  }

  private isEmpty(): boolean {
    const chartType = this.config?.chartType ?? "line";
    const computed = this.computed.filter(
      (_, index) => !this.config?.series[index]?.role,
    );
    if (SINGLE_VALUE.has(chartType))
      return computed.every((data) => data.value === null);
    if (chartType === "timeline") return computed.every((data) => !data.states?.length);
    if (chartType === "xy")
      return (
        !computed[0]?.points.length ||
        computed.slice(1).every((data) => data.points.length === 0)
      );
    return computed.every((data) => data.points.length === 0);
  }

  private watched(): string[] {
    const config = this.config;
    if (!config) return [];
    return [
      ...config.series.map((series) => series.entity),
      ...config.markLines.flatMap((line) => (line.entity ? [line.entity] : [])),
    ];
  }

  private window(now: number): Span {
    const config = this.config;
    if (config?.energy && this.energyPeriod) return this.energyPeriod;
    return computeSpan(
      now,
      config?.graphSpan ?? NO_TIME,
      config?.span ?? { offset: NO_TIME },
    );
  }

  private watchEnergy(): void {
    const key = this.config?.energy?.key;
    if (!this.isConnected || !this.hass || !key) return;
    const panel = key === DEFAULT_COLLECTION ? this.hass.panelUrl : undefined;
    if (key === this.energyKey && panel === this.energyPanel) return;
    this.stopEnergy();
    if (panel !== this.energyPanel) this.energyPeriod = undefined;
    this.energyKey = key;
    this.energyPanel = panel;
    this.energyTries = 0;
    this.findEnergy();
  }

  private findEnergy(): void {
    this.energyWait = undefined;
    const key = this.energyKey;
    const hass = this.hass;
    if (!key || !hass) return;
    const collection = energyCollection(hass, key);
    if (collection) {
      this.energyStop = collection.subscribe((data) => {
        const span = energySpan(data, Date.now());
        const old = this.energyPeriod;
        if (old?.start === span.start && old.end === span.end) return;
        this.energyPeriod = span;
        void this.refresh();
      });
      return;
    }
    this.energyTries += 1;
    if (this.energyTries >= ENERGY_TRIES) {
      void this.refresh();
      return;
    }
    this.energyWait = window.setTimeout(() => {
      this.findEnergy();
    }, ENERGY_RETRY_MS);
  }

  private stopEnergy(): void {
    this.energyStop?.();
    this.energyStop = undefined;
    window.clearTimeout(this.energyWait);
    this.energyWait = undefined;
    this.energyKey = undefined;
  }

  private onTick(): void {
    const config = this.config;
    if (!config || !this.hass) return;
    const now = Date.now();
    const span = this.window(now);
    const anchored = config.span.start !== undefined || config.span.end !== undefined;
    if (
      now - this.fetchedAt >= config.updateIntervalMs ||
      this.error !== undefined ||
      (anchored && span.start !== this.fetched?.start)
    ) {
      void this.refresh();
    } else {
      this.scheduleCompute();
    }
  }

  private async refresh(): Promise<void> {
    const { config, hass } = this;
    if (!config || !hass || !this.isConnected) return;
    if (config.energy && !this.energyPeriod && this.energyTries < ENERGY_TRIES) {
      this.loading = true;
      return;
    }
    const generation = ++this.generation;
    const now = Date.now();
    const span = this.window(now);
    const suited = config.energy && this.energyPeriod ? periodFor(span) : undefined;
    const since = this.since(span);
    const previous = this.sources;
    this.loading = previous.length === 0;
    this.fetchedAt = now;
    if (config.series.some((series) => series.generator)) this.generatorRun = now;
    try {
      await this.learn(hass, config);
      const sources = await Promise.all(
        config.series.map((series, index) => {
          const source = previous[index];
          return since !== undefined &&
            source?.kind === "history" &&
            series.offset.months === 0
            ? extendHistory(hass, series, source, since, span)
            : loadSeries(
                hass,
                series,
                span,
                config.chartType,
                suited,
                this.about.get(series.entity),
              );
        }),
      );
      if (generation !== this.generation) return;
      this.sources = sources;
      this.fetched = span;
      this.loadedAt = now;
      this.error = undefined;
      this.catchUp(span.start);
    } catch (error) {
      if (generation !== this.generation) return;
      this.fetched ??= span;
      this.error = errorText(error);
    } finally {
      if (generation === this.generation) this.loading = false;
    }
    this.compute();
  }

  private async learn(hass: HomeAssistant, config: Config): Promise<void> {
    const ids = new Set(
      config.series
        .filter((series) => series.statistics && isStatistic(series.entity))
        .map((series) => series.entity)
        .filter((id) => !this.about.has(id)),
    );
    if (ids.size === 0) return;
    const found = await fetchStatisticInfo(hass, [...ids]);
    for (const [id, info] of found) this.about.set(id, info);
    const missing = [...ids].find((id) => !found.has(id));
    if (missing !== undefined) {
      throw new Error(
        `Home Assistant has no statistic ${missing}; see Developer tools, Statistics`,
      );
    }
  }

  private since(span: Span): number | undefined {
    const fetched = this.fetched;
    if (!fetched || this.error !== undefined) return undefined;
    const overlaps =
      span.start >= fetched.start &&
      span.start <= fetched.end &&
      span.end >= fetched.end;
    return overlaps ? this.loadedAt - RELOAD_OVERLAP_MS : undefined;
  }

  private catchUp(start: number): void {
    const { config, hass } = this;
    if (!config || !hass) return;
    for (const series of config.series) {
      const entity = hass.states[series.entity];
      if (!entity) continue;
      this.seen.set(series.index, entity.last_updated);
      const source = this.sources[series.index];
      if (source?.kind !== "history" || !isZero(series.offset)) continue;
      const at = stateTime(entity);
      if (at > (source.states.at(-1)?.t ?? -Infinity)) {
        addState(source, { t: at, s: entity.state, a: entity.attributes }, start);
      }
    }
  }

  private liveUpdate(hass: HomeAssistant): void {
    const config = this.config;
    if (!config) return;
    let changed = false;
    let regenerate = false;
    const start = this.window(Date.now()).start;
    for (const series of config.series) {
      const entity = hass.states[series.entity];
      if (!entity) continue;
      const previous = this.seen.get(series.index);
      if (previous === entity.last_updated) continue;
      this.seen.set(series.index, entity.last_updated);
      changed = true;
      if (previous === undefined) continue;
      if (series.generator) {
        regenerate = true;
        continue;
      }
      const source = this.sources[series.index];
      if (source?.kind === "history" && isZero(series.offset)) {
        addState(
          source,
          { t: stateTime(entity), s: entity.state, a: entity.attributes },
          start,
        );
      }
    }
    const lines = config.markLines
      .map((line) => (line.entity ? hass.states[line.entity]?.last_updated : ""))
      .join("|");
    if (lines !== this.linesSeen) {
      this.linesSeen = lines;
      changed = true;
    }
    if (regenerate && Date.now() - this.generatorRun > GENERATOR_THROTTLE_MS) {
      void this.refresh();
    } else if (changed) {
      this.scheduleCompute();
    }
  }

  private scheduleCompute(): void {
    if (this.renderTimer !== undefined) return;
    const wait = Math.max(0, RENDER_THROTTLE_MS - (Date.now() - this.lastCompute));
    this.renderTimer = window.setTimeout(() => {
      this.renderTimer = undefined;
      this.compute();
    }, wait);
  }

  private compute(): void {
    const { config, hass } = this;
    if (!config || !hass) return;
    const now = Date.now();
    this.lastCompute = now;
    const span = this.window(now);
    this.span = span;
    try {
      this.computed = config.series.map((series, index) => {
        const source = this.sources[index];
        return source
          ? computeSeries(series, source, {
              hass,
              start: span.start,
              end: span.end,
              now,
              chartType: config.chartType,
            })
          : EMPTY;
      });
      this.computeError = undefined;
    } catch (error) {
      this.computeError = errorText(error);
    }
  }

  private buildChartOption(): void {
    const { config, hass, span } = this;
    if (!config || !hass || !span) return;
    const dark =
      hass.themes?.darkMode ??
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = readTheme(this, dark, config.colors);
    const fmt: Formatter = formatter(hass, config.hours12);
    const units = config.series.map((series) => {
      if (series.unit !== undefined) return series.unit;
      if (series.attribute !== undefined) return undefined;
      const unit =
        this.about.get(series.entity)?.unit ??
        hass.states[series.entity]?.attributes.unit_of_measurement;
      return typeof unit === "string" ? unit : undefined;
    });
    this.context = {
      config,
      data: this.computed,
      colors: config.series.reduce<string[]>((colors, series) => {
        const original =
          series.compareOf === undefined || series.color !== undefined
            ? undefined
            : colors[series.compareOf];
        colors.push(original ?? seriesColor(theme, this, series.index, series.color));
        return colors;
      }, []),
      names: config.series.reduce<string[]>((names, series) => {
        const own =
          entityName(hass, series.entity, series.name) ??
          this.about.get(series.entity)?.name ??
          series.entity;
        const original =
          series.compareOf === undefined || series.name !== undefined
            ? undefined
            : names[series.compareOf];
        names.push(
          original === undefined
            ? own
            : `${original} (${fmt.ago(series.compare?.duration ?? NO_TIME)})`,
        );
        return names;
      }, []),
      units,
      decimals: config.series.map(
        (series) =>
          series.precision ?? hass.entities?.[series.entity]?.display_precision,
      ),
      theme,
      fmt,
      t: this.localize(),
      hass,
      span,
      now: Date.now(),
      resolve: (color) => resolveColor(this, color),
      still: this.motion?.matches ?? false,
      columns: this.columns(),
      tools: {
        table: () => {
          this.openTable();
        },
        csv: () => {
          this.downloadCsv();
        },
      },
    };
    try {
      this.option = buildOption(this.context);
      this.buildError = undefined;
    } catch (error) {
      this.buildError = errorText(error);
    }
  }

  private columns(): number {
    const width = this.width || this.clientWidth;
    return width > 0 ? Math.round(width * (window.devicePixelRatio || 1)) : COLUMNS;
  }

  private ensureChart(): void {
    const host = this.renderRoot.querySelector<HTMLElement>(".chart");
    if (!host || !this.config) return;
    if (this.chart && this.chartHost === host) return;
    this.destroyChart();
    this.chart = createChart(host, this.config.renderer);
    this.chart.setGroup(this.config.group);
    this.chartHost = host;
    this.chart.on("mousedown", (params) => {
      const target = this.targetOf(params);
      if (target) this.gesture.down(target.key, target.actions, target.fire, params.at);
    });
    this.chart.on("click", (params) => {
      const target = this.targetOf(params);
      if (target) this.gesture.up(target.key, target.actions, target.fire);
    });
    this.chart.onMove((at) => {
      this.gesture.move(at);
    });
    if (typeof ResizeObserver !== "undefined") {
      this.resizer = new ResizeObserver((entries) => {
        this.chart?.resize();
        this.width = entries[0]?.contentRect.width ?? 0;
        const drawn = this.context?.columns;
        const needed = this.columns();
        if (drawn !== undefined && (needed > drawn || needed < drawn / 2)) {
          this.buildChartOption();
          this.requestUpdate();
        }
      });
      this.resizer.observe(host);
    }
  }

  private destroyChart(): void {
    this.resizer?.disconnect();
    this.resizer = undefined;
    this.chart?.dispose();
    this.chart = undefined;
    this.chartHost = undefined;
    this.painted = undefined;
    this.fresh = true;
  }

  private targetOf(params: ChartClick): Target | undefined {
    const config = this.config;
    if (!config) return undefined;
    const data = params.data;
    if (
      data &&
      typeof data === "object" &&
      "entity" in data &&
      typeof data.entity === "string"
    ) {
      const entity = data.entity;
      const series = config.series.find((item) => item.entity === entity);
      return this.target(`entity-${entity}`, entity, series?.actions ?? config.actions);
    }
    const id = params.seriesId?.replace(/-(pulse|base|average|trend)$/, "");
    const series = config.series.find((item) => item.id === id);
    return series && this.target(series.id, series.entity, series.actions);
  }

  private target(key: string, entity: string | undefined, actions: Actions): Target {
    return {
      key,
      actions,
      fire: (kind) => {
        const opened = isStatistic(entity) ? undefined : entity;
        runAction(this, opened, actions, kind);
      },
    };
  }

  private pressable(target: Target) {
    return {
      down: (event: PointerEvent) => {
        this.gesture.down(target.key, target.actions, target.fire, [
          event.clientX,
          event.clientY,
        ]);
      },
      move: (event: PointerEvent) => {
        this.gesture.move([event.clientX, event.clientY]);
      },
      up: () => {
        this.gesture.up(target.key, target.actions, target.fire);
      },
      cancel: () => {
        this.gesture.cancel();
      },
      menu: (event: Event) => {
        if (target.actions.hold) event.preventDefault();
      },
      key: (event: KeyboardEvent) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        target.fire("tap");
      },
    };
  }
}
