import { describe, expect, it } from "vitest";
import { normalizeConfig } from "../src/config";
import { suggestionsFor } from "../src/suggest";
import { checkCard } from "../src/tools/check";
import { entity, fakeHass } from "./fixtures";

const suggest = (id: string, state: string, attributes: Record<string, unknown> = {}) =>
  suggestionsFor(fakeHass([entity(id, state, attributes)]), id);

describe("suggestions of the card picker", () => {
  it.each([
    ["sensor.temperature", "21", { state_class: "measurement" }],
    ["sensor.energy", "5", { state_class: "total_increasing" }],
    ["sensor.washer", "running", { device_class: "enum" }],
    ["input_number.target", "5", {}],
    ["binary_sensor.door", "on", {}],
    ["climate.home", "heat", { hvac_action: "idle" }],
    ["weather.home", "sunny", {}],
  ])("are valid cards for %s", (id, state, attributes) => {
    const found = [suggest(id, state, attributes)].flat();
    expect(found.length).toBeGreaterThan(0);
    for (const item of found) {
      expect(item && checkCard(item.config)).toEqual([]);
      expect(() => normalizeConfig(item?.config)).not.toThrow();
    }
  });

  it("suit the entity", () => {
    expect(suggest("sensor.energy", "5", { state_class: "total" })).toMatchObject([
      { label: "Last 7 days", config: { series: [{ type: "column" }] } },
      { label: "Last 30 days" },
    ]);
    expect(suggest("sensor.temperature", "21")).toMatchObject([
      { label: "Last 24 hours", config: { series: [{ type: "area" }] } },
      { label: "Last 7 days" },
    ]);
    expect(suggest("lock.door", "locked")).toMatchObject({
      config: { chart_type: "timeline" },
    });
    expect(suggest("climate.home", "heat", { hvac_action: "idle" })).toMatchObject({
      config: { series: [{ attribute: "hvac_action" }] },
    });
  });

  it("leave out what a chart says nothing about", () => {
    expect(suggest("button.restart", "unknown")).toBeNull();
    expect(
      suggest("sensor.boot", "2026-12-05T10:00:00", { device_class: "timestamp" }),
    ).toBeNull();
    expect(suggestionsFor(fakeHass(), "sensor.gone")).toBeNull();
  });
});
