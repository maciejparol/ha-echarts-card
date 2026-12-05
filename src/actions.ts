import { moreInfo } from "./ha";

export type ActionKind = "tap" | "hold" | "double_tap";

export interface ActionConfig {
  action: string;
  [key: string]: unknown;
}

export type Actions = Partial<Record<ActionKind, ActionConfig>>;

export interface ActionsConfig {
  tap_action?: ActionConfig;
  hold_action?: ActionConfig;
  double_tap_action?: ActionConfig;
}

export const HOLD_MS = 500;
export const DOUBLE_TAP_MS = 250;
const MOVE_PX = 8;

const KINDS: readonly ActionKind[] = ["tap", "hold", "double_tap"];

export const parseActions = (raw: ActionsConfig, what: string): Actions => {
  const actions: Actions = {};
  for (const kind of KINDS) {
    const value: unknown = raw[`${kind}_action`];
    if (value === undefined) continue;
    if (
      !value ||
      typeof value !== "object" ||
      typeof (value as { action?: unknown }).action !== "string"
    ) {
      throw new Error(`${kind}_action of ${what} needs an action, such as more-info`);
    }
    actions[kind] = value as ActionConfig;
  }
  return actions;
};

export const runAction = (
  element: HTMLElement,
  entity: string | undefined,
  actions: Actions,
  kind: ActionKind,
): void => {
  const chosen = actions[kind];
  if (!chosen) {
    if (kind === "tap" && entity) moreInfo(element, entity);
    return;
  }
  element.dispatchEvent(
    new CustomEvent("hass-action", {
      bubbles: true,
      composed: true,
      detail: {
        config: {
          entity,
          tap_action: actions.tap ?? { action: "more-info" },
          hold_action: actions.hold,
          double_tap_action: actions.double_tap,
        },
        action: kind,
      },
    }),
  );
};

export class Gesture {
  private pressed: string | undefined;
  private held = false;
  private at: [number, number] = [0, 0];
  private holdTimer: number | undefined;
  private tapTimer: number | undefined;
  private tapped: string | undefined;

  down(
    key: string,
    actions: Actions,
    fire: (kind: ActionKind) => void,
    at: [number, number] = [0, 0],
  ): void {
    this.cancel();
    this.pressed = key;
    this.held = false;
    this.at = at;
    if (!actions.hold) return;
    this.holdTimer = window.setTimeout(() => {
      this.holdTimer = undefined;
      this.held = true;
      fire("hold");
    }, HOLD_MS);
  }

  move(at: [number, number]): void {
    if (this.holdTimer === undefined) return;
    if (Math.hypot(at[0] - this.at[0], at[1] - this.at[1]) > MOVE_PX) this.cancel();
  }

  up(key: string, actions: Actions, fire: (kind: ActionKind) => void): void {
    window.clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
    const held = this.held;
    const pressed = this.pressed;
    this.pressed = undefined;
    this.held = false;
    if (held || (pressed !== undefined && pressed !== key)) return;
    if (!actions.double_tap) {
      fire("tap");
      return;
    }
    if (this.tapTimer !== undefined && this.tapped === key) {
      window.clearTimeout(this.tapTimer);
      this.tapTimer = undefined;
      fire("double_tap");
      return;
    }
    window.clearTimeout(this.tapTimer);
    this.tapped = key;
    this.tapTimer = window.setTimeout(() => {
      this.tapTimer = undefined;
      fire("tap");
    }, DOUBLE_TAP_MS);
  }

  cancel(): void {
    window.clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
    this.pressed = undefined;
  }

  dispose(): void {
    this.cancel();
    window.clearTimeout(this.tapTimer);
    this.tapTimer = undefined;
  }
}
