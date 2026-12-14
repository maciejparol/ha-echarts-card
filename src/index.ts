import { CARD_TYPE, EChartsCard } from "./card";
import { EChartsCardEditor, EDITOR_TYPE } from "./editor-element";
import { localizer } from "./localize";

const DOCUMENTATION = "https://github.com/maciejparol/ha-echarts-card";

interface Registry {
  type: string;
  [key: string]: unknown;
}

declare global {
  interface Window {
    customCards?: Registry[];
  }
  interface HTMLElementTagNameMap {
    "echarts-card": EChartsCard;
    "echarts-card-editor": EChartsCardEditor;
  }
}

if (!customElements.get(CARD_TYPE)) customElements.define(CARD_TYPE, EChartsCard);
if (!customElements.get(EDITOR_TYPE)) {
  customElements.define(EDITOR_TYPE, EChartsCardEditor);
}

const t = localizer(document.documentElement.lang || navigator.language);

window.customCards ??= [];
if (!window.customCards.some((card) => card.type === CARD_TYPE)) {
  window.customCards.push({
    type: CARD_TYPE,
    name: "ECharts Card",
    description: t("description"),
    preview: true,
    documentationURL: DOCUMENTATION,
  });
}

console.info(
  `%c ECHARTS-CARD %c ${__VERSION__} `,
  "color:#fff;background:linear-gradient(90deg,#3B82F6,#8B5CF6);font-weight:700;border-radius:4px 0 0 4px;padding:2px 4px",
  "color:#8B5CF6;background:#EEF2FF;font-weight:700;border-radius:0 4px 4px 0;padding:2px 4px",
);
