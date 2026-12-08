import { paisa, type CashAccountDto, type InvestorSettlementDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  approvalState,
  approvedOnOf,
  calculationLines,
  canCancel,
  cancelProblems,
  canPay,
  carriedLoss,
  defaultPeriodTo,
  draftBody,
  draftProblems,
  emptyPayment,
  lastClosedDay,
  netView,
  nextPeriodFrom,
  nothingToSettle,
  openDraft,
  paymentAccounts,
  paymentBody,
  paymentProblems,
} from "./settlement-model";

const ID = "01a25790-0000-7000-8000-000000000011";
const STORE = "01a25790-0000-7000-8000-000000000012";
const BRANCH = "01a25790-0000-7000-8000-000000000013";
const OTHER_BRANCH = "01a25790-0000-7000-8000-000000000014";
const ME = "01a25790-0000-7000-8000-000000000015";
const SOMEONE = "01a25790-0000-7000-8000-000000000016";
const TODAY = "2026-12-08";
const TAKA = 100;
const SHARE_TAKA = 40_000;
const CHARGES_TAKA = 25_000;
const NET_TAKA = SHARE_TAKA - CHARGES_TAKA;
const LOSS_TAKA = 7_500;
const SALES_TAKA = 900_000;
const COST_TAKA = 800_000;
const REBATES_TAKA = 2_000;
const GROSS_TAKA = SALES_TAKA - COST_TAKA + REBATES_TAKA;
const LATE_TAKA = -1_000;
const PROFIT_TAKA = GROSS_TAKA + LATE_TAKA;
const SHARE_BP = 4000;
const REFERENCE_MAX = 80;
const NOTE_MAX = 1000;

const tk = (amount: number) => amount * TAKA;

const SETTLEMENT: InvestorSettlementDto = {
  id: ID,
  number: "IS-000001",
  investorStore: {
    id: STORE,
    investor: { id: SOMEONE, code: "INV-001", name: "Rahim Uddin" },
    branch: { id: BRANCH, name: "Sadar" },
  },
  periodFrom: "2026-11-01",
  periodTo: "2026-11-30",
  status: "draft",
  figures: {
    salesPaisa: tk(SALES_TAKA),
    returnsPaisa: 0,
    netSalesPaisa: tk(SALES_TAKA),
    costOfSalesPaisa: tk(COST_TAKA),
    rebatesPaisa: tk(REBATES_TAKA),
    grossProfitPaisa: tk(GROSS_TAKA),
    grossMarginBp: null,
  },
  priorAdjustmentPaisa: tk(LATE_TAKA),
  lossBroughtForwardPaisa: 0,
  profitForSharePaisa: tk(PROFIT_TAKA),
  profitShareBp: SHARE_BP,
  sharePaisa: tk(SHARE_TAKA),
  lossCarriedPaisa: 0,
  chargesPaisa: tk(CHARGES_TAKA),
  netPaisa: tk(NET_TAKA),
  note: null,
  createdBy: { id: ME, name: "Owner" },
  createdAt: "2026-12-01T04:00:00.000Z",
  approvedBy: null,
  approvedAt: null,
  cancelledAt: null,
  cancelReason: null,
  payment: null,
};

const PAYMENT = {
  id: ID,
  direction: "to_investor",
  paidOn: "2026-12-05",
  method: "bank",
  cashAccount: { id: ID, name: "City Bank" },
  amountPaisa: tk(NET_TAKA),
  reference: "TRX-1",
  note: null,
  paidBy: { id: ME, name: "Owner" },
} as const;

