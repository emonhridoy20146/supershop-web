import { describe, expect, it } from "vitest";
import {
  changeCreditOf,
  defaultKeep,
  handBackText,
  keepChoices,
  keepLimit,
  keepProblem,
  keptPointsText,
  type KeepRules,
} from "./change-credit-model";

const MAX = 500;
const POINT = 100;
const RULES: KeepRules = { settings: { enabled: true, maxPaisa: MAX }, redeemValuePaisa: POINT };
const NO_POINTS: KeepRules = { ...RULES, redeemValuePaisa: null };
const CHANGE = 750;
const SMALL_CHANGE = 350;
const UNEVEN = 250;
const TOO_MUCH = 600;

const base = { changePaisa: CHANGE, hasCustomer: true, rules: RULES };

describe("change kept for the customer (POS-27, D-195)", () => {
  it("offers wallet and points only with the branch's rule and some change", () => {
    expect(keepChoices(RULES, CHANGE)).toEqual(["cash", "wallet", "points"]);
    expect(keepChoices(NO_POINTS, CHANGE)).toEqual(["cash", "wallet"]);
    expect(keepChoices(RULES, 0)).toEqual([]);
    expect(keepChoices({ ...RULES, settings: { enabled: false, maxPaisa: MAX } }, CHANGE)).toEqual(
      [],
    );
    expect(keepChoices({ ...RULES, settings: undefined }, CHANGE)).toEqual([]);
  });

  it("starts at the most that may be kept, whole points for points", () => {
    expect(keepLimit(RULES, CHANGE)).toBe(MAX);
    expect(keepLimit(RULES, SMALL_CHANGE)).toBe(SMALL_CHANGE);
    expect(defaultKeep("wallet", RULES, SMALL_CHANGE)).toBe(SMALL_CHANGE);
    expect(defaultKeep("points", RULES, SMALL_CHANGE)).toBe(SMALL_CHANGE - (SMALL_CHANGE % POINT));
    expect(defaultKeep("cash", RULES, CHANGE)).toBe(0);
  });

  it("explains what cannot be kept", () => {
    expect(keepProblem({ ...base, choice: "cash", amountPaisa: null })).toBeNull();
    expect(keepProblem({ ...base, choice: "wallet", amountPaisa: MAX, hasCustomer: false })).toBe(
      "Attach the customer first: change is kept on their account",
    );
    expect(keepProblem({ ...base, choice: "wallet", amountPaisa: null })).toBe(
      "Enter the amount to keep",
    );
    expect(
      keepProblem({ ...base, choice: "wallet", amountPaisa: CHANGE + 1, rules: NO_POINTS }),
    ).toBe("That is more than the change");
    expect(keepProblem({ ...base, choice: "wallet", amountPaisa: TOO_MUCH })).toBe(
      "At most ৳5.00 may be kept; hand back the rest in cash",
    );
    expect(keepProblem({ ...base, choice: "points", amountPaisa: UNEVEN })).toBe(
      "Points are kept whole: use a multiple of ৳1.00",
    );
    expect(keepProblem({ ...base, choice: "points", amountPaisa: MAX })).toBeNull();
    expect(keepProblem({ ...base, choice: "points", amountPaisa: MAX, rules: NO_POINTS })).toBe(
      "The loyalty programme is off",
    );
  });

  it("builds the sale's request and the cashier's words", () => {
    expect(changeCreditOf("cash", MAX)).toBeNull();
    expect(changeCreditOf("wallet", 0)).toBeNull();
    expect(changeCreditOf("points", MAX)).toEqual({ to: "points", amountPaisa: MAX });
    expect(handBackText(CHANGE, MAX)).toBe("Hand back ৳2.50 in cash");
    expect(handBackText(MAX, MAX)).toBe("Nothing to hand back");
    expect(keptPointsText(MAX, RULES)).toBe("5 points");
    expect(keptPointsText(POINT, RULES)).toBe("1 point");
    expect(keptPointsText(UNEVEN, RULES)).toBeNull();
  });
});
