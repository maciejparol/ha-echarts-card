import { describe, expect, it, vi } from "vitest";
import { entityName } from "../src/ha";
import { entity, fakeHass } from "./fixtures";

const lamp = entity("light.lamp", "on", { friendly_name: "Lamp" });
const area = [{ type: "area" }];

describe("entityName", () => {
  it("takes a text as it is, and the friendly name without one", () => {
    const hass = fakeHass([lamp]);
    expect(entityName(hass, "light.lamp", "Mine")).toBe("Mine");
    expect(entityName(hass, "light.lamp")).toBe("Lamp");
    expect(entityName(hass, "light.gone")).toBeUndefined();
    expect(entityName(hass, undefined)).toBeUndefined();
  });

  it("joins parts of text by itself", () => {
    const name = [
      { type: "text", text: "Floor" },
      { type: "text", text: 2 },
    ];
    expect(entityName(fakeHass(), undefined, name)).toBe("Floor 2");
  });

  it("asks Home Assistant for the other parts", () => {
    const formatEntityName = vi.fn(() => "Kitchen");
    const hass = { ...fakeHass([lamp]), formatEntityName };
    expect(entityName(hass, "light.lamp", area)).toBe("Kitchen");
    expect(formatEntityName).toHaveBeenCalledWith(lamp, area);
  });

  it("keeps the friendly name when Home Assistant has nothing to say", () => {
    const hass = { ...fakeHass([lamp]), formatEntityName: () => "" };
    expect(entityName(hass, "light.lamp", area)).toBe("Lamp");
    expect(entityName(fakeHass([lamp]), "light.lamp", area)).toBe("Lamp");
  });
});
