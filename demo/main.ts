// The live demo: every example card, on a mocked Home Assistant that keeps changing.
import "../src/index";
import type { EChartsCard } from "../src/card";
import { escapeHtml as escape } from "../src/format";
import type { HomeAssistant } from "../src/ha";
import { EXAMPLES } from "./gallery";
import { mockHass, tick } from "./mock";
import { toYaml } from "./yaml";

declare global {
  interface Window {
    demoReady?: boolean;
    demoExamples?: { id: string; wide: boolean }[];
  }
}

/** Home Assistant's card container, which the demo has to provide itself. */
class HaCard extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host {
        display: block;
        background: var(--ha-card-background, var(--card-background-color));
        border-radius: var(--ha-card-border-radius, 12px);
        border: 1px solid var(--divider-color);
        box-shadow: var(--ha-card-box-shadow, none);
        color: var(--primary-text-color);
        transition: background-color 0.3s, border-color 0.3s;
      }
    </style><slot></slot>`;
  }
}
if (!customElements.get("ha-card")) customElements.define("ha-card", HaCard);

const params = new URLSearchParams(location.search);
const only = params.get("only");
const live = params.get("static") === null;
let dark =
  (params.get("theme") ??
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
let language = params.get("lang") ?? "en";
let hass: HomeAssistant = mockHass(dark, language);

const gallery = document.getElementById("gallery");
const cards: EChartsCard[] = [];
if (only) document.body.classList.add("only");

for (const example of EXAMPLES) {
  if (only && example.id !== only) continue;
  const tile = document.createElement("section");
  tile.className = example.wide ? "tile wide" : "tile";
  tile.dataset.id = example.id;
  tile.innerHTML = `<div class="meta"><h2>${escape(example.title)}</h2><p>${escape(
    example.description,
  )}</p></div><details><summary>YAML</summary><pre><code>${escape(
    toYaml({ type: "custom:echarts-card", ...example.config }),
  )}</code></pre></details>`;
  const card = document.createElement("echarts-card");
  card.setConfig({ type: "custom:echarts-card", ...example.config });
  card.hass = hass;
  tile.querySelector(".meta")?.after(card);
  gallery?.append(tile);
  cards.push(card);
}

const update = (next: HomeAssistant) => {
  hass = next;
  for (const card of cards) card.hass = hass;
};

const themeButton = document.getElementById("theme");
const applyTheme = () => {
  document.documentElement.classList.toggle("dark", dark);
  if (themeButton) themeButton.textContent = dark ? "☀️ Light" : "🌙 Dark";
};
applyTheme();
themeButton?.addEventListener("click", () => {
  dark = !dark;
  applyTheme();
  update({ ...hass, themes: { darkMode: dark, theme: "default" } });
});

const languageSelect = document.getElementById("language");
if (languageSelect instanceof HTMLSelectElement) {
  languageSelect.value = language;
  languageSelect.addEventListener("change", () => {
    language = languageSelect.value;
    document.documentElement.lang = language;
    update({
      ...hass,
      language,
      locale: { ...(hass.locale ?? { language }), language },
    });
  });
}

if (live) {
  setInterval(() => {
    update(tick(hass));
  }, 4000);
}

window.demoExamples = EXAMPLES.map((example) => ({
  id: example.id,
  wide: example.wide ?? false,
}));

// Lets the screenshot script know when the cards have loaded and animated.
setTimeout(() => {
  window.demoReady = true;
}, 2500);
