import { paisa, type OwnCreditMandateDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  chargeText,
  emptyMandate,
  isLive,
  MANDATE_DAYS,
  mandateBody,
  mandateProblems,
  mandateSummary,
  ordinal,
  resultText,
} from "./auto-debit-model";

const CAP_PAISA = 500_000;
const BALANCE_PAISA = 120_000;
const DAY = 5;
const LAST_DAY = 28;
const TOO_LATE = 29;
const THIRD_TRY = 3;
// Each suffix rule: 1–4, the teens, the twenties and the last day.
const DAYS_TO_WORD = [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 28] as const;

const mandate = (over: Partial<OwnCreditMandateDto>): OwnCreditMandateDto => ({
  id: "m1",
  provider: "bkash",
  status: "active",
  maxPerChargePaisa: CAP_PAISA,
  dayOfMonth: DAY,
  payer: "017******89",
  redirectUrl: null,
  activatedAt: null,
  cancelledAt: null,
  cancelReason: null,
  failureReason: null,
  lastCharge: null,
  createdAt: "2026-12-08T09:00:00.000Z",
  ...over,
});

describe("ordinal", () => {
  it("words a day of the month", () => {
    expect(DAYS_TO_WORD.map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "23rd",
      "28th",
    ]);
    expect(MANDATE_DAYS).toHaveLength(LAST_DAY);
  });
});

describe("the set-up form", () => {
  it("starts at the balance on the 5th, and checks the cap and the day", () => {
    expect(emptyMandate(BALANCE_PAISA)).toEqual({
      maxPerChargePaisa: BALANCE_PAISA,
      dayOfMonth: DAY,
    });
    expect(emptyMandate(0).maxPerChargePaisa).toBeNull();
    expect(mandateProblems({ maxPerChargePaisa: null, dayOfMonth: TOO_LATE })).toEqual({
      maxPerChargePaisa: "Enter the most one charge may take",
      dayOfMonth: "Choose a day from 1 to 28",
    });
    const form = { maxPerChargePaisa: paisa(CAP_PAISA), dayOfMonth: DAY };
    expect(mandateProblems(form)).toEqual({});
    expect(mandateBody(form, "m1")).toEqual({
      id: "m1",
      provider: "bkash",
      maxPerChargePaisa: CAP_PAISA,
      dayOfMonth: DAY,
    });
  });
});

describe("reading an agreement", () => {
  it("summarises it and knows when it still runs", () => {
    expect(mandateSummary(mandate({}))).toBe("Up to ৳5,000.00 on the 5th of each month");
    expect(isLive(mandate({ status: "pending" }))).toBe(true);
    expect(isLive(mandate({ status: "cancelled" }))).toBe(false);
    expect(isLive(null)).toBe(false);
  });
  it("words the last charge", () => {
    expect(chargeText(null)).toBe("Not charged yet");
    expect(
      chargeText({
        period: "2026-12",
        attempts: THIRD_TRY,
        intentId: "i1",
        status: "failed",
        amountPaisa: BALANCE_PAISA,
      }),
    ).toBe("Dec 2026: Failed ৳1,200.00 (try 3)");
    expect(
      chargeText({
        period: "2026-11",
        attempts: 1,
        intentId: null,
        status: null,
        amountPaisa: null,
      }),
    ).toBe("Nov 2026: Nothing due");
  });
  it("words the result after bKash", () => {
    expect(resultText(mandate({})).title).toBe("Auto-debit is on");
    expect(
      resultText(mandate({ status: "failed", failureReason: "Cancelled at bKash" })).text,
    ).toBe("Cancelled at bKash");
  });
});
