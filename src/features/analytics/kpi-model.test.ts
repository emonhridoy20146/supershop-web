import { paisa, type KpiProgressDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  emptyKpi,
  kpiBody,
  kpiProblems,
  kpiSettings,
  progressWidth,
  settingsChanges,
  subjectText,
  targetText,
  targetValue,
  withSubject,
} from "./kpi-model";

const TODAY = "2026-12-07";
const ID = "019a0000-0000-7000-8000-0000000000f1";
const BRANCH = { id: "019a0000-0000-7000-8000-000000000001", name: "Sadar" };
const STAFF = { id: "019a0000-0000-7000-8000-0000000000a1", name: "Rina" };
const NINETY_FIVE_BP = 9_500;
const TWELVE_HALF_BP = 1_250;
const BILLS = 1_200;
const ITEMS_MILLI = 4_500;
const TARGET_PAISA = 50_000_000;
const MORE_PAISA = 60_000_000;
const HALF_BP = 5_000;
const OVER_BP = 13_000;
const HALF_WIDTH = 50;
const FULL_WIDTH = 100;
const ALERT_BP = 9_000;

const progress: KpiProgressDto = {
  id: ID,
  subject: "staff",
  subjectRef: STAFF,
  branch: BRANCH,
  kpi: "net_sales",
  kind: "money",
  period: "month",
  startsOn: "2026-12-01",
  endsOn: "2026-12-31",
  target: TARGET_PAISA,
  actual: 0,
  progressBp: 0,
  paceBp: 0,
  alertBelowBp: ALERT_BP,
  status: "behind",
  isActive: true,
};

describe("the KPI form", () => {
  it("keeps a KPI the new subject has and drops one it has not", () => {
    const form = { ...emptyKpi(TODAY), kpi: "bills" as const, branchId: BRANCH.id };
    expect(withSubject(form, "staff").kpi).toBe("bills");
    expect(withSubject(form, "supplier").kpi).toBe("on_time_bp");
    expect(withSubject(form, "business").branchId).toBe("");
    expect(withSubject(form, "category").branchId).toBe(BRANCH.id);
  });

  it("reads the target in the KPI's own unit", () => {
    const none = { targetPaisa: null };
    expect(targetValue("bills", { ...none, target: "1200" })).toBe(BILLS);
    expect(targetValue("bills", { ...none, target: "12.5" })).toBeNull();
    expect(targetValue("margin_bp", { ...none, target: "12.5" })).toBe(TWELVE_HALF_BP);
    expect(targetValue("items_per_bill", { ...none, target: "4.5" })).toBe(ITEMS_MILLI);
    expect(targetValue("net_sales", { target: "", targetPaisa: paisa(TARGET_PAISA) })).toBe(
      TARGET_PAISA,
    );
    expect(targetText("on_time_bp", NINETY_FIVE_BP)).toBe("95");
    expect(targetText("items_per_bill", ITEMS_MILLI)).toBe("4.500");
  });

  it("asks for the subject, the target and a sensible alert line", () => {
    expect(kpiProblems({ ...emptyKpi(TODAY), alertBelow: "5" })).toEqual({
      subjectId: "Choose who the target is for",
      target: "Enter the target",
      alertBelow: "From 10 % to 100 %",
    });
    expect(
      kpiProblems({ ...emptyKpi(TODAY), subject: "business", target: "", targetPaisa: paisa(1) }),
    ).toEqual({});
  });

  it("builds the body: no subject for the business, a branch only where allowed", () => {
    const staff = {
      ...withSubject(emptyKpi(TODAY), "staff"),
      subjectId: STAFF.id,
      branchId: BRANCH.id,
      targetPaisa: paisa(TARGET_PAISA),
    };
    expect(kpiBody(ID, staff)).toMatchObject({
      subjectId: STAFF.id,
      branchId: BRANCH.id,
      target: TARGET_PAISA,
      alertBelowBp: ALERT_BP,
    });
    const business = { ...withSubject(staff, "business"), targetPaisa: paisa(TARGET_PAISA) };
    expect(kpiBody(ID, business)).toMatchObject({ subjectId: null, branchId: null });
  });
});

describe("a saved target", () => {
  it("sends only what changed", () => {
    const settings = kpiSettings(progress);
    expect(settingsChanges(progress, settings)).toEqual({});
    expect(
      settingsChanges(progress, { ...settings, targetPaisa: paisa(MORE_PAISA), alertBelow: "95" }),
    ).toEqual({ target: MORE_PAISA, alertBelowBp: NINETY_FIVE_BP });
  });

  it("describes who and how far", () => {
    expect(subjectText(progress)).toBe("Rina at Sadar");
    expect(subjectText({ subject: "business", subjectRef: null, branch: null })).toBe(
      "The whole business",
    );
    expect(progressWidth(HALF_BP)).toBe(HALF_WIDTH);
    expect(progressWidth(OVER_BP)).toBe(FULL_WIDTH);
    expect(progressWidth(null)).toBe(0);
  });
});
