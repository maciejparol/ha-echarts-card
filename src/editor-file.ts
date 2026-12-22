import { localizer } from "./localize";

export const EDITOR_TYPE = "echarts-card-editor";

const HERE = import.meta.url;

type Load = (url: string) => Promise<unknown>;

interface Checker {
  problemsOf(config: Record<string, unknown>): string[];
}

const load: Load = (url) => import(url);

const missingEditor = (): HTMLElement => {
  const t = localizer(document.documentElement.lang || navigator.language);
  const note = document.createElement("p");
  note.textContent = t("editor_missing");
  return Object.assign(note, { setConfig: () => undefined });
};

const define = async (from: Load): Promise<void> => {
  if (customElements.get(EDITOR_TYPE)) return;
  await from(new URL(`./${EDITOR_TYPE}.js?v=${__VERSION__}`, HERE).href);
};

export const configProblems = async (
  config: Record<string, unknown>,
  from = load,
): Promise<string[]> => {
  try {
    await define(from);
  } catch {
    return [];
  }
  const editor = customElements.get(EDITOR_TYPE) as Partial<Checker> | undefined;
  return editor?.problemsOf?.(config) ?? [];
};

export const createEditor = async (from = load): Promise<HTMLElement> => {
  if (!customElements.get(EDITOR_TYPE)) {
    try {
      await define(from);
    } catch (error) {
      console.error(error);
      return missingEditor();
    }
  }
  return document.createElement(EDITOR_TYPE);
};
