import { bg } from "./locales/bg";
import { bs } from "./locales/bs";
import { ca } from "./locales/ca";
import { cs } from "./locales/cs";
import { da } from "./locales/da";
import { de } from "./locales/de";
import { el } from "./locales/el";
import { en, type Key } from "./locales/en";
import { es } from "./locales/es";
import { et } from "./locales/et";
import { fi } from "./locales/fi";
import { fr } from "./locales/fr";
import { ga } from "./locales/ga";
import { hr } from "./locales/hr";
import { hu } from "./locales/hu";
import { hy } from "./locales/hy";
import { is } from "./locales/is";
import { it } from "./locales/it";
import { ka } from "./locales/ka";
import { lb } from "./locales/lb";
import { lt } from "./locales/lt";
import { lv } from "./locales/lv";
import { mk } from "./locales/mk";
import { nb } from "./locales/nb";
import { nl } from "./locales/nl";
import { nn } from "./locales/nn";
import { pl } from "./locales/pl";
import { pt } from "./locales/pt";
import { ro } from "./locales/ro";
import { ru } from "./locales/ru";
import { sk } from "./locales/sk";
import { sl } from "./locales/sl";
import { sq } from "./locales/sq";
import { sr } from "./locales/sr";
import { srLatn } from "./locales/sr-Latn";
import { sv } from "./locales/sv";
import { tr } from "./locales/tr";
import { uk } from "./locales/uk";

export type { Key };

const TEXTS: Readonly<Record<string, Record<Key, string>>> = {
  en,
  bg,
  bs,
  ca,
  cs,
  da,
  de,
  el,
  es,
  et,
  fi,
  fr,
  ga,
  hr,
  hu,
  hy,
  is,
  it,
  ka,
  lb,
  lt,
  lv,
  mk,
  nb,
  nl,
  nn,
  pl,
  pt,
  ro,
  ru,
  sk,
  sl,
  sq,
  sr,
  "sr-Latn": srLatn,
  sv,
  tr,
  uk,
};

const ALIASES: Readonly<Record<string, string>> = { gsw: "de" };

const BY_TAG = new Map(
  Object.entries(TEXTS).map(([code, texts]) => [code.toLowerCase(), texts]),
);

export const LANGUAGES = Object.keys(TEXTS);

export type Localize = (key: Key) => string;

const textsFor = (language: string | undefined): Record<Key, string> => {
  const parts = (language ?? "").toLowerCase().split("-");
  for (let size = parts.length; size > 0; size--) {
    const tag = parts.slice(0, size).join("-");
    const texts = BY_TAG.get(ALIASES[tag] ?? tag);
    if (texts) return texts;
  }
  return en;
};

export const localizer = (language: string | undefined): Localize => {
  const texts = textsFor(language);
  return (key) => texts[key];
};
