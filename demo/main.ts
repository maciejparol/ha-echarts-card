import "../src/index";
import type { EChartsCard } from "../src/card";
import { escapeHtml as escape } from "../src/format";
import type { HomeAssistant } from "../src/ha";
import { LANGUAGES } from "../src/localize";
import { EXAMPLES } from "./gallery";
import { mockHass, tick } from "./mock";
import { toYaml } from "./yaml";

declare global {
  interface Window {
    demoReady?: boolean;
    demoExamples?: { id: string; wide: boolean }[];
  }
}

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
      :host ::slotted(.card-header) {
        color: var(--ha-card-header-color, var(--primary-text-color));
        display: block;
        font-size: var(--ha-card-header-font-size, 24px);
        font-weight: 400;
        letter-spacing: -0.012em;
        line-height: 1.2;
        margin: 0;
        padding: 20px 16px 24px;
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
  languageSelect.replaceChildren(
    ...LANGUAGES.map((code) => {
      const name = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
      return new Option(name.charAt(0).toLocaleUpperCase(code) + name.slice(1), code);
    }),
  );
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

const toast = document.getElementById("toast");
let toastTimer: number | undefined;
const say = (text: string) => {
  if (!toast) return;
  toast.textContent = text;
  toast.classList.add("shown");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.classList.remove("shown");
  }, 2400);
};
const GESTURES: Record<string, string> = {
  tap: "Tap",
  hold: "Hold",
  double_tap: "Double tap",
};
document.addEventListener("hass-more-info", (event) => {
  const { entityId } = (event as CustomEvent<{ entityId: string }>).detail;
  say(`More info: ${entityId}`);
});
document.addEventListener("hass-action", (event) => {
  const { config, action } = (
    event as CustomEvent<{ config: Record<string, unknown>; action: string }>
  ).detail;
  const chosen = config[`${action}_action`] as Record<string, unknown> | undefined;
  const target = [chosen?.navigation_path, chosen?.url_path, chosen?.perform_action]
    .filter((part) => typeof part === "string")
    .join(" ");
  const kind = typeof chosen?.action === "string" ? chosen.action : "none";
  const what =
    kind === "more-info" ? `more info: ${String(config.entity)}` : `${kind} ${target}`;
  say(`${GESTURES[action] ?? action} → ${what.trim()}`);
});

if (live) {
  setInterval(() => {
    update(tick(hass));
  }, 4000);
}

window.demoExamples = EXAMPLES.map((example) => ({
  id: example.id,
  wide: example.wide ?? false,
}));

setTimeout(() => {
  window.demoReady = true;
}, 2500);
