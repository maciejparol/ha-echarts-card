import {
  LitElement,
  html,
  nothing,
  type PropertyValues,
  type TemplateResult,
} from "lit";
import { styleMap } from "lit/directives/style-map.js";
import { followedConfig, normalizeConfig, withPreset } from "./config";
import { computeAll } from "./data/formula";
import { fetchStatisticInfo, type StatisticInfo } from "./data/history";
import {
  SINGLE_VALUE,
  addState,
  extendHistory,
  loadSeries,
  stateTime,
  type Computed,
  type Source,
} from "./data/series";
import { isZero, NO_TIME } from "./duration";
import { createChart, type Chart, type ChartClick, type Option } from "./echarts";
import { Gesture, runAction, type ActionKind, type Actions } from "./actions";
import { configProblems, createEditor } from "./editor-file";
import { DEFAULT_COLLECTION, energyCollection, energySpan, periodFor } from "./energy";
import { formatter, type Formatter } from "./format";
import {
  entityName,
  firstWeekday,
  isStatistic,
  type HomeAssistant,
  type LovelaceCardConfig,
} from "./ha";
import { localizer, type Localize } from "./localize";
import { buildOption, type BuildContext } from "./options";
import { formatSeriesValue, hiddenNames, thresholdColor } from "./options/common";
import { flows } from "./options/single";
import { joinBands } from "./data/bands";
import { forecastUnit } from "./data/forecast";
import { limitEntities, withLimits } from "./data/thresholds";
import { loadEnergyFlow, type EnergyFlow } from "./data/flow";
import {
  CALENDAR_PRESET,
  dayText,
  isPast,
  periodLabel,
  pickedSpan,
  pickedWindow,
  presetLabel,
  stepped,
  steppedPick,
} from "./range";
import { chooseSeries, isSeriesAction, listen, unlisten, type Chooser } from "./choose";
import { joinGroup, leaveGroup, turnGroup, type Turn } from "./together";
import { statOf } from "./data/summary";
import { sampled, statLabel } from "./options/overlays";
import { computeSpan, type Span } from "./span";
import { stubConfig } from "./stub";
import { cardStyles } from "./styles";
import { TABLE_ROWS, csvName, download, tableOf, toCsv } from "./table";
import { readTheme, resolveColor, seriesColor } from "./theme";
import type { CardConfig, Config, Preset, RangeSelector, Series } from "./types";

export const CARD_TYPE = "echarts-card";
const TICK_MS = 60_000;
const ENERGY_TRIES = 20;
const ENERGY_RETRY_MS = 500;
const NEAR_VIEW = "300px";
const RENDER_THROTTLE_MS = 400;
const RELOAD_OVERLAP_MS = 60_000;
const COLUMNS = 2000;
const GENERATOR_THROTTLE_MS = 10_000;

const NOT_AS_SHARES = new Set(["%", "°C", "°F", "K"]);

const EMPTY: Computed = { points: [], value: null, first: null };

const errorText = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String(error.message);
  }
  return String(error);
};

type Failures = Map<number, unknown>;

const isBlank = ({ points, value, states }: Computed): boolean =>
  points.length === 0 && value === null && !states?.length;

