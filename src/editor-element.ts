import { LitElement, html, nothing } from "lit";
import { normalizeConfig } from "./config";
import { fetchExternalStatistics, type ExternalStatistic } from "./data/history";
import {
  configForm,
  defaultsOf,
  templateForm,
  templateNames,
  type Defaults,
} from "./editor";
import { fromForm, same, toForm, type Abilities, type Json } from "./form";
import { readPreferences } from "./data/flow";
import type { HomeAssistant } from "./ha";
import { stubConfig } from "./stub";
import {
  choicesFor,
  firstPicks,
  fromTemplate,
  type Choices,
  type Picked,
  type Template,
} from "./templates";
import { editorLocalizer } from "./editor-localize";
import { problemsOf } from "./tools/card-check";

const defaultsFor = (config: Json): Defaults => {
  try {
    return defaultsOf(normalizeConfig(config));
  } catch {
    return defaultsOf(undefined);
  }
};

const abilitiesOf = (version = ""): Abilities => {
  const [year = 0, month = 0] = version.split(".").map(Number);
  const since = (from: number) => !year || year * 12 + month >= from;
  return { lists: since(2025 * 12 + 7), sections: since(2026 * 12 + 6) };
};

const withoutType = (config: Json): Json =>
  Object.fromEntries(Object.entries(config).filter(([key]) => key !== "type"));

type TemplateData = Picked & { template?: Template };

export class EChartsCardEditor extends LitElement {
  static readonly problemsOf = problemsOf;

  static override properties = {
    hass: { attribute: false },
    config: { state: true },
    templates: { state: true },
  };

  declare hass: HomeAssistant | undefined;
  declare config: Json | undefined;
  declare templates: Partial<Record<Template, Choices>> | undefined;

  private abilities: Abilities = {};
  private shown: Json = {};
  private sent: { config: Json; shown: Json } | undefined;
  private statistics: ExternalStatistic[] | undefined;
  private built = "";
  private opened = false;
  private untouched: Json | undefined;
  private picked: TemplateData = {};
  private form: ReturnType<typeof configForm> | undefined;

  setConfig(config: Json): void {
    this.config = config;
    this.abilities = abilitiesOf(this.hass?.config.version);
    this.shown =
      this.sent && same(this.sent.config, config)
        ? this.sent.shown
        : toForm(config, this.abilities);
    this.buildForm(config);
    this.open();
  }

  private open(): void {
    const { hass, config } = this;
    if (this.opened || !hass || !config) return;
    this.opened = true;
    const stub = stubConfig(hass);
    if (!same(withoutType(config), stub)) return;
    this.untouched = stub;
    this.templates = choicesFor(hass, false);
    void this.findEnergyDashboard(hass);
  }

  private async findEnergyDashboard(hass: HomeAssistant): Promise<void> {
    const found = await readPreferences(hass).catch(() => undefined);
    const known = [found?.energy_sources, found?.device_consumption];
    if (known.some((list) => list?.length)) this.templates = choicesFor(hass, true);
  }

  protected override willUpdate(): void {
    this.open();
    if (!this.hass || this.statistics) return;
    this.statistics = [];
    void this.loadStatistics(this.hass);
  }

  private async loadStatistics(hass: HomeAssistant): Promise<void> {
    this.statistics = await fetchExternalStatistics(hass).catch(() => []);
    if (!this.config || this.statistics.length === 0) return;
    this.buildForm(this.config);
    this.requestUpdate();
  }

  private buildForm(config: Json): void {
    const defaults = defaultsFor(config);
    const key = JSON.stringify([defaults, this.statistics ?? [], this.abilities]);
    if (this.form && key === this.built) return;
    this.built = key;
    this.form = configForm(
      editorLocalizer(document.documentElement.lang || navigator.language),
      defaults,
      this.statistics,
      this.abilities.sections,
    );
  }

  private get offered(): Partial<Record<Template, Choices>> | undefined {
    const { config, templates, untouched } = this;
    if (!config || !templates || Object.keys(templates).length === 0) return undefined;
    return same(withoutType(config), untouched) ? templates : undefined;
  }

  private send(config: Json): void {
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private renderTemplates() {
    const { hass, config, offered } = this;
    if (!hass || !config || !offered) return nothing;
    const t = editorLocalizer(document.documentElement.lang || navigator.language);
    const form = templateForm(t, offered, this.picked.template);
    return html`<ha-form
      class="templates"
      style="display: block; margin-bottom: 24px"
      .hass=${hass}
      .data=${this.picked}
      .schema=${form.schema}
      .computeLabel=${form.computeLabel}
      .computeHelper=${form.computeHelper}
      @value-changed=${(event: CustomEvent<{ value: TemplateData }>) => {
        event.stopPropagation();
        const next = event.detail.value;
        const { template } = next;
        if (!template) return;
        this.picked =
          template === this.picked.template
            ? next
            : { template, ...firstPicks(hass, offered[template] ?? {}) };
        const made = fromTemplate(hass, template, this.picked, templateNames(t));
        this.requestUpdate();
        if (!made) return;
        this.untouched = made;
        this.send({ type: config.type, ...made });
      }}
    ></ha-form>`;
  }

  protected override render() {
    const { config, shown, form } = this;
    if (!config || !form) return nothing;
    return html`${this.renderTemplates()}<ha-form
        .hass=${this.hass}
        .data=${shown}
        .schema=${form.schema}
        .computeLabel=${form.computeLabel}
        .computeHelper=${form.computeHelper}
        @value-changed=${(event: CustomEvent<{ value: Json }>) => {
          event.stopPropagation();
          const next = event.detail.value;
          this.sent = { config: fromForm(config, shown, next), shown: next };
          this.send(this.sent.config);
        }}
      ></ha-form>`;
  }
}
