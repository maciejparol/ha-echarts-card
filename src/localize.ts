// The card's own texts; the rest comes from Home Assistant and Intl.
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

export const localizer = (language: string | undefined): Localize => {
  const texts = TEXTS[(language ?? "en").split("-")[0]?.toLowerCase() ?? "en"] ?? en;
  return (key) => texts[key];
};
