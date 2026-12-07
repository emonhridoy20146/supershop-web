import { describe, expect, it } from "vitest";
import {
  cashDue,
  giftCardAmount,
  giftCardProblem,
  methodOptions,
  quickCashAmounts,
  referenceText,
} from "./payment-model";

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

  it("asks for a reference for wallets, cards, bank and gift cards (the card number)", () => {
    const needs = methodOptions(null, rules).filter((option) => option.needsReference);
    expect(needs.map((option) => option.method)).toEqual([
      "bkash",
      "nagad",
      "rocket",
      "card",
      "bangla_qr",
      "bank",
      "gift_card",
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

describe("gift card payments", () => {
  const card = {
    maskedCode: "•••• •••• •••• 3456",
    status: "active" as const,
    balancePaisa: 40_000,
    expiresOn: "2028-12-07",
  };

  it("takes what is due up to the card's balance", () => {
    expect(giftCardProblem(card, 40_000)).toBeNull();
    expect(giftCardProblem(card, 40_001)).toBe(
      "•••• •••• •••• 3456 holds ৳400.00; take the rest another way",
    );
    expect(giftCardAmount(card, 25_000)).toBe(25_000);
    expect(giftCardAmount(card, 90_000)).toBe(40_000);
  });

  it("refuses cards that cannot pay", () => {
    expect(giftCardProblem({ ...card, status: "blocked" }, 100)).toBe(
      "•••• •••• •••• 3456 cannot pay: blocked",
    );
    expect(giftCardProblem({ ...card, status: "inactive" }, 100)).toBe(
      "•••• •••• •••• 3456 cannot pay: not yet sold",
    );
    expect(giftCardProblem({ ...card, balancePaisa: 0 }, 100)).toBe("•••• •••• •••• 3456 is empty");
  });

  it("shows a card only by its last four digits", () => {
    expect(referenceText("gift_card", "1234567890123456")).toBe("•••• •••• •••• 3456");
    expect(referenceText("bkash", "TX99")).toBe("TX99");
    expect(referenceText("cash", null)).toBeNull();
  });
});