const account = (overrides: Partial<CashAccountDto>): CashAccountDto => ({
  id: ID,
  type: "bank",
  name: "City Bank",
  branch: null,
  bankName: "City Bank",
  accountNo: null,
  ledgerAccount: { id: ID, code: "1110", name: "Bank" },
  balancePaisa: 0,
  isActive: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("netView", () => {
  it("says who pays whom, never showing a minus", () => {
    expect(netView(tk(NET_TAKA))).toEqual({
      label: "Pay the investor",
      amount: tk(NET_TAKA),
      direction: "to_investor",
    });
    expect(netView(-tk(NET_TAKA))).toEqual({
      label: "The investor pays us",
      amount: tk(NET_TAKA),
      direction: "from_investor",
    });
    expect(netView(0).direction).toBe("none");
    expect(netView(tk(NET_TAKA), true).label).toBe("The business pays you");
    expect(netView(-tk(NET_TAKA), true).label).toBe("You pay the business");
  });
});

describe("the next period", () => {
  const store = { startsOn: "2026-06-15", endsOn: null };

  it("starts on the agreement's first day, then the day after the last live settlement", () => {
    expect(nextPeriodFrom(store, [])).toBe("2026-06-15");
    expect(
      nextPeriodFrom(store, [
        { status: "paid", periodTo: "2026-09-30" },
        { status: "approved", periodTo: "2026-10-31" },
        { status: "cancelled", periodTo: "2026-11-30" },
      ]),
    ).toBe("2026-11-01");
  });

  it("finds the draft waiting for approval", () => {
    expect(openDraft([{ status: "paid" }, { status: "draft" }])).toEqual({ status: "draft" });
    expect(openDraft([{ status: "cancelled" }])).toBeUndefined();
  });

  it("settles closed days only, never after the agreement ended", () => {
    expect(lastClosedDay(store, TODAY)).toBe("2026-12-07");
    expect(lastClosedDay({ endsOn: "2026-11-20" }, TODAY)).toBe("2026-11-20");
  });

  it("suggests the end of last month when the period reaches it", () => {
    expect(defaultPeriodTo(store, "2026-11-01", TODAY)).toBe("2026-11-30");
    expect(defaultPeriodTo(store, "2026-12-01", TODAY)).toBe("2026-12-07");
    expect(defaultPeriodTo({ endsOn: "2026-11-20" }, "2026-11-01", TODAY)).toBe("2026-11-20");
  });

  it("has nothing to settle when the period would start after the last closed day", () => {
    expect(nothingToSettle("2026-12-08", "2026-12-07")).toBe(true);
    expect(nothingToSettle("2026-12-07", "2026-12-07")).toBe(false);
  });
});

describe("draft form", () => {
  const store = { endsOn: "2026-12-31" };
  const form = { storeId: STORE, periodTo: "2026-11-30", note: "" };

  it("accepts a closed period that starts where the last one ended", () => {
    expect(draftProblems(form, store, "2026-11-01", TODAY)).toEqual({});
  });

  it("asks for the store and the last day", () => {
    expect(draftProblems({ ...form, storeId: "", periodTo: "" }, null, null, TODAY)).toEqual({
      storeId: "Choose the investor store",
      periodTo: "Enter the last day the settlement covers",
    });
  });

  it("refuses today, a day before the period starts, and a day after the agreement", () => {
    expect(draftProblems({ ...form, periodTo: TODAY }, store, "2026-11-01", TODAY).periodTo).toBe(
      "Settle closed days only: up to yesterday",
    );
    expect(
      draftProblems({ ...form, periodTo: "2026-10-31" }, store, "2026-11-01", TODAY).periodTo,
    ).toBe("The period starts on 1 Nov 2026: end it on that day or later");
    expect(
      draftProblems({ ...form, periodTo: "2026-11-30" }, { endsOn: "2026-11-20" }, null, TODAY)
        .periodTo,
    ).toBe("The agreement ended on 20 Nov 2026");
    expect(
      draftProblems({ ...form, note: "x".repeat(NOTE_MAX + 1) }, store, null, TODAY).note,
    ).toBe(`At most ${NOTE_MAX} characters`);
  });

  it("sends the store, the last day and a trimmed note", () => {
    expect(draftBody(ID, { ...form, note: "  November  " })).toEqual({
      id: ID,
      investorStoreId: STORE,
      periodTo: "2026-11-30",
      note: "November",
    });
    expect(draftBody(ID, form).note).toBeNull();
  });
});

describe("who may do what", () => {
  it("lets someone other than the drafter approve", () => {
    expect(approvalState(SETTLEMENT, SOMEONE)).toBe("approve");
    expect(approvalState(SETTLEMENT, ME)).toBe("own_draft");
    expect(approvalState({ ...SETTLEMENT, status: "approved" }, SOMEONE)).toBe("none");
  });

  it("cancels a draft or an approved, unpaid settlement", () => {
    expect(canCancel(SETTLEMENT)).toBe(true);
    expect(canCancel({ ...SETTLEMENT, status: "approved" })).toBe(true);
    expect(canCancel({ ...SETTLEMENT, status: "approved", payment: PAYMENT })).toBe(false);
    expect(canCancel({ ...SETTLEMENT, status: "paid" })).toBe(false);
    expect(canCancel({ ...SETTLEMENT, status: "cancelled" })).toBe(false);
  });

  it("pays an approved settlement with money to move", () => {
    expect(canPay({ ...SETTLEMENT, status: "approved" })).toBe(true);
    expect(canPay({ ...SETTLEMENT, status: "approved", netPaisa: 0 })).toBe(false);
    expect(canPay(SETTLEMENT)).toBe(false);
  });

  it("asks why a settlement is cancelled", () => {
    expect(cancelProblems("  ")).toEqual({ reason: "Say why it is cancelled" });
    expect(cancelProblems("Wrong period")).toEqual({});
  });
});

describe("payment", () => {
  const filled = {
    ...emptyPayment(TODAY),
    cashAccountId: ID,
    reference: " TRX-1 ",
    note: "",
  };

  it("offers active accounts of the method's kind for the store's branch or the company", () => {
    const accounts = [
      account({ id: "company-bank" }),
      account({ id: "branch-bank", branch: { id: BRANCH, code: "SDR", name: "Sadar" } }),
      account({ id: "other-bank", branch: { id: OTHER_BRANCH, code: "OTH", name: "Other" } }),
      account({ id: "closed-bank", isActive: false }),
      account({ id: "safe", type: "safe" }),
      account({ id: "till", type: "till" }),
    ];
    expect(paymentAccounts(accounts, "bank", BRANCH).map((entry) => entry.id)).toEqual([
      "company-bank",
      "branch-bank",
    ]);
    expect(paymentAccounts(accounts, "cash", BRANCH).map((entry) => entry.id)).toEqual(["safe"]);
  });

  it("dates it between the approval and today", () => {
    expect(paymentProblems(filled, "2026-12-01", TODAY)).toEqual({});
    expect(paymentProblems({ ...filled, paidOn: "2026-12-09" }, "2026-12-01", TODAY).paidOn).toBe(
      "It cannot be in the future",
    );
    expect(paymentProblems({ ...filled, paidOn: "2026-11-30" }, "2026-12-01", TODAY).paidOn).toBe(
      "It cannot be before the approval on 1 Dec 2026",
    );
  });

  it("asks for the account and the reference", () => {
    expect(
      paymentProblems({ ...filled, cashAccountId: "", reference: "", paidOn: "" }, "", TODAY),
    ).toEqual({
      paidOn: "Enter the day of the payment",
      cashAccountId: "Choose the account",
      reference: "Enter the transfer or voucher reference",
    });
    expect(
      paymentProblems({ ...filled, reference: "x".repeat(REFERENCE_MAX + 1) }, "", TODAY).reference,
    ).toBe(`At most ${REFERENCE_MAX} characters`);
  });

  it("sends a trimmed reference", () => {
    expect(paymentBody(ID, filled)).toEqual({
      id: ID,
      paidOn: TODAY,
      method: "bank",
      cashAccountId: ID,
      reference: "TRX-1",
      note: null,
    });
  });
});

describe("the calculation", () => {
  it("shows the working top to bottom, costs and charges as minus", () => {
    const lines = calculationLines(SETTLEMENT);
    expect(lines.map((line) => [line.key, line.amount])).toEqual([
      ["net-sales", tk(SALES_TAKA)],
      ["cost", -tk(COST_TAKA)],
      ["rebates", tk(REBATES_TAKA)],
      ["gross", tk(GROSS_TAKA)],
      ["late", tk(LATE_TAKA)],
      ["loss-in", 0],
      ["profit", tk(PROFIT_TAKA)],
      ["share", tk(SHARE_TAKA)],
      ["charges", -tk(CHARGES_TAKA)],
      ["net", tk(NET_TAKA)],
    ]);
    expect(lines.filter((line) => line.total).map((line) => line.key)).toEqual([
      "gross",
      "profit",
      "net",
    ]);
  });

  it("shows a loss carried forward as an amount", () => {
    expect(carriedLoss({ lossCarriedPaisa: -tk(LOSS_TAKA) })).toBe(paisa(tk(LOSS_TAKA)));
  });

  it("dates the approval as the API does, in UTC", () => {
    expect(approvedOnOf({ approvedAt: "2026-12-01T19:30:00.000Z" })).toBe("2026-12-01");
    expect(approvedOnOf({ approvedAt: null })).toBe("");
  });
});
