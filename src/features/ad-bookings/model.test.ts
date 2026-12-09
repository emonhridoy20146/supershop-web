import { paisa, uuidv7, type AdBookingDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { sponsoredQueryOf } from "@/features/store/model";
import {
  bookingBody,
  branchesText,
  confirmBlock,
  DEFAULT_PRIORITY,
  draftPatch,
  emptyBooking,
  formOfBooking,
  keywordsOf,
  newCreative,
  periodText,
  priceText,
  unitsText,
  unitsWithinBudget,
  withBookingBranch,
  type BookingForm,
} from "./model";

const BRANCH = { id: uuidv7(), code: "DHK", name: "Dhanmondi" };
const OTHER = { id: uuidv7(), code: "MPR", name: "Mirpur" };
const SUPPLIER = { id: uuidv7(), name: "Fresh Soap Ltd" };
const TODAY = "2026-12-09";
const LATER = "2026-12-31";
const FEE_PAISA = 500_000;
const FEE = paisa(FEE_PAISA);
const BUDGET_PAISA = 600_000;
const BUDGET = paisa(BUDGET_PAISA);
const RATE_PAISA = 12_000;
const RATE = paisa(RATE_PAISA);
const BUDGET_UNITS = 50_000;
const ODD_BUDGET_PAISA = 100_001;
const ODD_BUDGET = paisa(ODD_BUDGET_PAISA);
const ODD_RATE_PAISA = 30_000;
const ODD_RATE = paisa(ODD_RATE_PAISA);
const ODD_UNITS = 3333;
const PROMISED = "40000";
const TOO_SHORT = "2";
const SECOND_PAGE = 2;
const FILE = { id: uuidv7(), url: "https://files.example/a.png" };

function displayForm(): BookingForm {
  return {
    ...emptyBooking(BRANCH.id, TODAY),
    supplier: SUPPLIER,
    name: "Eid soap",
    endsOn: LATER,
    amountPaisa: FEE,
    creatives: [newCreative(FILE)],
  };
}

function sponsoredForm(): BookingForm {
  return {
    ...displayForm(),
    placement: "sponsored_product",
    creatives: [],
    products: [{ id: uuidv7(), name: "Soap 100 g" }],
    keywords: " Soap, sabun , soap ",
  };
}

function dto(overrides: Partial<AdBookingDto> = {}): AdBookingDto {
  return {
    id: uuidv7(),
    number: "ADB-DHK-000001",
    supplier: SUPPLIER,
    branch: BRANCH,
    name: "Eid soap",
    placement: "customer_display",
    status: "draft",
    live: false,
    startsOn: TODAY,
    endsOn: LATER,
    branches: [BRANCH],
    pricing: "flat",
    amountPaisa: FEE,
    ratePerThousandPaisa: null,
    guaranteedUnits: null,
    priority: DEFAULT_PRIORITY,
    creatives: [],
    products: [],
    slots: [],
    keywords: [],
    playlistId: null,
    note: null,
    createdBy: null,
    createdAt: "2026-12-09T04:00:00.000Z",
    confirmedBy: null,
    confirmedAt: null,
    cancelledAt: null,
    cancelReason: null,
    updatedAt: "2026-12-09T04:00:00.000Z",
    ...overrides,
  } as AdBookingDto;
}

describe("ad booking form (ADS-01, D-224)", () => {
  it("needs a supplier, a name and an amount", () => {
    const result = bookingBody(emptyBooking(BRANCH.id, TODAY), uuidv7());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems.supplierId).toBe("Choose the supplier");
    expect(result.problems.name).toBe("Name the booking");
    expect(result.problems.amountPaisa).toBe("Give an amount above zero");
    expect(result.problems.creatives).toBe("Add at least one picture");
  });

  it("sends a display booking with pictures only, at the chosen branches", () => {
    const id = uuidv7();
    const result = bookingBody({ ...displayForm(), keywords: "ignored" }, id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body).toMatchObject({
      id,
      supplierId: SUPPLIER.id,
      branchId: BRANCH.id,
      branchIds: [BRANCH.id],
      placement: "customer_display",
      pricing: "flat",
      amountPaisa: FEE,
      ratePerThousandPaisa: null,
      productIds: [],
      slots: [],
      keywords: [],
    });
    expect(result.body.creatives).toHaveLength(1);
  });

  it("checks each picture's seconds and the dates' order", () => {
    const [creative] = displayForm().creatives;
    if (!creative) throw new Error("no picture");
    const result = bookingBody(
      { ...displayForm(), endsOn: "2026-12-01", creatives: [{ ...creative, seconds: TOO_SHORT }] },
      uuidv7(),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems["creatives.0.durationSeconds"]).toBe(
      "Show each picture for 3 to 300 seconds",
    );
    expect(result.problems.endsOn).toBe("The booking must end on or after it starts");
  });

  it("sends sponsored products with their places and search words, no pictures", () => {
    const result = bookingBody({ ...sponsoredForm(), branchIds: [], everyBranch: true }, uuidv7());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body.creatives).toEqual([]);
    expect(result.body.branchIds).toEqual([]);
    expect(result.body.slots).toEqual(["search", "category", "home"]);
    expect(result.body.keywords).toEqual(["soap", "sabun"]);
    const none = bookingBody({ ...sponsoredForm(), slots: [], products: [] }, uuidv7());
    expect(none.ok).toBe(false);
    if (!none.ok) {
      expect(none.problems.slots).toBe("Choose where the products show");
      expect(none.problems.productIds).toBe("Add at least one product");
    }
  });

  it("needs a rate per thousand, and works out what the budget pays for", () => {
    const perThousand = { ...displayForm(), pricing: "per_thousand" as const, amountPaisa: BUDGET };
    const missing = bookingBody(perThousand, uuidv7());
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.problems.ratePerThousandPaisa).toBe("Give the rate per 1,000");
    const ok = bookingBody(
      { ...perThousand, ratePaisa: RATE, guaranteedUnits: PROMISED },
      uuidv7(),
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.body.guaranteedUnits).toBe(Number(PROMISED));
    expect(unitsWithinBudget("per_thousand", BUDGET, RATE)).toBe(BUDGET_UNITS);
    expect(unitsWithinBudget("per_thousand", ODD_BUDGET, ODD_RATE)).toBe(ODD_UNITS);
    expect(unitsWithinBudget("flat", BUDGET, RATE)).toBeNull();
    expect(unitsText(BUDGET_UNITS, "customer_display")).toBe("50,000 plays");
    expect(unitsText(1, "sponsored_product")).toBe("1 view");
  });

  it("runs where it is booked until someone chooses otherwise", () => {
    const form = emptyBooking(BRANCH.id, TODAY);
    expect(withBookingBranch(form, OTHER.id).branchIds).toEqual([OTHER.id]);
    expect(withBookingBranch(emptyBooking("", TODAY), OTHER.id).branchIds).toEqual([OTHER.id]);
    const both = { ...form, branchIds: [BRANCH.id, OTHER.id] };
    expect(withBookingBranch(both, OTHER.id).branchIds).toEqual([BRANCH.id, OTHER.id]);
    const every = { ...form, branchIds: [], everyBranch: true };
    expect(withBookingBranch(every, OTHER.id).branchIds).toEqual([]);
  });

  it("reads keywords once each, trimmed and in lower case", () => {
    expect(keywordsOf("Rice, chal ,, RICE ,miniket")).toEqual(["rice", "chal", "miniket"]);
    expect(keywordsOf("  ")).toEqual([]);
  });

  it("round-trips a draft into the form and patches every field but the supplier", () => {
    const booking = dto({ branches: [], keywords: ["soap"], placement: "sponsored_product" });
    const form = formOfBooking(booking);
    expect(form.everyBranch).toBe(true);
    expect(form.keywords).toBe("soap");
    const body = bookingBody({ ...form, products: [{ id: uuidv7(), name: "Soap" }] }, booking.id);
    expect(body.ok).toBe(true);
    if (!body.ok) return;
    const patch = draftPatch(body.body, booking);
    expect(patch).not.toHaveProperty("supplierId");
    expect(patch).not.toHaveProperty("id");
    expect(patch.ifUnmodifiedSince).toBe(booking.updatedAt);
  });

  it("reads a booking's dates, branches and price", () => {
    expect(periodText(dto({ endsOn: TODAY }))).toBe("9 Dec 2026");
    expect(periodText(dto())).toBe("9 Dec 2026 to 31 Dec 2026");
    expect(branchesText(dto({ branches: [] }))).toBe("Every branch");
    expect(branchesText(dto({ branches: [BRANCH, OTHER] }))).toBe("Dhanmondi, Mirpur");
    expect(priceText(dto())).toBe("৳5,000.00 for the period");
    expect(
      priceText(dto({ pricing: "per_thousand", amountPaisa: BUDGET, ratePerThousandPaisa: RATE })),
    ).toBe("৳120.00 per 1,000 plays, up to ৳6,000.00");
  });

  it("books drafts that have not ended", () => {
    expect(confirmBlock(dto(), TODAY)).toBeNull();
    expect(confirmBlock(dto({ endsOn: "2026-12-01", startsOn: "2026-11-01" }), TODAY)).toBe(
      "It has already ended: change its dates first",
    );
    expect(confirmBlock(dto({ status: "confirmed" }), TODAY)).toBe("Only a draft can be booked");
  });
});

describe("sponsored products in the store (ADS-01, D-224)", () => {
  const page = { branchId: BRANCH.id, categoryId: null, q: "", page: 1 };

  it("asks for search, category or home, on the first page with a branch", () => {
    expect(sponsoredQueryOf(page)).toEqual({ branchId: BRANCH.id, slot: "home" });
    expect(sponsoredQueryOf({ ...page, q: " soap " })).toEqual({
      branchId: BRANCH.id,
      slot: "search",
      q: "soap",
    });
    expect(sponsoredQueryOf({ ...page, categoryId: OTHER.id })).toEqual({
      branchId: BRANCH.id,
      slot: "category",
      categoryId: OTHER.id,
    });
    expect(sponsoredQueryOf({ ...page, page: SECOND_PAGE })).toBeNull();
    expect(sponsoredQueryOf({ ...page, branchId: null })).toBeNull();
  });
});
