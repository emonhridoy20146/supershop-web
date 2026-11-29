import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { kindOf, parseSettingInput } from "./operating-rules";

describe("kindOf", () => {
  it("picks the editor from the key and default value", () => {
    expect(kindOf("loyalty.enabled", false)).toBe("boolean");
    expect(kindOf("sales.cashRoundingStepPaisa", 100)).toBe("choice");
    expect(kindOf("pos.scaleBarcodeValue", "weight")).toBe("choice");
    expect(kindOf("loyalty.earnUnitPaisa", 10000)).toBe("money");
    expect(kindOf("credit.overrideCeilingBp", 1000)).toBe("percent");
    expect(kindOf("loyalty.pointsPerUnit", 1)).toBe("number");
    expect(kindOf("pos.scaleBarcodePrefix", "2")).toBe("text");
  });
});

describe("parseSettingInput", () => {
  it("turns a percentage into basis points", () => {
    expect(parseSettingInput("credit.overrideCeilingBp", "percent", "12.5", null)).toEqual({
      value: 1250,
    });
    expect(parseSettingInput("credit.overrideCeilingBp", "percent", "abc", null).error).toBe(
      "Write a percentage, e.g. 10 or 12.5",
    );
  });

  it("accepts whole numbers only", () => {
    expect(parseSettingInput("loyalty.pointsPerUnit", "number", "2", null)).toEqual({ value: 2 });
    expect(parseSettingInput("loyalty.pointsPerUnit", "number", "1.5", null).error).toBe(
      "Enter a whole number",
    );
  });

  it("stores money as paisa and the rounding step as a number", () => {
    expect(parseSettingInput("loyalty.earnUnitPaisa", "money", "", paisa(20000))).toEqual({
      value: 20000,
    });
    expect(parseSettingInput("sales.cashRoundingStepPaisa", "choice", "500", null)).toEqual({
      value: 500,
    });
  });

  it("reports values the setting does not allow", () => {
    expect(parseSettingInput("loyalty.earnUnitPaisa", "money", "", null).error).toBeTruthy();
  });
});
