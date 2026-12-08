import type { StoreAccountDto, StoreTierDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  courierUnsafeLines,
  benefitLines,
  courierNote,
  defaultFulfilment,
  multiplierText,
  nextProgress,
  nextText,
  offersCourier,
  tierThreshold,
  tiersInOrder,
} from "./membership-model";

const PLAIN_BP = 10_000;
const ONE_AND_HALF_BP = 15_000;
const DOUBLE_BP = 20_000;
const ODD_BP = 12_345;
const SPENT = 750_000;
const NEEDED = 250_000;
const QUARTER_LEFT = 75;
const INSIDE = 6_000;
const OUTSIDE = 12_000;
const YEAR = 12;
const TOP_RANK = 2;
const TWO_ZONES = 2;

type Membership = NonNullable<StoreAccountDto["membership"]>;

const MEMBERSHIP: Membership = {
  enabled: true,
  tier: { name: "Silver", earnMultiplierBp: ONE_AND_HALF_BP, benefits: "Free delivery" },
  since: "2026-06-01",
  validUntil: "2027-06-01",
  qualifyingSpendPaisa: SPENT,
  windowMonths: YEAR,
  next: { name: "Gold", spendNeededPaisa: NEEDED, earnMultiplierBp: DOUBLE_BP, benefits: null },
};

describe("membership", () => {
  it("says the points rate", () => {
    expect(multiplierText(PLAIN_BP)).toBe("Points as usual");
    expect(multiplierText(ONE_AND_HALF_BP)).toBe("1.5× points");
    expect(multiplierText(DOUBLE_BP)).toBe("2× points");
    expect(multiplierText(ODD_BP)).toBe("1.23× points");
  });

  it("splits the benefits into lines", () => {
    expect(benefitLines(" Free delivery \n\nBirthday gift")).toEqual([
      "Free delivery",
      "Birthday gift",
    ]);
    expect(benefitLines(null)).toEqual([]);
  });

  it("shows the way to the next level", () => {
    expect(nextProgress(MEMBERSHIP)).toBe(QUARTER_LEFT);
    expect(nextText(MEMBERSHIP)).toBe("Spend ৳2,500.00 more within 12 months to reach Gold.");
    expect(nextProgress({ ...MEMBERSHIP, next: null })).toBeNull();
    expect(nextText({ ...MEMBERSHIP, next: null })).toBeNull();
  });

  it("orders the levels and says where each starts", () => {
    const tiers: StoreTierDto[] = [
      {
        name: "Gold",
        rank: TOP_RANK,
        minSpendPaisa: SPENT,
        earnMultiplierBp: DOUBLE_BP,
        benefits: null,
      },
      { name: "Member", rank: 0, minSpendPaisa: 0, earnMultiplierBp: PLAIN_BP, benefits: null },
    ];
    expect(tiersInOrder(tiers).map((tier) => tier.name)).toEqual(["Member", "Gold"]);
    expect(tierThreshold({ minSpendPaisa: 0 })).toBe("From your first purchase");
    expect(tierThreshold({ minSpendPaisa: SPENT })).toBe("From ৳7,500.00 spent");
  });
});

describe("courier", () => {
  const branch = {
    pickup: true,
    zones: 0,
    courier: true,
    courierFeeInsidePaisa: INSIDE,
    courierFeeOutsidePaisa: OUTSIDE,
    courierHomeDistrict: "Bogura",
  };

  it("names the fees, or says it is not offered", () => {
    expect(courierNote(branch)).toBe("৳60.00 in Bogura, ৳120.00 elsewhere");
    expect(courierNote({ ...branch, courierFeeOutsidePaisa: INSIDE })).toBe(
      "Anywhere in Bangladesh, ৳60.00",
    );
    expect(courierNote({ ...branch, courierHomeDistrict: null })).toBe(
      "From ৳60.00, anywhere in Bangladesh",
    );
    expect(courierNote({ ...branch, courier: false })).toBe("Not offered by this shop");
    expect(offersCourier({ courier: false })).toBe(false);
    expect(offersCourier({})).toBe(true);
  });

  it("starts on the first way the branch offers", () => {
    expect(defaultFulfilment({ ...branch, zones: TWO_ZONES })).toBe("delivery");
    expect(defaultFulfilment(branch)).toBe("pickup");
    expect(defaultFulfilment({ ...branch, pickup: false })).toBe("courier");
    expect(defaultFulfilment({ ...branch, pickup: false, courier: false })).toBe("delivery");
  });
});

describe("courier-unsafe lines (CAT-23)", () => {
  it("collects the lines a courier will not carry", () => {
    const lines = courierUnsafeLines([
      { code: "courier_unsafe", variantId: "v1" },
      { code: "courier_unsafe", variantId: "v2" },
      { code: "slot_full" },
      { code: "courier_unsafe" },
    ]);
    expect([...lines]).toEqual(["v1", "v2"]);
    expect(courierUnsafeLines([]).size).toBe(0);
  });
});
