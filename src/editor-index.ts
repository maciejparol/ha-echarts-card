import { EChartsCardEditor } from "./editor-element";
import { EDITOR_TYPE } from "./editor-file";

declare global {
  interface HTMLElementTagNameMap {
    "echarts-card-editor": EChartsCardEditor;
  }
}

if (!customElements.get(EDITOR_TYPE)) {
  customElements.define(EDITOR_TYPE, EChartsCardEditor);
}
