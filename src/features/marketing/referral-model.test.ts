import { describe, expect, it } from "vitest";
import {
  canCancelReferral,
  emptyReferralForm,
  referralBody,
  referralProblem,
  referralSideText,
  rewardText,
} from "./referral-model";

const ID = "01a28000-0000-7000-8000-000000000001";
const NEW = "01a28000-0000-7000-8000-000000000002";
const OLD = "01a28000-0000-7000-8000-000000000003";

describe("referrals", () => {
  it("records by code or by customer, like the API", () => {
    expect(referralProblem(emptyReferralForm(), ID, NEW)).toBe(
      "Type the referral code the customer gave",
    );
    expect(referralProblem({ ...emptyReferralForm(), code: "ab" }, ID, NEW)).toBe(
      "Check the referral code",
    );
    expect(referralBody({ by: "code", code: " k7m2qx9 ", referrerId: OLD }, ID, NEW)).toEqual({
      id: ID,
      refereeId: NEW,
      referrerCode: "K7M2QX9",
      referrerId: null,
    });
    const byCustomer = { by: "customer" as const, code: "IGNORED", referrerId: null };
    expect(referralProblem(byCustomer, ID, NEW)).toBe("Choose who referred them");
    expect(referralBody({ ...byCustomer, referrerId: OLD }, ID, NEW)).toMatchObject({
      referrerCode: null,
      referrerId: OLD,
    });
  });

  it("reads from either side and only cancels unrewarded ones", () => {
    const referral = {
      referrer: { id: OLD, name: "Karim", code: "C-1" },
      referee: { id: NEW, name: "Nasrin", code: "C-2" },
    };
    expect(referralSideText(referral, NEW)).toBe("Referred by Karim");
    expect(referralSideText(referral, OLD)).toBe("Brought Nasrin");
    expect(canCancelReferral("qualified")).toBe(true);
    expect(canCancelReferral("rewarded")).toBe(false);
    expect(rewardText({ status: "rewarded", referrerPoints: 120, refereePoints: 50 })).toBe(
      "120 + 50 points",
    );
    expect(rewardText({ status: "pending", referrerPoints: 0, refereePoints: 0 })).toBe("—");
  });
});
