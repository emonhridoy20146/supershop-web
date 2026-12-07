import {
  formatBDT,
  paisa,
  SEGMENT_CONDITION_LABELS,
  type SegmentConditionType,
} from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  applyRfmPreset,
  areasOf,
  conditionProblem,
  conditionText,
  couponBody,
  couponProblems,
  emptyCouponForm,
  emptySegmentForm,
  hasProblems,
  newCondition,
  rfmPresetOf,
  rulesText,
  segmentBody,
  segmentProblems,
  wholeOrNull,
} from "./model";

const GOLD = "01a25000-0000-7000-8000-000000000001";
const PROMO = "01a25000-0000-7000-8000-000000000002";
const BATCH = "01a25000-0000-7000-8000-000000000003";
const names: Record<string, string> = { [GOLD]: "Gold" };
const lookup = (id: string) => names[id];
const TYPES = Object.keys(SEGMENT_CONDITION_LABELS) as SegmentConditionType[];

describe("conditions", () => {
  it("starts every type, and only list types need a choice first", () => {
    const needsChoice = TYPES.filter((type) => conditionProblem(newCondition(type)) !== null);
    expect(needsChoice.sort()).toEqual(
      [
        "area",
        "category_affinity",
        "credit_status",
        "customer_group",
        "home_branch",
        "points_balance",
        "spend",
      ].sort(),
    );
    expect(conditionProblem(newCondition("area"))).toBe("Choose at least one");
    expect(conditionProblem({ type: "joined_within", days: 0 })).toBe(
      "Enter a number of days from 1 to 3650",
    );
  });

  it("says each condition in plain English", () => {
    expect(conditionText(newCondition("last_visit"), lookup)).toBe(
      "Not visited in the last 60 days (or never)",
    );
    expect(
      conditionText({ type: "spend", days: 30, minPaisa: paisa(500_000), maxPaisa: null }, lookup),
    ).toBe(`Spent at least ${formatBDT(paisa(500_000))} in the last 30 days`);
    expect(conditionText({ type: "tier", tierIds: [GOLD, PROMO], includeNone: true }, lookup)).toBe(
      "In Gold or 1 other tier, or no tier",
    );
    expect(conditionText({ type: "credit_status", states: ["overdue", "hold"] }, lookup)).toBe(
      "Credit: overdue or on hold",
    );
    expect(conditionText(applyRfmPreset("champions"), lookup)).toBe(
      "RFM: Champions (recency 4–5, frequency 4–5, spend 4–5)",
    );
  });

  it("recognises RFM presets", () => {
    expect(rfmPresetOf(applyRfmPreset("at_risk"))).toBe("at_risk");
    expect(
      rfmPresetOf({ type: "rfm", recency: [3, 3], frequency: [1, 5], monetary: [1, 5] }),
    ).toBeNull();
  });

  it("joins rules and the consent filter", () => {
    expect(
      rulesText(
        {
          match: "any",
          conditions: [newCondition("joined_within"), { type: "area", areas: ["Mirpur"] }],
          marketingConsentOnly: true,
        },
        lookup,
      ),
    ).toEqual([
      "Any of:",
      "Joined in the last 90 days",
      "Lives in Mirpur",
      "Only customers who allow offers",
    ]);
  });

  it("reads typed areas and numbers", () => {
    expect(areasOf(" Mirpur, ,Uttara ")).toEqual(["Mirpur", "Uttara"]);
    expect(wholeOrNull("")).toBeNull();
    expect(wholeOrNull("12")).toBe(12);
    expect(wholeOrNull("abc")).toBeNull();
  });
});

describe("segment form", () => {
  it("needs a name and, when dynamic, a condition", () => {
    const problems = segmentProblems(emptySegmentForm());
    expect(problems.name).toBe("Name the segment");
    expect(problems.conditions).toContain("at least one condition");
    expect(hasProblems(problems)).toBe(true);
    const fixed = segmentProblems({ ...emptySegmentForm(), name: "VIP list", isDynamic: false });
    expect(hasProblems(fixed)).toBe(false);
  });

  it("points at the condition that is wrong", () => {
    const form = {
      ...emptySegmentForm(),
      name: "Lapsed",
      rules: {
        match: "all" as const,
        conditions: [newCondition("last_visit"), newCondition("customer_group")],
        marketingConsentOnly: false,
      },
    };
    expect(segmentProblems(form).byCondition).toEqual({ 1: "Choose at least one" });
    expect(segmentBody({ ...form, description: "  " })).toMatchObject({
      name: "Lapsed",
      description: null,
      isDynamic: true,
    });
  });
});

describe("targeted coupons", () => {
  it("checks the batch like the API", () => {
    expect(couponProblems(emptyCouponForm(), BATCH)).toEqual({
      promotionId: "Choose the promotion",
      validTo: "Say until when the coupons work",
    });
    const form = {
      ...emptyCouponForm(),
      promotionId: PROMO,
      prefix: "vip",
      validTo: "2026-12-31T23:00",
    };
    expect(couponProblems(form, BATCH)).toEqual({});
    expect(couponBody(form, BATCH)).toEqual({
      batchId: BATCH,
      promotionId: PROMO,
      prefix: "VIP",
      maxUsesPerCoupon: 1,
      minBillPaisa: 0,
      validFrom: null,
      validTo: "2026-12-31T17:00:00.000Z",
    });
    expect(couponProblems({ ...form, prefix: "v" }, BATCH).prefix).toBe(
      "Use 2–10 letters or digits",
    );
    expect(couponProblems({ ...form, validFrom: "2027-01-01T10:00" }, BATCH).validTo).toContain(
      "after they start",
    );
  });
});
