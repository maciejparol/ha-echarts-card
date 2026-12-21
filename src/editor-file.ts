import { localizer } from "./localize";

export const EDITOR_TYPE = "echarts-card-editor";

const HERE = import.meta.url;

type Load = (url: string) => Promise<unknown>;

const load: Load = (url) => import(url);

const missingEditor = (): HTMLElement => {
  const t = localizer(document.documentElement.lang || navigator.language);
  const note = document.createElement("p");
  note.textContent = t("editor_missing");
  return Object.assign(note, { setConfig: () => undefined });
};

export const createEditor = async (from = load): Promise<HTMLElement> => {
  if (!customElements.get(EDITOR_TYPE)) {
    const url = new URL(`./${EDITOR_TYPE}.js?v=${__VERSION__}`, HERE).href;
    try {
      await from(url);
    } catch (error) {
      console.error(error);
      return missingEditor();
    }
  }
  return document.createElement(EDITOR_TYPE);
};
