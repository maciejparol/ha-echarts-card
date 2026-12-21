import { de } from "./locales/editor/de";
import { en, type EditorKey } from "./locales/editor/en";
import { es } from "./locales/editor/es";
import { fr } from "./locales/editor/fr";
import { it } from "./locales/editor/it";
import { nl } from "./locales/editor/nl";
import { pl } from "./locales/editor/pl";
import { textsFor } from "./localize";

export type { EditorKey };

const TEXTS: Readonly<Record<string, Record<EditorKey, string>>> = {
  en,
  pl,
  de,
  es,
  fr,
  it,
  nl,
};

export type EditorLocalize = (key: EditorKey) => string;

export const editorLocalizer = (language: string | undefined): EditorLocalize => {
  const texts = textsFor(TEXTS, language, en);
  return (key) => texts[key];
};