const dataKey = (raw: CardConfig): string =>
  JSON.stringify([
    raw.chart_type,
    raw.graph_span,
    raw.span,
    raw.series,
    raw.all_series_config,
    raw.mark_areas,
    raw.energy_dashboard,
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
    preview: { attribute: false },
    config: { state: true },
    problems: { state: true },
    computed: { state: true },
    loading: { state: true },
    error: { state: true },
    computeError: { state: true },
    buildError: { state: true },
    tableOpen: { state: true },
    preset: { state: true },
    steps: { state: true },
    turning: { state: true },
    picking: { state: true },
    selected: { state: true },
  };

  declare hass: HomeAssistant | undefined;
  declare preview: boolean | undefined;
  declare config: Config | undefined;
  declare problems: string[];
  declare computed: Computed[];
  declare loading: boolean;
  declare error: string | undefined;
  declare computeError: string | undefined;
  declare buildError: string | undefined;
  declare tableOpen: boolean;
  declare preset: Preset | undefined;
  declare steps: number;
  declare turning: boolean;
  declare picking: boolean;
  declare selected: Record<string, boolean>;

  private given: LovelaceCardConfig | undefined;
  private checked: LovelaceCardConfig | undefined;
  private base: Config | undefined;
  private held: Span | undefined;
  private picked: Span | undefined;
  private joined: string | undefined;
  private wanted: Record<string, boolean> = {};
  private keepHidden = false;
  private sources: (Source | undefined)[] = [];
  private notLoaded: Failures = new Map();
  private notComputed: Failures = new Map();
  private loadedKey: string | undefined;
  private fetched: Span | undefined;
  private energyFlow: EnergyFlow | undefined;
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
  private drawn: { from: Config; config: Config } | undefined;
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
    this.problems = [];
    this.loading = false;
    this.tableOpen = false;
    this.steps = 0;
    this.turning = false;
    this.picking = false;
    this.selected = {};
  }

  static getConfigElement(): Promise<HTMLElement> {
    return createEditor();
  }

  static getStubConfig(hass: HomeAssistant): Record<string, unknown> {
    return stubConfig(hass);
  }

  setConfig(raw: LovelaceCardConfig): void {
    const base = normalizeConfig(raw);
    this.given = raw;
    const { range } = base;
    const open =
      range?.first === this.base?.range?.first ? this.preset?.name : undefined;
    const preset =
      range?.presets.find(({ name }) => name === open) ??
      range?.presets.find(({ name }) => name === range.first);
    const config = range && preset ? withPreset(base, range, preset) : base;
    const key = dataKey(config.raw);
    const moved = this.held !== undefined;
    this.base = base;
    this.preset = preset;
    this.steps = 0;
    this.held = undefined;
    this.picked = undefined;
    this.picking = false;
    this.wanted = {};
    this.turning = false;
    this.use(config);
    if (config.energy?.key !== this.energyKey) {
      this.stopEnergy();
      this.energyPeriod = undefined;
    }
    if (this.isConnected && this.regroup()) {
      this.watchEnergy();
      return;
    }
    if (key === this.loadedKey && !moved) {
      this.scheduleCompute();
      return;
    }
    this.loadedKey = key;
    this.sources = [];
    this.energyFlow = undefined;
    this.fetched = undefined;
    this.computed = [];
    this.forgetFailures();
    this.error = undefined;
    this.seen.clear();
    if (this.isConnected) void this.refresh();
    this.watchEnergy();
  }

  private use(config: Config): void {
    const renderer = this.config?.renderer;
    this.config = config;
    this.fresh = true;
    this.keepHidden = false;
    if (renderer !== config.renderer) this.destroyChart();
    this.chart?.setGroup(config.group);
  }

  private turn(preset: Preset, steps = 0): void {
    const range = this.base?.range;
    if (!this.base || !range) return;
    if (preset !== this.preset) {
      if (preset.name !== CALENDAR_PRESET) this.picked = undefined;
      this.load(withPreset(this.base, range, preset), preset);
    }
    this.picking = false;
    const { config } = this;
    if (!config) return;
    this.steps = steps;
    this.held = this.picked
      ? steppedPick(config, this.picked, steps)
      : steps === 0
        ? undefined
        : stepped(config, Date.now(), steps, firstWeekday(this.hass));
    this.redraw();
    if (range.shared) this.publish();
  }

  private load(config: Config, preset: Preset | undefined): void {
    this.use(config);
    this.preset = preset;
    this.loadedKey = dataKey(config.raw);
    this.sources = [];
    this.forgetFailures();
    this.seen.clear();
  }

  private forgetFailures(): void {
    this.notLoaded = new Map();
    this.notComputed = new Map();
  }

  private async check(raw: LovelaceCardConfig): Promise<void> {
    const problems = await configProblems(raw);
    if (this.preview && this.checked === raw) this.problems = problems;
  }

  private redraw(): void {
    this.fresh = true;
    this.keepHidden = true;
    this.error = undefined;
    this.turning = true;
    void this.refresh();
  }

  get leads(): boolean {
    return this.base?.range?.shared === true;
  }

  follow(turn: Turn): void {
    const { base } = this;
    if (!base || base.energy || (base.range && !base.range.shared)) return;
    try {
      const config = followedConfig(base, turn);
      const same =
        this.sources.length > 0 &&
        dataKey(config.raw) === this.loadedKey &&
        this.held?.start === turn.held?.start &&
        this.held?.end === turn.held?.end;
      this.picked = turn.picked;
      this.picking = false;
      if (same) {
        this.use(config);
        this.preset = turn.preset;
        this.steps = turn.steps;
        this.scheduleCompute();
        return;
      }
      this.load(config, turn.preset);
      this.steps = turn.steps;
      this.held = turn.held;
      this.redraw();
    } catch (error) {
      this.error = errorText(error);
    }
  }

  private publish(): void {
    const { config, preset } = this;
    const range = this.base?.range;
    if (!this.joined || !config || !preset || !range) return;
    const { graph_span, span } = config.raw;
    turnGroup(this.joined, this, {
      range,
      preset,
      steps: this.steps,
      held: this.held,
      picked: this.picked,
      window: graph_span === undefined ? undefined : { graph_span, span },
    });
  }

  private regroup(): boolean {
    this.ungroup();
    const group = this.config?.group;
    if (group === undefined) return false;
    this.joined = group;
    const turn = joinGroup(group, this);
    const range = this.base?.range;
    if (turn && !this.base?.energy && (!range || range.shared)) {
      this.follow(turn);
      return true;
    }
    if (this.leads) this.publish();
    return false;
  }

  private ungroup(): void {
    if (this.joined !== undefined) leaveGroup(this.joined, this);
    this.joined = undefined;
  }

  private pick(from: string, to: string): void {
    const span = pickedSpan(from, to);
    const calendar = this.base?.range?.presets.find(
      ({ name }) => name === CALENDAR_PRESET,
    );
    if (!span || !calendar) return;
    this.picked = span;
    this.turn({ ...calendar, window: pickedWindow(span) });
  }

  getCardSize(): number {
    if (this.config?.bar) return 1;
    const height = Number.parseInt(this.config?.height ?? "220", 10) || 220;
    const rows =
      (this.config?.header.show ? 1 : 0) +
      (this.config?.range && this.rangePlace() !== "header" ? 1 : 0);
    return Math.max(2, Math.round(height / 50) + rows);
  }

  private rangePlace(): RangeSelector["position"] | undefined {
    const position = this.config?.range?.position;
    return position === "header" && !this.config?.header.show ? "top" : position;
  }

  getGridOptions() {
    return this.config?.bar
      ? { columns: 12, rows: "auto", min_columns: 3, min_rows: 1 }
      : { columns: 12, min_columns: 3, min_rows: 2 };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.motion.addEventListener("change", this.onMotion);
    this.tick = window.setInterval(() => {
      this.onTick();
    }, TICK_MS);
    this.watchView();
    listen(this);
    if (!this.regroup()) {
      if (this.fetched) this.onTick();
      else void this.refresh();
    }
    this.watchEnergy();
  }

  private watchView(): void {
    if (typeof IntersectionObserver === "undefined") return;
    this.away = true;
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
    unlisten(this);
    this.ungroup();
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
    const editing = this.preview ? this.given : undefined;
    if (editing !== this.checked) {
      this.checked = editing;
      if (editing) void this.check(editing);
      else this.problems = [];
    }
    if (changed.has("hass") && this.hass) {
      if (!this.fetched && !this.loading) void this.refresh();
      else this.liveUpdate(this.hass);
      this.watchEnergy();
    }
    const themes = this.hass?.themes;
    const locale = this.hass?.locale ?? this.hass?.language;
    const naming = namer(this.config, this.hass);
    if (this.turning) return;
    if (
      changed.has("computed") ||
      changed.has("config") ||
      changed.has("turning") ||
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
    if (!this.isConnected) return;
    if (this.away && this.config?.group === undefined) return;
    this.ensureChart();
    if (this.chart && this.option && this.option !== this.painted) {
      this.chart.setOption(
        this.option,
        this.fresh
          ? { notMerge: true, keepHidden: this.keepHidden }
          : { replaceMerge: ["series", "visualMap"] },
      );
      this.painted = this.option;
      this.fresh = false;
      this.keepHidden = false;
      if (Object.keys(this.wanted).length > 0) {
        this.chart.select(this.wanted);
        this.wanted = {};
      }
    }
  }

  override render(): TemplateResult | typeof nothing {
    const config = this.config;
    if (!config) return nothing;
    const t = this.localize();
    const error = this.error ?? this.computeError ?? this.buildError;
    const empty =
      !this.loading &&
      !this.turning &&
      !error &&
      this.fetched !== undefined &&
      this.isEmpty();
    const place = this.rangePlace();
    const missing = this.missing(t);
    const problems = [...this.problems, ...(error ? [] : this.failures())];
    if (config.bar) {
      return html`<ha-card class="bar ${config.show.background ? "" : "bare"}">
        ${this.renderHeader()} ${place === "header" ? nothing : this.renderRange()}
        ${this.renderNotes(problems)}
      </ha-card>`;
    }
    return html`<ha-card class=${config.show.background ? "" : "bare"}>
      ${this.renderHeader()} ${place === "top" ? this.renderRange() : nothing}
      <div class="chart-wrap" style=${styleMap({ "--chart-height": config.height })}>
        <div
          class="chart ${this.turning ? "turning" : ""}"
          style="position: absolute"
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
        ${
          empty
            ? html`<div class="overlay">
                ${missing.length ? this.renderNotes(missing) : t("no_data")}
              </div>`
            : nothing
        }
        ${error ? html`<div class="overlay error">${error}</div>` : nothing}
        ${this.tableOpen && this.context ? this.renderTable(this.context) : nothing}
      </div>
      ${this.renderNotes(empty ? problems : [...problems, ...missing])}
      ${place === "bottom" ? this.renderRange("bottom") : nothing}
    </ha-card>`;
  }

  private renderNotes(notes: readonly string[]): TemplateResult | typeof nothing {
    if (notes.length === 0) return nothing;
    return html`<ul class="notes" role="status">
      ${notes.map((note) => html`<li>${note}</li>`)}
    </ul>`;
  }

  private failures(): string[] {
    const series = this.config?.series ?? [];
    const texts = [...this.notLoaded, ...this.notComputed].map(
      ([index, error]) => `${series[index]?.entity ?? ""}: ${errorText(error)}`,
    );
    return [...new Set(texts)];
  }

  private missing(t: Localize): string[] {
    const { config, hass } = this;
    if (!config || !hass || this.loading || this.turning || !this.fetched) return [];
    const drawn = config.series
      .filter(
        ({ index, formula, entity }) =>
          !formula &&
          !isStatistic(entity) &&
          !this.notLoaded.has(index) &&
          !this.notComputed.has(index) &&
          isBlank(this.computed[index] ?? EMPTY),
      )
      .map(({ entity }) => entity);
    const lines = config.markLines.flatMap(({ entity }) => entity ?? []);
    return [...new Set([...drawn, ...lines, ...limitEntities(config)])]
      .filter((entity) => !hass.states[entity])
      .map((entity) => t("missing_entity").replace("{entity}", () => entity));
  }

  private renderRange(place = ""): TemplateResult | typeof nothing {
    const range = this.config?.range;
    if (!range || !this.hass) return nothing;
    const presets =
      range.type === "dropdown"
        ? this.renderDropdown(range)
        : this.renderPresets(range);
    const arrows = this.renderArrows(range);
    return html`<div class="range ${range.align} ${place}">
      ${range.align === "start" ? [presets, arrows] : [arrows, presets]}
      ${this.picking ? this.renderPicker() : nothing}
    </div>`;
  }

  private renderPicker(): TemplateResult {
    const t = this.localize();
    const { start, end } = this.window(Date.now());
    const field = (name: "from" | "to", at: number) =>
      html`<label>
        ${t(`range.${name}`)}
        <input type="date" name=${name} required .value=${dayText(at)} />
      </label>`;
    return html`<form
      class="pick"
      aria-label=${t("range.pick")}
      @submit=${(event: Event) => {
        event.preventDefault();
        const data = new FormData(event.target as HTMLFormElement);
        const day = (name: string) => {
          const value = data.get(name);
          return typeof value === "string" ? value : "";
        };
        this.pick(day("from"), day("to"));
      }}
    >
      ${field("from", start)} ${field("to", end - 1)}
      <button type="submit">${t("range.show")}</button>
    </form>`;
  }

  private renderPresets(range: RangeSelector): TemplateResult {
    return html`<div
      class="presets"
      role="group"
      aria-label=${this.localize()("range.period")}
    >
      ${range.presets.map((preset) => {
        const label = presetLabel(preset, this.hass);
        const shown = preset.name === this.preset?.name;
        return html`<button
          type="button"
          class="preset"
          aria-pressed=${shown ? "true" : "false"}
          aria-label=${label}
          title=${preset.icon ? label : nothing}
          @click=${() => {
            if (preset.name === CALENDAR_PRESET) {
              this.picking = !this.picking;
              return;
            }
            if (!shown || this.steps !== 0) this.turn(preset);
          }}
        >
          ${preset.icon ? html`<ha-icon .icon=${preset.icon}></ha-icon>` : label}
        </button>`;
      })}
    </div>`;
  }

  private renderDropdown(range: RangeSelector): TemplateResult {
    return html`<select
      class="presets"
      aria-label=${this.localize()("range.period")}
      @change=${(event: Event) => {
        const { selectedIndex } = event.target as HTMLSelectElement;
        const preset = range.presets[selectedIndex];
        if (preset?.name === CALENDAR_PRESET) this.picking = true;
        else if (preset) this.turn(preset);
      }}
    >
      ${range.presets.map(
        (preset) =>
          html`<option
            value=${preset.name}
            .selected=${preset.name === this.preset?.name}
          >
            ${presetLabel(preset, this.hass)}
          </option>`,
      )}
    </select>`;
  }

  private renderArrows(range: RangeSelector): TemplateResult | typeof nothing {
    const { navigation } = range;
    const { preset, steps } = this;
    if (!navigation || !preset) return nothing;
    const t = this.localize();
    const calendar = preset.name === CALENDAR_PRESET;
    const last =
      this.picked && this.config
        ? steppedPick(this.config, this.picked, steps + 1).start > Date.now()
        : steps >= navigation.max;
    const arrow = (by: 1 | -1) =>
      html`<button
        type="button"
        class="arrow"
        aria-label=${t(by < 0 ? "range.earlier" : "range.later")}
        title=${t(by < 0 ? "range.earlier" : "range.later")}
        ?disabled=${by > 0 && last}
        @click=${() => {
          this.turn(preset, steps + by);
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d=${by < 0 ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
        </svg>
      </button>`;
    return html`<div class="arrows">
      ${arrow(-1)}
      ${
        navigation.showRange
          ? html`<button
              type="button"
              class="period"
              aria-live="polite"
              title=${
                calendar ? t("range.pick") : steps === 0 ? nothing : t("range.now")
              }
              ?disabled=${steps === 0 && !calendar}
              @click=${() => {
                if (calendar) this.picking = !this.picking;
                else this.turn(preset);
              }}
            >
              ${this.periodText(preset)}
            </button>`
          : nothing
      }
      ${arrow(1)}
    </div>`;
  }

  private periodText(preset: Preset): string {
    const { config, hass, steps } = this;
    if (!config || !hass) return "";
    const now = Date.now();
    try {
      return periodLabel({
        config,
        preset,
        span: this.window(now),
        now,
        steps,
        hass,
        fmt: this.context?.fmt ?? formatter(hass, config.hours12),
        t: this.localize(),
      });
    } catch (error) {
      return errorText(error);
    }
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
        ? html`<div class="states ${config.header.mode}">
            ${shown.map((series) => this.renderState(series, context))}
          </div>`
        : nothing;
    const title = config.header.title;
    const size = config.header.size === "medium" ? "" : ` ${config.header.size}`;
    const range = this.rangePlace() === "header" ? this.renderRange() : nothing;
    if (title && config.header.standard) {
      return html`${
          range === nothing
            ? this.renderTitle(title, "card-header")
            : html`<div class="card-header heading">
                ${this.renderTitle(title, "name-only")} ${range}
              </div>`
        }
        <div class="header below${size}">${states}</div>`;
    }
    if (range !== nothing) {
      return html`<div class="header${size}">
        <div class="heading">
          ${title ? this.renderTitle(title, "title") : states} ${range}
        </div>
        ${title ? states : nothing}
      </div>`;
    }
    return html`<div class="header${size}">
      ${title ? this.renderTitle(title, "title") : nothing} ${states}
    </div>`;
  }

  private renderTitle(
    title: string,
    look: "title" | "card-header" | "name-only",
  ): TemplateResult {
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
    const drawn = context.config.series[index] ?? series;
    const color = drawn.thresholds.length
      ? thresholdColor(context, drawn, data.value, own)
      : own;
    const decimals = context.decimals[index];
    const units = context.units[index];
    const ghost =
      config?.header.trendOver === "compare"
        ? config.series.find(({ compareOf }) => compareOf === index)
        : undefined;
    const before = ghost ? (this.computed[ghost.index]?.soFar ?? null) : data.first;
    const delta =
      config?.header.showTrend && data.value !== null && before !== null
        ? data.value - before
        : null;
    const flat =
      delta !== null &&
      fmt.number(Math.abs(delta), decimals) === fmt.number(0, decimals);
    const arrow = delta === null || flat ? "" : delta > 0 ? "▲ " : "▼ ";
    const change = fmt.value(Math.abs(delta ?? 0), context.units[index], decimals);
    const asShare =
      ghost && before !== null && before > 0 && !NOT_AS_SHARES.has(units ?? "");
    const than =
      ghost &&
      (ghost.name === undefined
        ? fmt.ago(ghost.compare?.duration ?? NO_TIME)
        : context.names[ghost.index]);
    const trend =
      delta === null
        ? nothing
        : html`<span class="trend" title=${than ? `${change} · ${than}` : nothing}
            >${arrow}${asShare ? fmt.percent(Math.abs(delta / before)) : change}${
              than ? ` · ${than}` : ""
            }</span
          >`;
    const end = Math.min(context.now, context.span.end);
    const stats = series.show.header_stats.flatMap((stat) => {
      const found = statOf(data, stat, end, sampled(series));
      return found === null
        ? []
        : [
            html`<div>
              <span>${statLabel(context, stat)}</span>
              ${formatSeriesValue(context, index, found)}
            </div>`,
          ];
    });
    const summary = stats.length ? html`<div class="stats">${stats}</div>` : nothing;
    const stacked = config?.header.mode === "stacked";
    const value = html`<div class="value">
      ${data.value === null ? "—" : fmt.number(data.value, decimals)}
      <span class="unit">${context.units[index] ?? ""}</span>
      ${stacked ? trend : nothing}
    </div>`;
    const name = html`<div class="name">
      <span class="dot"></span><span class="label">${context.names[index]}</span>
    </div>`;
    const press = this.pressable(
      this.target(`state-${series.id}`, series.entity, series.actions, index),
    );
    return html`<div
      class="state ${this.selected[context.names[index] ?? ""] === false ? "off" : ""}"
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
      ${stacked ? [value, name, summary] : [name, value, trend, summary]}
    </div>`;
  }

  private localize(): Localize {
    return localizer(this.hass?.locale?.language ?? this.hass?.language);
  }

  private isEmpty(): boolean {
    if (this.config?.energyDashboard) return !this.energyFlow?.links.length;
    const chartType = this.config?.chartType ?? "line";
    const computed = this.computed.filter(
      (_, index) => !this.config?.series[index]?.role,
    );
    if (chartType === "sankey" && this.config)
      return flows({ config: this.config, data: this.computed }).length === 0;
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
      ...limitEntities(config),
    ];
  }

  private window(now: number): Span {
    const config = this.config;
    if (config?.energy && this.energyPeriod) return this.energyPeriod;
    if (this.held) return this.held;
    return computeSpan(
      now,
      config?.graphSpan ?? NO_TIME,
      config?.span ?? { offset: NO_TIME },
      firstWeekday(this.hass),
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
    const complete = this.error === undefined && this.notLoaded.size === 0;
    if (this.held && isPast(config, span, now) && complete) return;
    const anchored = config.span.start !== undefined || config.span.end !== undefined;
    if (
      now - this.fetchedAt >= config.updateIntervalMs ||
      !complete ||
      (anchored && !this.turning && span.start !== this.fetched?.start)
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
    this.loading =
      (config.energyDashboard ? !this.energyFlow : previous.length === 0) &&
      !(this.turning && this.painted);
    this.fetchedAt = now;
    if (config.series.some((series) => series.generator)) this.generatorRun = now;
    try {
      const unknown = await this.learn(hass, config);
      const failures: Failures = new Map();
      const loads = config.series.map(
        async (series, index): Promise<Source | undefined> => {
          const source = previous[index];
          const absent = unknown.get(series.entity);
          if (absent && series.statistics) throw absent;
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
                isPast(config, span, now),
              );
        },
      );
      const sources = await Promise.all(
        loads.map((load, index) =>
          load.catch((error: unknown) => {
            failures.set(index, error);
            return undefined;
          }),
        ),
      );
      const asked = config.series.filter(({ formula }) => !formula);
      if (failures.size > 0 && asked.every(({ index }) => failures.has(index))) {
        throw [...failures.values()][0];
      }
      const flow = config.energyDashboard
        ? await loadEnergyFlow(hass, span)
        : undefined;
      if (generation !== this.generation) return;
      this.sources = sources;
      this.notLoaded = failures;
      this.energyFlow = flow;
      this.fetched = span;
      this.loadedAt = now;
      this.error = undefined;
      this.catchUp(span);
    } catch (error) {
      if (generation !== this.generation) return;
      this.fetched ??= span;
      this.error = errorText(error);
    } finally {
      if (generation === this.generation) {
        this.loading = false;
        this.turning = false;
      }
    }
    this.compute();
  }

  private async learn(
    hass: HomeAssistant,
    config: Config,
  ): Promise<Map<string, Error>> {
    const absent = new Map<string, Error>();
    const ids = new Set(
      config.series
        .filter((series) => series.statistics && isStatistic(series.entity))
        .map((series) => series.entity)
        .filter((id) => !this.about.has(id)),
    );
    if (ids.size === 0) return absent;
    const found = await fetchStatisticInfo(hass, [...ids]);
    for (const [id, info] of found) this.about.set(id, info);
    for (const id of ids) {
      if (found.has(id)) continue;
      const text = `Home Assistant has no statistic ${id}; see Developer tools, Statistics`;
      absent.set(id, new Error(text));
    }
    return absent;
  }

  private since(span: Span): number | undefined {
    const fetched = this.fetched;
    if (!fetched || this.error !== undefined) return undefined;
    const overlaps =
      span.start >= fetched.start &&
      span.start <= fetched.end &&
      span.end >= fetched.end;
    return overlaps
      ? Math.min(this.loadedAt, fetched.end) - RELOAD_OVERLAP_MS
      : undefined;
  }

  private catchUp({ start, end }: Span): void {
    const { config, hass } = this;
    if (!config || !hass) return;
    for (const series of config.series) {
      const entity = hass.states[series.entity];
      if (!entity) continue;
      this.seen.set(series.index, entity.last_updated);
      const source = this.sources[series.index];
      if (source?.kind !== "history" || !isZero(series.offset)) continue;
      const at = stateTime(entity);
      if (this.held && at >= end) continue;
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
    const now = Date.now();
    const span = this.window(now);
    const over = this.held !== undefined && isPast(config, span, now);
    for (const series of config.series) {
      const entity = hass.states[series.entity];
      if (!entity) continue;
      const previous = this.seen.get(series.index);
      if (previous === entity.last_updated) continue;
      this.seen.set(series.index, entity.last_updated);
      if (over) continue;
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
          span.start,
        );
      }
    }
    const lines = [
      ...config.markLines.map(({ entity }) => entity),
      ...limitEntities(config),
    ]
      .map((entity) => (entity ? hass.states[entity]?.last_updated : ""))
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
    if (!config || !hass || this.turning) return;
    const now = Date.now();
    this.lastCompute = now;
    const span = this.window(now);
    this.span = span;
    try {
      const failures: Failures = new Map();
      const computed = computeAll(
        config,
        this.sources,
        {
          hass,
          start: span.start,
          end: span.end,
          now,
          chartType: config.chartType,
        },
        (index, error) => failures.set(index, error),
      );
      const loaded = config.series.filter(
        ({ index, formula }) => !formula && this.sources[index],
      );
      if (failures.size > 0 && loaded.every(({ index }) => failures.has(index))) {
        throw [...failures.values()][0];
      }
      this.notComputed = failures;
      this.computed = joinBands(config, computed);
      this.drawn = { from: config, config: withLimits(config, hass) };
      this.computeError = undefined;
    } catch (error) {
      this.computeError = errorText(error);
    }
  }

  private buildChartOption(): void {
    const { config, hass, span } = this;
    if (!config || !hass || !span || this.turning) return;
    const dark =
      hass.themes?.darkMode ??
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = readTheme(this, dark, config.colors);
    const fmt: Formatter = formatter(hass, config.hours12);
    const units = config.series.map((series) => {
      if (series.unit !== undefined) return series.unit;
      if (series.forecast) {
        return forecastUnit(series, hass.states[series.entity]?.attributes);
      }
      if (series.attribute !== undefined) return undefined;
      const unit =
        this.about.get(series.entity)?.unit ??
        hass.states[series.entity]?.attributes.unit_of_measurement;
      return typeof unit === "string" ? unit : undefined;
    });
    this.context = {
      config: this.drawn?.from === config ? this.drawn.config : config,
      data: this.computed,
      energyFlow: this.energyFlow,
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
    this.chart.onSelect((selected) => {
      this.selected = selected;
    });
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
      return this.target(
        `entity-${entity}`,
        entity,
        series?.actions ?? config.actions,
        series?.index,
      );
    }
    const id = params.seriesId?.replace(/-(pulse|base|average|trend|stats)$/, "");
    const series = config.series.find((item) => item.id === id);
    return (
      series && this.target(series.id, series.entity, series.actions, series.index)
    );
  }

  get groupName(): string | undefined {
    return this.config?.group;
  }

  choices(): ReturnType<Chooser["choices"]> {
    const context = this.context;
    if (!context) return [];
    const selected = this.painted
      ? this.selected
      : { ...hiddenNames(context), ...this.wanted };
    return context.config.series
      .filter((series) => series.show.in_chart && !series.role)
      .map(({ index, entity, attribute }) => ({
        pick: { index, entity, attribute },
        shown: selected[context.names[index] ?? ""] !== false,
      }));
  }

  choose(shown: ReadonlyMap<number, boolean>): void {
    const context = this.context;
    if (!context) return;
    const names = Object.fromEntries(
      context.config.series.flatMap(({ index, compareOf }): [string, boolean][] => {
        const on = shown.get(compareOf ?? index);
        const name = context.names[index];
        return on === undefined || name === undefined ? [] : [[name, on]];
      }),
    );
    if (this.painted) this.chart?.select(names);
    else this.wanted = { ...this.wanted, ...names };
  }

  private target(
    key: string,
    entity: string | undefined,
    actions: Actions,
    index?: number,
  ): Target {
    return {
      key,
      actions,
      fire: (kind) => {
        const chosen = actions[kind]?.action;
        if (isSeriesAction(chosen)) {
          const all = chosen === "show-series" ? undefined : [];
          chooseSeries([this], chosen, index === undefined ? all : [{ index }]);
          return;
        }
        const formula = this.config?.series.some(
          (series) => series.formula && series.entity === entity,
        );
        const opened = formula || isStatistic(entity) ? undefined : entity;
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
