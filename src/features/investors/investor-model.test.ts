import { paisa, type InvestorDto, type InvestorStoreDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  agreementBody,
  agreementEditBody,
  agreementProblems,
  agreementState,
  agreementStateText,
  balanceView,
  canCharge,
  canEnd,
  canVoid,
  chargeBody,
  chargeProblems,
  chargeState,
  emptyAgreement,
  emptyCharge,
  EMPTY_INVESTOR,
  endProblems,
  entrySides,
  investorBody,
  investorEditBody,
  investorFormOf,
  investorProblems,
  ledgerTotals,
  pnlRange,
  recentFrom,
  shareBp,
  voidProblems,
} from "./investor-model";

const ID = "01a25790-0000-7000-8000-000000000001";
const BRANCH = "01a25790-0000-7000-8000-000000000002";
const TODAY = "2026-12-08";
const TAKA = 100;
const RENT_TAKA = 25_000;
const INVESTED_TAKA = 1_500_000;
const ID_NUMBER_MAX = 30;
const RENT = paisa(RENT_TAKA * TAKA);
const INVESTED = paisa(INVESTED_TAKA * TAKA);
const FORTY_PERCENT_BP = 4000;
const SHARE_BP = 3750;

const INVESTOR: InvestorDto = {
  id: ID,
  code: "INV-001",
  name: "Rahim Uddin",
  phone: "01712345678",
  email: null,
  nationalId: null,
  tin: null,
  address: null,
  bankName: "Sonali Bank",
  bankAccountName: null,
  bankAccountNo: null,
  routingNo: null,
  note: null,
  isActive: true,
  activeStores: 1,
  balancePaisa: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

const STORE: InvestorStoreDto = {
  id: ID,
  investor: { id: ID, code: "INV-001", name: "Rahim Uddin" },
  branch: { id: BRANCH, code: "MN", name: "Main branch" },
  startsOn: "2026-01-01",
  endsOn: null,
  current: true,
  investedPaisa: INVESTED,
  profitShareBp: FORTY_PERCENT_BP,
  monthlyRentPaisa: RENT,
  agreementRef: "AGR-1",
  note: null,
  fileIds: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

describe("the investor's account", () => {
  it("says who owes whom, never with a minus sign", () => {
    expect(balanceView(RENT)).toEqual({ label: "We owe", amount: RENT, tone: "info" });
    expect(balanceView(-RENT)).toEqual({ label: "Owes us", amount: RENT, tone: "warning" });
    expect(balanceView(0).label).toBe("Settled up");
    expect(balanceView(RENT, true).label).toBe("The business owes you");
    expect(balanceView(-RENT, true)).toEqual({
      label: "You owe the business",
      amount: RENT,
      tone: "warning",
    });
  });

  it("splits entries into charged and credited and totals them", () => {
    expect(entrySides(-RENT)).toEqual({ charged: RENT, credited: null });
    expect(entrySides(RENT)).toEqual({ charged: null, credited: RENT });
    expect(ledgerTotals([{ amountPaisa: -RENT }, { amountPaisa: INVESTED }])).toEqual({
      charged: RENT,
      credited: INVESTED,
    });
  });
});

describe("investor form", () => {
  it("asks for code, name and a Bangladeshi phone", () => {
    expect(investorProblems(EMPTY_INVESTOR)).toEqual({
      code: "Give the investor a code, e.g. INV-001",
      name: "Enter the investor's name",
      phone: "Enter a phone number",
    });
    const form = { ...EMPTY_INVESTOR, code: "x", name: "y", phone: "12345", email: "nope" };
    expect(investorProblems(form)).toEqual({
      phone: "Enter a Bangladeshi phone number, e.g. 01712-345678",
      email: "Enter a valid e-mail address",
    });
    expect(
      investorProblems({
        ...form,
        phone: "01712-345678",
        email: "",
        tin: "1".repeat(ID_NUMBER_MAX + 1),
      }),
    ).toEqual({ tin: "At most 30 characters" });
  });

  it("sends empty optional fields as null", () => {
    const form = { ...EMPTY_INVESTOR, code: " inv-9 ", name: " Karim ", phone: "01812345678" };
    expect(investorBody(ID, form)).toMatchObject({
      id: ID,
      code: "inv-9",
      name: "Karim",
      email: null,
      bankName: null,
      note: null,
    });
  });

  it("changes only what changed, with the version it read", () => {
    const form = investorFormOf(INVESTOR);
    expect(investorEditBody(INVESTOR, form, true)).toBeNull();
    expect(investorEditBody(INVESTOR, { ...form, bankName: "", tin: "123" }, false)).toEqual({
      bankName: null,
      tin: "123",
      isActive: false,
      ifUnmodifiedSince: INVESTOR.updatedAt,
    });
  });
});

describe("agreements", () => {
  it("tells in force, upcoming and ended apart", () => {
    expect(agreementState(STORE, TODAY)).toBe("current");
    const later = { ...STORE, current: false, startsOn: "2027-01-01" };
    expect(agreementState(later, TODAY)).toBe("upcoming");
    expect(agreementStateText(later, TODAY)).toBe("Starts 1 Jan 2027");
    const ended = { ...STORE, current: false, endsOn: "2026-06-30" };
    expect(agreementStateText(ended, TODAY)).toBe("Ended 30 Jun 2026");
    expect(canEnd(ended, TODAY)).toBe(false);
    expect(canEnd(STORE, TODAY)).toBe(true);
    expect(canCharge(later, TODAY)).toBe(false);
  });

  it("reads the share as a percentage above zero", () => {
    expect(shareBp("37.5")).toBe(SHARE_BP);
    expect(shareBp("40%")).toBe(FORTY_PERCENT_BP);
    expect(shareBp("0")).toBeNull();
    expect(shareBp("101")).toBeNull();
    expect(shareBp("forty")).toBeNull();
  });

  it("checks the form and builds the body", () => {
    const empty = emptyAgreement(TODAY, null, "");
    expect(Object.keys(agreementProblems(empty)).sort()).toEqual([
      "agreementRef",
      "branchId",
      "invested",
      "investor",
      "share",
    ]);
    const form = {
      ...empty,
      investor: { id: ID, label: "INV-001 · Rahim" },
      branchId: BRANCH,
      endsOn: "2026-01-01",
      invested: INVESTED,
      share: "37.5",
      agreementRef: " AGR-7 ",
    };
    expect(agreementProblems(form)).toEqual({ endsOn: "It cannot end before it starts" });
    expect(agreementBody(ID, { ...form, endsOn: "" })).toEqual({
      id: ID,
      investorId: ID,
      branchId: BRANCH,
      startsOn: TODAY,
      endsOn: null,
      investedPaisa: INVESTED,
      profitShareBp: SHARE_BP,
      monthlyRentPaisa: null,
      agreementRef: "AGR-7",
      note: null,
      fileIds: [],
    });
  });

  it("changes only rent, note and papers", () => {
    const form = { rent: RENT, note: "", files: [] };
    expect(agreementEditBody(STORE, form)).toBeNull();
    expect(agreementEditBody(STORE, { ...form, rent: null, note: "Rent waived" })).toEqual({
      monthlyRentPaisa: null,
      note: "Rent waived",
      ifUnmodifiedSince: STORE.updatedAt,
    });
  });

  it("ends earlier, never later, with a reason", () => {
    const signedEnd = { ...STORE, endsOn: "2027-12-31" };
    expect(endProblems({ endsOn: "", note: "" }, signedEnd)).toEqual({
      endsOn: "Enter the last day of the agreement",
      note: "Say why it ends",
    });
    expect(endProblems({ endsOn: "2025-12-31", note: "x" }, signedEnd)).toEqual({
      endsOn: "It cannot end before it starts",
    });
    expect(endProblems({ endsOn: "2028-01-01", note: "x" }, signedEnd)).toEqual({
      endsOn: "It can end earlier, not after 31 Dec 2027",
    });
    expect(endProblems({ endsOn: TODAY, note: "Investor sold out" }, signedEnd)).toEqual({});
  });

  it("clips the asked days to the agreement", () => {
    const ended = { ...STORE, endsOn: "2026-06-30" };
    expect(pnlRange(ended, "2025-07-01", "2026-12-08")).toEqual({
      from: "2026-01-01",
      to: "2026-06-30",
    });
    expect(pnlRange(ended, "2026-07-01", "2026-12-08")).toBeNull();
    expect(recentFrom(TODAY)).toBe("2026-01-01");
    expect(recentFrom("2026-03-15")).toBe("2025-04-01");
  });
});

describe("charges", () => {
  it("is open until settled or cancelled, and only an open one is cancelled", () => {
    const open = { voidedAt: null, settlementId: null };
    expect(chargeState(open)).toBe("open");
    expect(chargeState({ ...open, settlementId: ID })).toBe("settled");
    expect(chargeState({ ...open, voidedAt: "2026-12-01T00:00:00.000Z" })).toBe("cancelled");
    expect(canVoid(open)).toBe(true);
    expect(canVoid({ ...open, settlementId: ID })).toBe(false);
  });

  it("dates a charge inside the agreement and not in the future", () => {
    const form = { ...emptyCharge(ID, TODAY), amount: RENT, description: "DESCO bill" };
    expect(chargeProblems(form, STORE, TODAY)).toEqual({});
    expect(chargeProblems({ ...form, chargedOn: "2026-12-09" }, STORE, TODAY)).toEqual({
      chargedOn: "It cannot be in the future",
    });
    expect(chargeProblems({ ...form, chargedOn: "2025-12-31" }, STORE, TODAY)).toEqual({
      chargedOn: "It must fall inside the agreement: 1 Jan 2026 – open-ended",
    });
    expect(chargeProblems(emptyCharge("", TODAY), null, TODAY)).toEqual({
      storeId: "Choose the investor store",
      amount: "Enter the amount",
      description: "Say what it is for, e.g. DESCO bill, May",
    });
  });

  it("sends the charge with its expense link", () => {
    const form = {
      ...emptyCharge(ID, TODAY),
      kind: "maintenance" as const,
      amount: RENT,
      description: " AC service ",
      expense: { id: BRANCH, label: "EXP-1" },
    };
    expect(chargeBody(ID, form)).toEqual({
      id: ID,
      investorStoreId: ID,
      kind: "maintenance",
      chargedOn: TODAY,
      amountPaisa: RENT,
      description: "AC service",
      expenseId: BRANCH,
      fileIds: [],
    });
  });

  it("needs a reason to cancel", () => {
    expect(voidProblems(" ")).toEqual({ reason: "Say why it is cancelled" });
    expect(voidProblems("Entered twice")).toEqual({});
  });
});
