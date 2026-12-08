import { paisa, type CreditRepaymentAttemptDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  amountProblem,
  attemptStage,
  attemptText,
  bankAccountRows,
  claimBody,
  claimProblems,
  emptyClaim,
  openAttempt,
  shouldPoll,
  startBody,
} from "./repayment-model";

const BALANCE_PAISA = 250_000;
const MIN_PAISA = 10_000;
const LIMITS = { balancePaisa: BALANCE_PAISA, minPaisa: MIN_PAISA };
const TODAY = "2026-12-08";
const PART_PAISA = 50_000;
const TOO_LITTLE_PAISA = 5_000;
const RETURNED_PAISA = 2_000;
const MANY_POLLS = 90;

const attempt = (over: Partial<CreditRepaymentAttemptDto>): CreditRepaymentAttemptDto => ({
  id: "a1",
  provider: "bkash",
  status: "pending",
  amountPaisa: LIMITS.balancePaisa,
  appliedPaisa: 0,
  returnedPaisa: 0,
  reference: "P0193ABCDEFGHJ",
  redirectUrl: "https://pay.example/1",
  qrPayload: null,
  failureReason: null,
  expiresAt: "2026-12-08T10:00:00.000Z",
  paidAt: null,
  createdAt: "2026-12-08T09:00:00.000Z",
  ...over,
});

describe("amountProblem", () => {
  it("takes an amount between the least and the balance", () => {
    expect(amountProblem(paisa(PART_PAISA), LIMITS)).toBeNull();
    expect(amountProblem(paisa(LIMITS.balancePaisa), LIMITS)).toBeNull();
  });
  it("says why an amount cannot be paid", () => {
    expect(amountProblem(null, LIMITS)).toBe("Enter the amount to pay");
    expect(amountProblem(paisa(LIMITS.balancePaisa + 1), LIMITS)).toBe(
      "You owe ৳2,500.00. Pay that or less",
    );
    expect(amountProblem(paisa(TOO_LITTLE_PAISA), LIMITS)).toBe("Pay at least ৳100.00");
  });
});

describe("startBody", () => {
  it("sends the whole balance as no amount, a part as its amount", () => {
    expect(startBody("i1", "bkash", paisa(LIMITS.balancePaisa), LIMITS).amountPaisa).toBeNull();
    expect(startBody("i1", "nagad", paisa(PART_PAISA), LIMITS)).toEqual({
      id: "i1",
      provider: "nagad",
      amountPaisa: PART_PAISA,
    });
  });
});

describe("transfer claims", () => {
  it("asks for the bank, the reference and a day not in the future", () => {
    const form = { ...emptyClaim(TODAY, LIMITS.balancePaisa), transferredOn: "2026-12-09" };
    expect(claimProblems(form, LIMITS, TODAY)).toEqual({
      bankName: "Enter the bank you sent it from",
      reference: "Enter the transaction reference on your receipt",
      transferredOn: "The day cannot be in the future",
    });
    expect(claimProblems({ ...form, transferredOn: "" }, LIMITS, TODAY).transferredOn).toBe(
      "Enter the day you sent it",
    );
  });
  it("builds a trimmed body with the slip", () => {
    const form = {
      ...emptyClaim(TODAY, LIMITS.balancePaisa),
      bankName: " City Bank ",
      reference: " TXN1 ",
      slip: { id: "f1", name: "slip.pdf" },
    };
    expect(claimProblems(form, LIMITS, TODAY)).toEqual({});
    expect(claimBody(form, "c1")).toEqual({
      id: "c1",
      amountPaisa: LIMITS.balancePaisa,
      bankName: "City Bank",
      reference: "TXN1",
      transferredOn: TODAY,
      slipFileId: "f1",
      note: null,
    });
  });
});

describe("bankAccountRows", () => {
  it("adds the routing number only when there is one", () => {
    const account = {
      bankName: "City Bank",
      branchName: "Gulshan",
      accountName: "SuperShop",
      accountNumber: "123",
      routingNumber: null,
    };
    expect(bankAccountRows(account).map(([label]) => label)).toEqual([
      "Bank",
      "Branch",
      "Account name",
      "Account number",
    ]);
    expect(bankAccountRows({ ...account, routingNumber: "225" }).at(-1)).toEqual([
      "Routing number",
      "225",
    ]);
  });
});

describe("attempts", () => {
  it("groups statuses into stages", () => {
    expect(attemptStage({ status: "created" })).toBe("waiting");
    expect(attemptStage({ status: "partially_refunded" })).toBe("paid");
    expect(attemptStage({ status: "expired" })).toBe("failed");
  });
  it("words each outcome", () => {
    expect(attemptText(attempt({ provider: "bangla_qr" })).text).toContain("Scan the code");
    expect(attemptText(attempt({ status: "failed" })).text).toBe(
      "Nothing was taken. You can try again.",
    );
    expect(
      attemptText(
        attempt({
          status: "partially_refunded",
          provider: "bangla_qr",
          appliedPaisa: LIMITS.balancePaisa,
          returnedPaisa: RETURNED_PAISA,
        }),
      ).text,
    ).toBe(
      "৳2,500.00 is taken off your dues. ৳20.00 more than you owed is returned to the wallet you paid from.",
    );
  });
  it("finds the attempt still open and polls only while waiting", () => {
    const done = attempt({ id: "a2", status: "paid", redirectUrl: null });
    expect(openAttempt([done, attempt({})])?.id).toBe("a1");
    expect(openAttempt([attempt({ redirectUrl: null })])).toBeNull();
    expect(shouldPoll(attempt({}), 0)).toBe(true);
    expect(shouldPoll(attempt({}), MANY_POLLS)).toBe(false);
    expect(shouldPoll(done, 0)).toBe(false);
    expect(shouldPoll(null, 0)).toBe(false);
  });
});
