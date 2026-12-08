import { COURIER_HAZARDS } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { courierVerdict, reasonsText, toggleHazard } from "./courier-model";

describe("courier verdict (CAT-23)", () => {
  it("lets a plain dry product go", () => {
    expect(
      courierVerdict({ courierSafe: true, courierHazards: [], storageCondition: "ambient" }),
    ).toEqual({ blocked: false, text: "May go by courier." });
  });

  it("names packaging and cold-chain reasons in a fixed order", () => {
    const verdict = courierVerdict({
      courierSafe: true,
      courierHazards: ["glass", "liquid"],
      storageCondition: "chilled",
    });
    expect(verdict.blocked).toBe(true);
    expect(verdict.text).toContain("(Liquid, Glass, Chilled)");
  });

  it("says a marked item never goes", () => {
    expect(
      courierVerdict({ courierSafe: false, courierHazards: [], storageCondition: null }).text,
    ).toBe("Never sent by courier: it is marked not courier-safe.");
  });

  it("joins reasons and toggles hazards in order", () => {
    expect(reasonsText(["frozen", "flagged"])).toBe("Frozen, Marked not courier-safe");
    expect(toggleHazard(["glass"], "liquid", true, COURIER_HAZARDS)).toEqual(["liquid", "glass"]);
    expect(toggleHazard(["liquid", "glass"], "liquid", false, COURIER_HAZARDS)).toEqual(["glass"]);
  });
});
