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
  .header {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px 16px 0;
  }
  .title {
    color: var(--primary-text-color);
    font-size: var(--ha-font-size-l, 16px);
    font-weight: var(--ha-font-weight-medium, 500);
    letter-spacing: 0.1px;
    line-height: 1.3;
  }
  .title.action {
    cursor: pointer;
    border-radius: 6px;
    outline: none;
  }
  .title.action:focus-visible {
    box-shadow: 0 0 0 2px var(--primary-color);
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
    font-size: 28px;
    font-weight: 650;
    letter-spacing: -0.5px;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .unit {
    color: var(--secondary-text-color);
    font-size: 14px;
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
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0;
  }
  .name {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--secondary-text-color);
    font-size: 12px;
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
  .chart-wrap {
    position: relative;
    flex: 1 1 auto;
    min-height: var(--chart-height, 220px);
  }
  .chart {
    position: absolute;
    inset: 6px 8px 8px;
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
  @media (prefers-reduced-motion: reduce) {
    .skeleton path {
      animation: none;
      stroke-dasharray: none;
      opacity: 0.3;
    }
    .state {
      transition: none;
    }
  }
`;
