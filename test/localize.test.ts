import { describe, expect, it } from "vitest";
import { LANGUAGES, localizer } from "../src/localize";
import { editorLocalizer } from "../src/editor-localize";
import { en as editorTexts } from "../src/locales/editor/en";
import { en as cardTexts } from "../src/locales/en";

const en: Record<string, string> = { ...cardTexts, ...editorTexts };
const KEYS = Object.keys(en);
const YAML = /~?\|?[-+]?\d+[a-z]*\|?/g;

describe("the card's texts", () => {
  it("are in seven languages", () => {
    expect(LANGUAGES).toEqual(["en", "pl", "de", "es", "fr", "it", "nl"]);
  });

  for (const language of LANGUAGES) {
    const card = localizer(language) as (key: string) => string | undefined;
    const editor = editorLocalizer(language) as (key: string) => string | undefined;
    const t = (key: string) => card(key) ?? editor(key) ?? "";

    it(`are all written in ${language}`, () => {
      for (const key of KEYS) {
        expect(t(key), key).not.toBe("");
        expect(t(key), key).toBe(t(key).trim());
      }
    });

    it(`keep the YAML of their examples in ${language}`, () => {
      for (const key of KEYS) {
        for (const example of en[key]?.match(YAML) ?? []) {
          expect(t(key), key).toContain(example);
        }
      }
    });

    if (language !== "en") {
      it(`are translated into ${language}`, () => {
        const same = KEYS.filter(
          (key) => !key.startsWith("choice.") && t(key) === en[key],
        );
        expect(same.length, same.join(", ")).toBeLessThan(12);
      });
    }
  }

  it("follow the language of the profile, with or without a region", () => {
    expect(localizer("de-CH")("loading")).toBe("Wird geladen…");
    expect(localizer("FR")("loading")).toBe("Chargement…");
    expect(localizer("nl-BE")("now")).toBe("nu");
    expect(localizer("es-419")("no_data")).toBe("No hay datos en este periodo");
    expect(localizer("it")("total")).toBe("Totale");
  });

  it("fall back to English", () => {
    expect(localizer("pt-BR")("loading")).toBe("Loading…");
    expect(localizer(undefined)("loading")).toBe("Loading…");
    expect(localizer("")("loading")).toBe("Loading…");
  });
});
