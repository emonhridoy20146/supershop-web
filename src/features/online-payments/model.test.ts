import { paisa, type PaymentIntentDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  dhakaToday,
  emptyRefundForm,
  emptySettlementForm,
  monthStart,
  parsePastedLines,
  refundableOf,
  refundBlocked,
  refundBody,
  refundProblems,
  settlementBody,
  settlementProblems,
  settlementTotals,
  type SettlementForm,
} from "./model";

const intent = (patch: Partial<PaymentIntentDto> = {}): PaymentIntentDto => ({
  id: "01a2",
  provider: "bkash",
  purpose: "online_order",
  branch: null,
  terminalId: null,
  order: null,
  saleId: null,
  amountPaisa: 50_000,
  authorizedPaisa: null,
  authorizedAt: null,
  voidedAt: null,
  appliedPaisa: 50_000,
  refundedPaisa: 0,
  status: "paid",
  reference: "R1",
  qrPayload: null,
  redirectUrl: null,
  transactionId: "TX1",
  confirmedVia: "callback",
  confirmedBy: null,
  failureReason: null,
  settlementId: null,
  expiresAt: "2026-12-07T10:00:00Z",
  paidAt: "2026-12-07T09:00:00Z",
  createdAt: "2026-12-07T08:55:00Z",
  refunds: [],
  ...patch,
});

describe("refunds", () => {
  it("offers what is paid less what is refunded or on its way", () => {
    expect(refundableOf(intent())).toBe(50_000);
    expect(refundableOf(intent({ status: "partially_refunded", refundedPaisa: 20_000 }))).toBe(
      30_000,
    );
    expect(refundableOf(intent({ status: "refunded", refundedPaisa: 50_000 }))).toBe(0);
    expect(refundableOf(intent({ status: "pending" }))).toBe(0);
  });

  it("says why a refund is not offered", () => {
    expect(refundBlocked(intent())).toBeNull();
    expect(refundBlocked(intent({ provider: "bangla_qr" }))).toMatch(/counter/);
    expect(refundBlocked(intent({ status: "expired" }))).toMatch(/paid payment/);
    expect(refundBlocked(intent({ status: "partially_refunded", refundedPaisa: 50_000 }))).toMatch(
      /Everything/,
    );
  });

  it("starts with the full amount and checks the form", () => {
    const form = emptyRefundForm(intent({ status: "partially_refunded", refundedPaisa: 20_000 }));
    expect(form.amount).toBe(30_000);
    expect(refundProblems({ ...form, reason: "" }, intent())).toEqual({
      reason: "Say why the money goes back",
    });
    expect(refundProblems({ amount: paisa(60_000), reason: "x" }, intent())).toEqual({
      amount: "More than is left to refund",
    });
    expect(refundProblems({ amount: null, reason: "x" }, intent()).amount).toBeDefined();
    expect(refundBody({ amount: paisa(125_050), reason: " Duplicate " }, "id1")).toEqual({
      id: "id1",
      amountPaisa: 125_050,
      reason: "Duplicate",
    });
  });
});

describe("settlements", () => {
  const form = (patch: Partial<SettlementForm> = {}): SettlementForm => ({
    ...emptySettlementForm("2026-12-07", "k0"),
    provider: "bkash",
    reference: "STL-1",
    cashAccountId: "acc",
    net: paisa(98_000),
    lines: [
      { key: "k1", transactionId: "tx1", amount: paisa(50_000), fee: paisa(900) },
      { key: "k2", transactionId: "TX2", amount: paisa(60_000), fee: paisa(1_100) },
      { key: "k3", transactionId: "TX3", amount: paisa(-10_000), fee: null },
      { key: "k4", transactionId: "", amount: null, fee: null },
    ],
    ...patch,
  });

  it("totals the lines, refunds negative, blank lines left out", () => {
    expect(settlementTotals(form().lines)).toEqual({
      gross: 100_000,
      fees: 2_000,
      expectedNet: 98_000,
      counted: 3,
    });
  });

  it("accepts a settlement whose net is the lines less their fees", () => {
    expect(settlementProblems(form())).toEqual({});
    expect(settlementProblems(form({ net: paisa(100_000) })).net).toMatch(/Does not equal/);
  });

  it("flags missing fields, repeated ids and bad amounts", () => {
    const problems = settlementProblems(
      form({
        provider: "",
        reference: " ",
        lines: [
          { key: "a", transactionId: "TX1", amount: paisa(500), fee: paisa(-100) },
          { key: "b", transactionId: "tx1", amount: paisa(0), fee: null },
        ],
      }),
    );
    expect(problems.provider).toBeDefined();
    expect(problems.reference).toBeDefined();
    expect(problems["line.a.fee"]).toBeDefined();
    expect(problems["line.b.transactionId"]).toBe("Listed twice");
    expect(problems["line.b.amount"]).toBeDefined();
    expect(problems.lines).toBe("Some lines need fixing");
    expect(settlementProblems(form({ lines: [] })).lines).toBe("Add the settlement's lines");
  });

  it("builds the request in paisa without the blank lines", () => {
    expect(settlementBody(form({ note: " " }), "s1")).toEqual({
      id: "s1",
      provider: "bkash",
      settledOn: "2026-12-07",
      reference: "STL-1",
      cashAccountId: "acc",
      netPaisa: 98_000,
      lines: [
        { transactionId: "tx1", amountPaisa: 50_000, feePaisa: 900 },
        { transactionId: "TX2", amountPaisa: 60_000, feePaisa: 1_100 },
        { transactionId: "TX3", amountPaisa: -10_000, feePaisa: 0 },
      ],
      note: null,
    });
  });

  it("reads rows pasted from a spreadsheet or a file", () => {
    const pasted = parsePastedLines(
      "Transaction\tAmount\tFee\nTX1\t1,250.00\t18.50\r\nTX2;300;5\nTX3,200\n\nTX4\tabc\nTX5,1,250.00,3",
    );
    expect(pasted.lines).toEqual([
      { transactionId: "TX1", amount: 125_000, fee: 1_850 },
      { transactionId: "TX2", amount: 30_000, fee: 500 },
      { transactionId: "TX3", amount: 20_000, fee: null },
    ]);
    expect(pasted.skipped).toEqual([1, 6, 7]);
  });
});

describe("dates", () => {
  it("uses the Dhaka business day", () => {
    expect(dhakaToday(new Date("2026-12-06T19:30:00Z"))).toBe("2026-12-07");
    expect(monthStart("2026-12-07")).toBe("2026-12-01");
  });
});
