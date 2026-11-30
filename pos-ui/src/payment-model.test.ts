import { describe, expect, it } from "vitest";
import { cashDue, methodOptions, quickCashAmounts } from "./payment-model";

describe("quickCashAmounts", () => {
  it("offers the exact amount and the next notes above it, once each", () => {
    expect(quickCashAmounts(42_050)).toEqual([42_050, 45_000, 50_000, 100_000]);
    expect(quickCashAmounts(50_000)).toEqual([50_000, 100_000]);
    expect(quickCashAmounts(0)).toEqual([]);
  });
});

describe("methodOptions", () => {
  const rules = {
    vatRegistered: false,
    cashRoundingStepPaisa: 100,
    discountLimits: { lineBp: 0, billBp: 0 },
    loyalty: {
      earnUnitPaisa: 10_000,
      pointsPerUnit: 1,
      redeemValuePaisa: 100,
      minRedeemPoints: 10,
    },
  };
  const status = (options: ReturnType<typeof methodOptions>) =>
    Object.fromEntries(options.map((option) => [option.method, option.unavailable]));

  it("needs a customer for credit, points and store credit", () => {
    expect(status(methodOptions(null, rules))).toMatchObject({
      cash: null,
      bkash: null,
      credit: "Attach the customer first",
      points: "Attach the customer first",
      store_credit: "Attach the customer first",
    });
  });

  it("checks the customer's account, points and store credit", () => {
    const customer = {
      id: "c1",
      code: "C1",
      name: "Karim",
      phone: null,
      groupName: null,
      pricing: { id: "c1", groupId: null, pointsBalance: 25, creditAvailablePaisa: 5000 },
      storeCreditPaisa: 0,
    };
    expect(status(methodOptions(customer, rules))).toMatchObject({
      credit: null,
      points: null,
      store_credit: "No store credit",
    });
    expect(status(methodOptions(customer, { ...rules, loyalty: null })).points).toBe(
      "Loyalty is off",
    );
  });

  it("asks for a reference for wallets, cards and bank", () => {
    const needs = methodOptions(null, rules).filter((option) => option.needsReference);
    expect(needs.map((option) => option.method)).toEqual([
      "bkash",
      "nagad",
      "rocket",
      "card",
      "bangla_qr",
      "bank",
    ]);
  });
});

describe("methods the branch takes", () => {
  it("turns off what the branch does not take (ORG-07)", () => {
    const rules = {
      vatRegistered: false,
      cashRoundingStepPaisa: 100,
      discountLimits: { lineBp: 0, billBp: 0 },
    };
    const options = methodOptions(null, rules, ["cash", "bkash"]);
    expect(options.find((option) => option.method === "bkash")?.unavailable).toBeNull();
    expect(options.find((option) => option.method === "nagad")?.unavailable).toBe(
      "Not taken at this branch",
    );
  });
});

describe("cashDue", () => {
  it("is the cash-rounded total less what other methods cover", () => {
    // ৳49.50 rounds to ৳50 in cash; ৳20 already paid by bKash leaves ৳30 in cash.
    expect(cashDue(5000, 2000)).toBe(3000);
    expect(cashDue(5000, 0)).toBe(5000);
    expect(cashDue(5000, 6000)).toBe(0);
  });
});
