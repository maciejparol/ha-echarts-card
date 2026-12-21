import { de } from "./locales/de";
import { en, type Key } from "./locales/en";
import { es } from "./locales/es";
import { fr } from "./locales/fr";
import { it } from "./locales/it";
import { nl } from "./locales/nl";
import { pl } from "./locales/pl";

export type { Key };

const TEXTS: Readonly<Record<string, Record<Key, string>>> = {
  en,
  pl,
  de,
  es,
  fr,
  it,
  nl,
};

export const LANGUAGES = Object.keys(TEXTS);

export type Localize = (key: Key) => string;

export const textsFor = <T>(
  all: Readonly<Record<string, T>>,
  language: string | undefined,
  fallback: T,
): T => all[(language ?? "en").split("-")[0]?.toLowerCase() ?? "en"] ?? fallback;

export const localizer = (language: string | undefined): Localize => {
  const texts = textsFor(TEXTS, language, en);
  return (key) => texts[key];
};
