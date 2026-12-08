import { SETTING_DEFINITIONS } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  configSummary,
  configTexts,
  configValue,
  hijriShiftText,
  readPercentBp,
} from "./config-fields";

const FORECAST = SETTING_DEFINITIONS["inventory.forecasting"].defaultValue;
const CLASSES = SETTING_DEFINITIONS["inventory.assortmentRules"].defaultValue;
const WEIGHTS = SETTING_DEFINITIONS["purchasing.supplierScoreWeights"].defaultValue;
const QUARTER_BP = 2_500;

describe("config fields", () => {
  it("round-trips the forecast setting through the typed fields", () => {
    const texts = configTexts("forecasting", FORECAST);
    expect(texts).toEqual({
      lookbackWeeks: "8",
      horizonDays: "28",
      promotionUpliftBp: "30",
      hijriAdjustDays: "0",
      spikeFactor: "3",
    });
    expect(configValue("forecasting", texts, { feedReorder: true })).toEqual(FORECAST);
  });

  it("reads percentages to basis points and refuses what is not a number", () => {
    const texts = { ...configTexts("assortmentRules", CLASSES), aShareBp: "25", windowWeeks: "x" };
    const value = configValue("assortmentRules", texts, {});
    expect(value.aShareBp).toBe(QUARTER_BP);
    expect(value.windowWeeks).toBeNaN();
    expect(SETTING_DEFINITIONS["inventory.assortmentRules"].schema.safeParse(value).success).toBe(
      false,
    );
  });

  it("summarises each setting on one line", () => {
    expect(configSummary("forecasting", FORECAST)).toBe(
      "8 weeks of history · 28 days ahead · +30% on promotion · feeds reorder · Hijri dates as computed · spikes above 3×",
    );
    expect(configSummary("assortmentRules", CLASSES)).toBe(
      "13 weeks · A to 80%, B to 95% of sales · X under 50%, Y to 100% variation",
    );
    expect(configSummary("scoreWeights", WEIGHTS)).toBe(
      "On time 30% · fill 30% · quality 20% · price 10% · claims 10%",
    );
  });
});

describe("Hijri shift (BIZ-11)", () => {
  it("reads a negative shift, with a hyphen or a minus sign", () => {
    const texts = { ...configTexts("forecasting", FORECAST), hijriAdjustDays: "−1" };
    expect(configValue("forecasting", texts, { feedReorder: true }).hijriAdjustDays).toBe(-1);
    const hyphen = { ...texts, hijriAdjustDays: "-2" };
    expect(configValue("forecasting", hyphen, { feedReorder: true }).hijriAdjustDays).toBe(-2);
    const broken = { ...texts, hijriAdjustDays: "1.5" };
    expect(configValue("forecasting", broken, { feedReorder: true }).hijriAdjustDays).toBeNaN();
  });

  it("says the shift in words", () => {
    expect(hijriShiftText(0)).toBe("Hijri dates as computed");
    expect(hijriShiftText(1)).toBe("Hijri dates +1 day");
    expect(hijriShiftText(-2)).toBe("Hijri dates −2 days");
  });
});

describe("readPercentBp", () => {
  it("reads percentages above 100 and refuses the rest", () => {
    const TWO_HUNDRED_BP = 20_000;
    const SEVEN_AND_HALF_BP = 750;
    expect(readPercentBp("200")).toBe(TWO_HUNDRED_BP);
    expect(readPercentBp(" 7.5% ")).toBe(SEVEN_AND_HALF_BP);
    expect(readPercentBp("-5")).toBeNaN();
    expect(readPercentBp("7.555")).toBeNaN();
  });
});

describe("dark-store SLA", () => {
  const SLA = SETTING_DEFINITIONS["online.darkStoreSla"].defaultValue;
  const LONGER_PICK = 12;
  it("reads the minutes and says them in one line", () => {
    const texts = configTexts("darkStoreSla", SLA);
    expect(texts.pickMinutes).toBe("10");
    expect(configValue("darkStoreSla", { ...texts, pickMinutes: String(LONGER_PICK) }, {})).toEqual(
      {
        ...SLA,
        pickMinutes: LONGER_PICK,
      },
    );
    expect(configSummary("darkStoreSla", SLA)).toBe(
      "Pick within 2 min · pick in 10 min · out in 5 min · slots start 90 min ahead",
    );
  });
});

describe("courier phone risk check (INT-13)", () => {
  const RISK = SETTING_DEFINITIONS["online.courierRiskCheck"].defaultValue;
  const SEVENTY_PERCENT_BP = 7000;
  it("reads the threshold as a percentage and says the rule in one line", () => {
    const texts = configTexts("courierRisk", RISK);
    expect(texts.highBelowBp).toBe("60");
    expect(configValue("courierRisk", { ...texts, highBelowBp: "70" }, { enabled: true })).toEqual({
      ...RISK,
      highBelowBp: SEVENTY_PERCENT_BP,
    });
    expect(configSummary("courierRisk", RISK)).toBe(
      "Checked before COD parcels · high risk under 60% delivered · from 3 parcels · reused for 24 h",
    );
    expect(configSummary("courierRisk", { ...RISK, enabled: false })).toBe("Not checked");
  });
});
