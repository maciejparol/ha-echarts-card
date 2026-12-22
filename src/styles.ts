import { css } from "lit";

export const cardStyles = css`
  :host {
    display: block;
    height: 100%;
  }
  ha-card {
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    position: relative;
  }
  ha-card.bare {
    background: none;
    border: none;
    box-shadow: none;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
  .header {
    --title-size: var(--ha-font-size-l, 16px);
    --value-size: 28px;
    --line-size: 16px;
    --unit-size: 14px;
    --name-size: 12px;
    --trend-size: 11px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px 16px 0;
  }
  .header.small {
    --title-size: var(--ha-font-size-m, 14px);
    --value-size: 22px;
    --line-size: 14px;
    --unit-size: 12px;
    --name-size: 11px;
    --trend-size: 10px;
    gap: 6px;
  }
  .header.large {
    --title-size: var(--ha-font-size-xl, 20px);
    --value-size: 36px;
    --line-size: 20px;
    --unit-size: 17px;
    --name-size: 14px;
    --trend-size: 13px;
  }
  .header.below {
    margin-top: calc(var(--ha-space-2, 8px) * -1);
    padding-top: 0;
  }
  .title {
    color: var(--primary-text-color);
    font-size: var(--title-size);
    font-weight: var(--ha-font-weight-medium, 500);
    letter-spacing: 0.1px;
    line-height: 1.3;
  }
  .title.action,
  .card-header.action {
    cursor: pointer;
    border-radius: 6px;
    outline: none;
  }
  .title.action:focus-visible {
    box-shadow: 0 0 0 2px var(--primary-color);
  }
  .card-header.action:focus-visible {
    box-shadow: inset 0 0 0 2px var(--primary-color);
  }
  .heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
  }
  .range {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 12px;
    padding: 10px 16px 2px;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0;
    line-height: 1.3;
  }
  .range.bottom {
    padding: 0 16px 12px;
  }
  .range.center {
    justify-content: center;
  }
  .range.end > .presets:only-child {
    margin-left: auto;
  }
  .heading > .range {
    margin-left: auto;
    padding: 0;
  }
  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    padding: 2px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--secondary-text-color) 10%, transparent);
  }
  .range button,
  .range select {
    min-height: 28px;
    margin: 0;
    border: 0;
    border-radius: 14px;
    background: none;
    color: var(--secondary-text-color);
    font: inherit;
    letter-spacing: inherit;
    cursor: pointer;
  }
  .range select {
    padding: 0 8px;
    background: color-mix(in srgb, var(--secondary-text-color) 10%, transparent);
    color: var(--primary-text-color);
  }
  .range option {
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
  }
  .range button:hover:enabled {
    color: var(--primary-text-color);
  }
  .range button:focus-visible,
  .range select:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 1px;
  }
  .preset {
    --mdc-icon-size: 18px;
    padding: 0 12px;
    white-space: nowrap;
  }
  .range .preset[aria-pressed="true"] {
    background: color-mix(in srgb, var(--primary-color) 20%, transparent);
    color: var(--primary-text-color);
  }
  .arrows {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: -6px;
  }
  .range.start .arrows {
    margin: 0 -6px 0 0;
  }
  .arrow {
    display: grid;
    flex: none;
    place-items: center;
    width: 28px;
    padding: 0;
  }
  .range .arrow:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .arrow svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .range .period {
    min-width: 96px;
    padding: 0 6px;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
  .range .period:disabled {
    cursor: default;
  }
  .states {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 24px;
  }
  .state {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    cursor: pointer;
    border-radius: 10px;
    outline: none;
    transition: transform 160ms ease;
  }
  .state:hover {
    transform: translateY(-1px);
  }
  .state:focus-visible {
    box-shadow: 0 0 0 2px var(--primary-color);
  }
  .value {
    display: flex;
    align-items: baseline;
    gap: 4px;
    color: var(--state-color, var(--primary-text-color));
    font-size: var(--value-size);
    font-weight: 650;
    letter-spacing: -0.5px;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .unit {
    color: var(--secondary-text-color);
    font-size: var(--unit-size);
    font-weight: 500;
    letter-spacing: 0;
  }
  .trend {
    align-self: center;
    margin-left: 6px;
    padding: 2px 7px;
    border-radius: 999px;
    color: var(--secondary-text-color);
    background: color-mix(in srgb, var(--secondary-text-color) 13%, transparent);
    font-size: var(--trend-size);
    font-weight: 600;
    letter-spacing: 0;
    white-space: nowrap;
  }
  .name {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--secondary-text-color);
    font-size: var(--name-size);
    white-space: nowrap;
  }
  .label {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--dot);
    box-shadow: 0 0 8px var(--dot);
  }
  .compact,
  .table {
    --value-size: var(--line-size);
    --unit-size: var(--name-size);
  }
  .states.compact {
    gap: 4px 20px;
  }
  .compact > .state {
    flex-direction: row;
    align-items: baseline;
    max-width: 100%;
  }
  .states.table {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 4px 0;
  }
  .heading > .table {
    flex: 1 1 auto;
  }
  .table > .state {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: minmax(0, 1fr) auto auto;
    grid-template-columns: subgrid;
    align-items: baseline;
    gap: 0;
  }
  .compact .name,
  .table .name {
    align-items: baseline;
    min-width: 0;
  }
  .compact .value,
  .table .value {
    letter-spacing: 0;
  }
  .compact .value {
    margin-left: 4px;
  }
  .table .value,
  .table .trend {
    justify-self: end;
    margin-left: 12px;
  }
  .state.off {
    opacity: 0.4;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
    color: var(--primary-text-color);
    font-size: var(--name-size);
    font-variant-numeric: tabular-nums;
  }
  .stats span {
    color: var(--secondary-text-color);
  }
  .compact .stats {
    margin-left: 8px;
  }
  .table .stats {
    grid-column: 1 / -1;
    padding-left: 14px;
  }
  .pick {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: end;
    gap: 6px 10px;
    width: 100%;
  }
  .range.start .pick {
    justify-content: start;
  }
  .range.center .pick {
    justify-content: center;
  }
  .pick label {
    display: grid;
    gap: 2px;
    color: var(--secondary-text-color);
  }
  .pick input {
    box-sizing: border-box;
    min-height: 28px;
    padding: 0 8px;
    border: 0;
    border-radius: 14px;
    background: color-mix(in srgb, var(--secondary-text-color) 10%, transparent);
    color: var(--primary-text-color);
    color-scheme: inherit;
    font: inherit;
  }
  .pick input:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 1px;
  }
  .range .pick button {
    padding: 0 14px;
    background: color-mix(in srgb, var(--primary-color) 20%, transparent);
    color: var(--primary-text-color);
  }
  ha-card.bar {
    justify-content: center;
    height: auto;
    min-height: 100%;
  }
  .bar > .range {
    padding-bottom: 10px;
  }
  .bar > .header {
    padding-bottom: 10px;
  }
  .chart-wrap {
    position: relative;
    flex: 1 1 auto;
    min-height: var(--chart-height, 220px);
  }
  .chart {
    position: absolute;
    inset: 6px 8px 8px;
    transition: opacity 200ms ease;
  }
  .chart.turning {
    opacity: 0.4;
    transition-delay: 150ms;
  }
  .curtain {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .live {
    position: absolute;
    inset: 0;
    overflow: hidden;
    contain: strict;
    pointer-events: none;
  }
  .live > * {
    position: absolute;
    top: 0;
    left: 0;
  }
  .spot {
    box-sizing: border-box;
    width: var(--size);
    height: var(--size);
    margin: calc(var(--size) / -2);
    border: 2px solid var(--border);
    border-radius: 50%;
    background: var(--color);
  }
  .beat {
    transition: transform var(--glide, 0ms) cubic-bezier(0.65, 0, 0.35, 1);
    animation: enter 0.3s var(--enter, 0ms) backwards;
  }
  .beat i {
    position: absolute;
    top: -15px;
    left: -15px;
    box-sizing: border-box;
    width: 30px;
    height: 30px;
    border: 1.5px solid var(--color);
    border-radius: 50%;
    opacity: 0;
    animation: beat 4s steps(30) infinite;
  }
  .beat i + i {
    animation-delay: 0.5s;
  }
  @keyframes enter {
    from {
      opacity: 0;
    }
  }
  @keyframes beat {
    0% {
      opacity: 1;
      transform: scale(0.28);
    }
    45%,
    100% {
      opacity: 0;
      transform: scale(1);
    }
  }
  .overlay {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 16px;
    color: var(--secondary-text-color);
    font-size: 13px;
    text-align: center;
    pointer-events: none;
  }
  .error {
    color: var(--error-color, #db4437);
    white-space: pre-wrap;
    pointer-events: auto;
    background: color-mix(in srgb, var(--card-background-color, #fff) 85%, transparent);
  }
  .notes {
    list-style: none;
    margin: 0;
    padding: 4px 16px 12px;
    color: var(--error-color, #db4437);
    font-size: 12px;
    line-height: 1.4;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .overlay .notes {
    padding: 0;
    font-size: 13px;
  }
  .skeleton {
    width: 100%;
    height: 70%;
    opacity: 0.6;
  }
  .skeleton path {
    fill: none;
    stroke: var(--primary-color);
    stroke-width: 3;
    stroke-linecap: round;
    stroke-dasharray: 60 600;
    animation: trace 1.6s ease-in-out infinite;
    filter: drop-shadow(
      0 4px 6px color-mix(in srgb, var(--primary-color) 50%, transparent)
    );
  }
  @keyframes trace {
    from {
      stroke-dashoffset: 660;
    }
    to {
      stroke-dashoffset: 0;
    }
  }
  .data {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    flex-direction: column;
    background: var(--ha-card-background, var(--card-background-color, #fff));
    color: var(--primary-text-color);
  }
  .data-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
  }
  .data-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--secondary-text-color);
    font-size: 12px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .data-button {
    padding: 3px 10px;
    border: 1px solid var(--divider-color, #ddd);
    border-radius: 999px;
    background: none;
    color: var(--primary-text-color);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }
  .data-button:hover {
    border-color: var(--primary-color);
    color: var(--primary-color);
  }
  .data-button:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 1px;
  }
  .data-scroll {
    flex: 1;
    overflow: auto;
    padding: 0 12px 8px;
    outline: none;
  }
  .data-scroll:focus-visible {
    box-shadow: inset 0 0 0 2px var(--primary-color);
  }
  .data table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .data th,
  .data td {
    padding: 5px 8px;
    border-bottom: 1px solid
      color-mix(in srgb, var(--divider-color, #ddd) 70%, transparent);
    text-align: right;
    white-space: nowrap;
  }
  .data th:first-child {
    text-align: left;
  }
  .data thead th {
    position: sticky;
    top: 0;
    background: var(--ha-card-background, var(--card-background-color, #fff));
    color: var(--secondary-text-color);
    font-weight: 600;
  }
  .data tbody th {
    color: var(--secondary-text-color);
    font-weight: 400;
  }
  .data .dot {
    display: inline-block;
    margin-right: 6px;
    vertical-align: middle;
    box-shadow: none;
  }
  .data .data-empty {
    padding: 24px 8px;
    color: var(--secondary-text-color);
    text-align: center;
  }
  .data-note {
    padding: 6px 12px;
    color: var(--secondary-text-color);
    font-size: 11px;
  }
  @media (prefers-reduced-motion: reduce) {
    .skeleton path {
      animation: none;
      stroke-dasharray: none;
      opacity: 0.3;
    }
    .state,
    .chart {
      transition: none;
    }
  }
`;
