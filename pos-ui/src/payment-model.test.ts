import type { CartPayment, PaymentIntentDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  cardBinProblem,
  cardNetDue,
  takesCardBin,
  cashDue,
  giftCardAmount,
  giftCardProblem,
  methodOptions,
  quickCashAmounts,
  referenceText,
  countdownText,
  qrOverText,
  qrPayment,
  qrPhase,
  qrSecondsLeft,
  usesDynamicQr,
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

describe("dynamic Bangla QR (POS-25)", () => {
  const NOW = Date.parse("2026-12-07T10:00:00.000Z");
  const FOUR_MINUTES_FIVE = "2026-12-07T10:04:05.400Z";
  const SECONDS_LEFT = 245;
  const AMOUNT = 51_250;
  const intent: PaymentIntentDto = {
    id: "01a25100-0000-7000-8000-000000000001",
    provider: "bangla_qr",
    purpose: "pos_sale",
    branch: null,
    terminalId: null,
    order: null,
    saleId: null,
    amountPaisa: AMOUNT,
    authorizedPaisa: null,
    authorizedAt: null,
    voidedAt: null,
    appliedPaisa: 0,
    refundedPaisa: 0,
    status: "pending",
    reference: "QR-1",
    qrPayload: "000201",
    redirectUrl: null,
    transactionId: null,
    confirmedVia: null,
    confirmedBy: null,
    failureReason: null,
    settlementId: null,
    expiresAt: FOUR_MINUTES_FIVE,
    paidAt: null,
    createdAt: "2026-12-07T09:59:00.000Z",
    refunds: [],
  };
  const unused = () => Promise.reject(new Error("not called"));
  const reachable = {
    mode: "online" as const,
    banglaQr: { create: unused, get: unused, confirm: unused, cancel: unused },
  };

  it("is used only for Bangla QR at a branch with a merchant, while online", () => {
    expect(usesDynamicQr("bangla_qr", true, reachable, true)).toBe(true);
    expect(usesDynamicQr("bkash", true, reachable, true)).toBe(false);
    expect(usesDynamicQr("bangla_qr", false, reachable, true)).toBe(false);
    expect(usesDynamicQr("bangla_qr", undefined, reachable, true)).toBe(false);
    expect(usesDynamicQr("bangla_qr", true, reachable, false)).toBe(false);
    expect(usesDynamicQr("bangla_qr", true, { mode: "offline" }, true)).toBe(false);
    expect(usesDynamicQr("bangla_qr", true, { mode: "online" }, true)).toBe(false);
  });

  it("counts down in minutes and seconds, never below zero", () => {
    expect(qrSecondsLeft(FOUR_MINUTES_FIVE, NOW)).toBe(SECONDS_LEFT);
    expect(countdownText(SECONDS_LEFT)).toBe("4:05");
    expect(qrSecondsLeft("2026-12-07T09:00:00.000Z", NOW)).toBe(0);
    expect(countdownText(0)).toBe("0:00");
  });

  it("waits while pending and in time, and stops when paid, cancelled or run out", () => {
    expect(qrPhase(intent, NOW)).toBe("waiting");
    expect(qrPhase(intent, Date.parse(FOUR_MINUTES_FIVE))).toBe("over");
    expect(qrPhase({ ...intent, status: "paid" }, NOW)).toBe("paid");
    expect(qrPhase({ ...intent, status: "cancelled" }, NOW)).toBe("over");
    expect(qrOverText({ ...intent, status: "expired" })).toBe(
      "This QR ran out before it was paid. Show a new one.",
    );
    expect(qrOverText({ ...intent, status: "failed", failureReason: "Declined" })).toBe(
      "The payment did not go through: Declined",
    );
  });

  it("pays the bill with the exact amount and the transaction id", () => {
    expect(qrPayment({ ...intent, status: "paid", transactionId: "TRX9" })).toEqual({
      id: intent.id,
      method: "bangla_qr",
      amountPaisa: AMOUNT,
      reference: "TRX9",
      cardBin: null,
      intentId: intent.id,
    });
  });
});

describe("first card digits (PRC-14, PRC-16)", () => {
  it("asks for them on a card and on bank reward points only", () => {
    expect(takesCardBin("card")).toBe(true);
    expect(takesCardBin("bank_points")).toBe(true);
    expect(takesCardBin("cash")).toBe(false);
  });

  it("needs them for bank reward points, optional for a card", () => {
    expect(cardBinProblem("bank_points", "")).toMatch(/find the bank/);
    expect(cardBinProblem("card", "")).toBeNull();
    expect(cardBinProblem("bank_points", "432156")).toBeNull();
    expect(cardBinProblem("card", "123")).toBe("Only the first 4 to 8 card digits");
    expect(cardBinProblem("cash", "x")).toBeNull();
  });
});

describe("cardNetDue (POS-34)", () => {
  // A 10% offer for cards starting 432199, on a ৳200 bill.
  const price = (payments: readonly CartPayment[]) => ({
    totals: {
      totalPaisa: payments.some((p) => "cardBin" in p && p.cardBin?.startsWith("432199"))
        ? 18_000
        : 20_000,
    },
  });

  it("charges what is left once the card's offer applies", () => {
    expect(cardNetDue(price, [], "432199", 20_000, 0)).toBe(18_000);
    expect(cardNetDue(price, [], "555511", 20_000, 0)).toBe(20_000);
  });

  it("takes off what other payments already cover, and nothing when nothing is due", () => {
    const cash = [{ method: "cash" as const, amountPaisa: 5_000 }];
    expect(cardNetDue(price, cash, "432199", 15_000, 5_000)).toBe(13_000);
    expect(cardNetDue(price, [], "432199", 0, 20_000)).toBeNull();
  });
});
