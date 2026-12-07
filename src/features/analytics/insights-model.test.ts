import { describe, expect, it } from "vitest";
import {
  changeText,
  changeTone,
  cohortOffsets,
  compareOf,
  elasticityText,
  lossSubjectOf,
  minutesText,
  monthLabel,
  parsePeriod,
  periodQuery,
  ratioHigh,
  ratioText,
  retentionLevel,
  riskOf,
  scoreBand,
  scoreTone,
} from "./insights-model";

const TODAY = "2026-12-07";
const BRANCH = "019a0000-0000-7000-8000-000000000001";
const TYPICAL_SCORE = 20;
const ABOVE_SCORE = 40;
const ALERT_SCORE = 75;
const USUAL = 10_000;
const TWICE_AND_A_THIRD = 23_000;
const UP = 1_250;
const DOWN = -300;
const ELASTIC = -150;
const INELASTIC = 40;
const NONE = 0;
const FEW = 500;
const SOME = 1_000;
const MANY = 3_000;
const HALF = 5_000;

describe("parsePeriod", () => {
  it("opens on the 30 days before today and keeps a valid choice", () => {
    expect(parsePeriod({}, TODAY)).toEqual({ from: "2026-11-07", to: "2026-12-06", branchId: "" });
    expect(parsePeriod({ from: "2026-12-01", to: "2026-12-05", branch: BRANCH }, TODAY)).toEqual({
      from: "2026-12-01",
      to: "2026-12-05",
      branchId: BRANCH,
    });
    expect(parsePeriod({ from: "2026-12-05", to: "2026-12-01" }, TODAY).from).toBe("2026-11-07");
    expect(parsePeriod({ from: "2023-01-01", to: "2026-12-01" }, TODAY).from).toBe("2026-11-07");
  });

  it("sends no branch for every branch", () => {
    expect(periodQuery(parsePeriod({}, TODAY))).toEqual({ from: "2026-11-07", to: "2026-12-06" });
  });

  it("reads choices with a fallback", () => {
    expect(lossSubjectOf("terminal")).toBe("terminal");
    expect(lossSubjectOf("nonsense")).toBe("cashier");
    expect(compareOf(null)).toBe("previous_year");
    expect(riskOf("high")).toBe("high");
    expect(riskOf("x")).toBe("");
  });
});

describe("figures", () => {
  it("bands the loss score and reads ratios", () => {
    expect(scoreBand(TYPICAL_SCORE).label).toBe("Typical");
    expect(scoreBand(ABOVE_SCORE).tone).toBe("warning");
    expect(scoreBand(ALERT_SCORE).label).toBe("Needs a look");
    expect(ratioText(USUAL)).toBe("Usual");
    expect(ratioText(TWICE_AND_A_THIRD)).toBe("2.3× usual");
    expect(ratioText(null)).toBeNull();
    expect(ratioHigh(TWICE_AND_A_THIRD)).toBe(true);
    expect(ratioHigh(USUAL)).toBe(false);
  });

  it("writes changes and elasticity", () => {
    expect(changeText(UP)).toBe("+12.5%");
    expect(changeText(DOWN)).toBe("−3%");
    expect(changeText(null)).toBe("—");
    expect(changeTone(DOWN)).toBe("destructive");
    expect(elasticityText(ELASTIC)).toBe("−1.50");
    expect(elasticityText(INELASTIC)).toBe("0.40");
    expect(elasticityText(null)).toBe("—");
  });

  it("shades retention and lays out cohorts", () => {
    expect([NONE, FEW, SOME, MANY, HALF].map(retentionLevel)).toEqual([
      "none",
      "any",
      "tenth",
      "quarter",
      "half",
    ]);
    expect(monthLabel("2026-07")).toBe("Jul 2026");
    const SECOND = 2;
    expect(
      cohortOffsets([{ months: [{ offset: 0 }, { offset: SECOND }] }, { months: [] }]),
    ).toEqual([0, 1, SECOND]);
  });
});

describe("scorecards", () => {
  it("tones the score and writes minutes", () => {
    const GOOD = 85;
    const FAIR = 70;
    const WEAK = 40;
    const LONG = 125;
    const SHORT = 45;
    const HOURS = 120;
    expect([GOOD, FAIR, WEAK, null].map(scoreTone)).toEqual([
      "success",
      "warning",
      "destructive",
      "neutral",
    ]);
    expect(minutesText(LONG)).toBe("2 h 5 min");
    expect(minutesText(SHORT)).toBe("45 min");
    expect(minutesText(HOURS)).toBe("2 h");
    expect(minutesText(null)).toBe("—");
  });
});
