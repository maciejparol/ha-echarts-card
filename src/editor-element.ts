import { LitElement, html, nothing } from "lit";
import { normalizeConfig } from "./config";
import { fetchExternalStatistics, type ExternalStatistic } from "./data/history";
import { configForm, defaultsOf, type Defaults } from "./editor";
import { fromForm, same, toForm, type Json } from "./form";
import type { HomeAssistant } from "./ha";
import { localizer } from "./localize";

export const EDITOR_TYPE = "echarts-card-editor";

const defaultsFor = (config: Json): Defaults => {
  try {
    return defaultsOf(normalizeConfig(config));
  } catch {
    return defaultsOf(undefined);
  }
};

const LISTS_IN_YAML = /^2025\.[1-6](\.|$)/;

export class EChartsCardEditor extends LitElement {
  static override properties = {
    hass: { attribute: false },
    config: { state: true },
  };

  declare hass: HomeAssistant | undefined;
  declare config: Json | undefined;

  private shown: Json = {};
  private sent: { config: Json; shown: Json } | undefined;
  private statistics: ExternalStatistic[] | undefined;
  private built = "";
  private form: ReturnType<typeof configForm> | undefined;

  setConfig(config: Json): void {
    this.config = config;
    this.shown =
      this.sent && same(this.sent.config, config)
        ? this.sent.shown
        : toForm(config, LISTS_IN_YAML.test(this.hass?.config.version ?? ""));
    this.buildForm(config);
  }

  protected override willUpdate(): void {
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
    const key = JSON.stringify([defaults, this.statistics ?? []]);
    if (this.form && key === this.built) return;
    this.built = key;
    this.form = configForm(
      localizer(document.documentElement.lang || navigator.language),
      defaults,
      this.statistics,
    );
  }

  protected override render() {
    const { config, shown, form } = this;
    if (!config || !form) return nothing;
    return html`<ha-form
      .hass=${this.hass}
      .data=${shown}
      .schema=${form.schema}
      .computeLabel=${form.computeLabel}
      .computeHelper=${form.computeHelper}
      @value-changed=${(event: CustomEvent<{ value: Json }>) => {
        event.stopPropagation();
        const next = event.detail.value;
        this.sent = { config: fromForm(config, shown, next), shown: next };
        this.dispatchEvent(
          new CustomEvent("config-changed", {
            detail: { config: this.sent.config },
            bubbles: true,
            composed: true,
          }),
        );
      }}
    ></ha-form>`;
  }
}
